import { PhysicsIntegrityError } from '../validation/sanitize';

export interface Rk45Options {
  /** Relative error tolerance (default 1e-9) */
  readonly rtol?: number;
  /** Absolute error tolerance (default 1e-6) */
  readonly atol?: number;
  /** Maximum adaptive steps before clean truncation (default 50,000 per R-05) */
  readonly maxSteps?: number;
  /** Minimum allowable step magnitude before singularity abort (default 1e-3 s) */
  readonly minStepSec?: number;
  /** Maximum allowable step magnitude (default 300 s) */
  readonly maxStepSec?: number;
  /** Initial step guess (seconds, unsigned) */
  readonly initialStepSec?: number;
  /** Maximum output samples to record (default 2048, hard cap 4096) */
  readonly maxOutputSamples?: number;
  /** Optional early-termination predicate (e.g., surface impact r <= R_body) */
  readonly shouldStop?: (t: number, y: Float64Array) => boolean;
}

export interface Rk45Result {
  /** Packed stride-(dim+1) samples: [t, y0, y1, ..., y_{dim-1}, ...] */
  readonly samples: Float64Array;
  readonly finalT: number;
  readonly finalY: Float64Array;
  readonly steps: number;
  readonly truncatedReason?: 'impact' | 'step_budget';
}

// Dormand-Prince 5(4) Butcher tableau coefficients
const C2 = 1 / 5;
const C3 = 3 / 10;
const C4 = 4 / 5;
const C5 = 8 / 9;

const A21 = 1 / 5;
const A31 = 3 / 40;
const A32 = 9 / 40;
const A41 = 44 / 45;
const A42 = -56 / 15;
const A43 = 32 / 9;
const A51 = 19372 / 6561;
const A52 = -25360 / 2187;
const A53 = 64448 / 6561;
const A54 = -212 / 729;
const A61 = 9017 / 3168;
const A62 = -355 / 33;
const A63 = 46732 / 5247;
const A64 = 49 / 176;
const A65 = -5103 / 18656;

// 5th-order solution weights (FSAL)
const B1 = 35 / 384;
const B3 = 500 / 1113;
const B4 = 125 / 192;
const B5 = -2187 / 6784;
const B6 = 11 / 84;

// Error estimator weights (5th - 4th order)
const E1 = 71 / 57600;
const E3 = -71 / 16695;
const E4 = 71 / 1920;
const E5 = -17253 / 339200;
const E6 = 22 / 525;
const E7 = -1 / 40;

/**
 * Adaptive Dormand-Prince RK45 ODE integrator in pure Float64.
 * Supports forward (tEnd > t0) and backward (tEnd < t0) propagation with strict step budget (R-05).
 */
export function integrateRk45(
  y0: readonly number[],
  t0: number,
  tEnd: number,
  derivFn: (t: number, y: Float64Array, out: Float64Array) => void,
  options?: Rk45Options
): Rk45Result {
  const dim = y0.length;
  const rtol = options?.rtol ?? 1e-9;
  const atol = options?.atol ?? 1e-6;
  const maxSteps = Math.min(50_000, options?.maxSteps ?? 50_000);
  const minStep = options?.minStepSec ?? 1e-3;
  const maxStep = options?.maxStepSec ?? 300;
  const maxOut = Math.min(4096, Math.max(2, options?.maxOutputSamples ?? 1024));
  const shouldStop = options?.shouldStop;

  const y = Float64Array.from(y0);
  let t = t0;
  const span = tEnd - t0;

  if (Math.abs(span) < 1e-12) {
    const out = new Float64Array(dim + 1);
    out[0] = t;
    out.set(y, 1);
    return { samples: out, finalT: t, finalY: y, steps: 0 };
  }

  const dir = span >= 0 ? 1 : -1;
  const absSpan = Math.abs(span);
  let h = dir * Math.min(maxStep, Math.max(minStep, options?.initialStepSec ?? Math.min(10, absSpan / 50)));

  const k1 = new Float64Array(dim);
  const k2 = new Float64Array(dim);
  const k3 = new Float64Array(dim);
  const k4 = new Float64Array(dim);
  const k5 = new Float64Array(dim);
  const k6 = new Float64Array(dim);
  const k7 = new Float64Array(dim);
  const yTmp = new Float64Array(dim);
  const yNext = new Float64Array(dim);

  // Sample storage
  const sampleStride = dim + 1;
  const recorded: number[] = [t, ...y];
  const targetSampleDt = absSpan / (maxOut - 1);
  let nextSampleT = t + dir * targetSampleDt;

  derivFn(t, y, k1);

  let steps = 0;
  let truncatedReason: 'impact' | 'step_budget' | undefined;

  while (dir * (tEnd - t) > 1e-12) {
    if (steps >= maxSteps) {
      truncatedReason = 'step_budget';
      break;
    }

    if (dir * (t + h - tEnd) > 0) {
      h = tEnd - t;
    }

    // Stage 2
    for (let i = 0; i < dim; i++) yTmp[i] = y[i]! + h * A21 * k1[i]!;
    derivFn(t + C2 * h, yTmp, k2);

    // Stage 3
    for (let i = 0; i < dim; i++) yTmp[i] = y[i]! + h * (A31 * k1[i]! + A32 * k2[i]!);
    derivFn(t + C3 * h, yTmp, k3);

    // Stage 4
    for (let i = 0; i < dim; i++) {
      yTmp[i] = y[i]! + h * (A41 * k1[i]! + A42 * k2[i]! + A43 * k3[i]!);
    }
    derivFn(t + C4 * h, yTmp, k4);

    // Stage 5
    for (let i = 0; i < dim; i++) {
      yTmp[i] = y[i]! + h * (A51 * k1[i]! + A52 * k2[i]! + A53 * k3[i]! + A54 * k4[i]!);
    }
    derivFn(t + C5 * h, yTmp, k5);

    // Stage 6
    for (let i = 0; i < dim; i++) {
      yTmp[i] =
        y[i]! + h * (A61 * k1[i]! + A62 * k2[i]! + A63 * k3[i]! + A64 * k4[i]! + A65 * k5[i]!);
    }
    derivFn(t + h, yTmp, k6);

    // 5th-order candidate yNext
    for (let i = 0; i < dim; i++) {
      yNext[i] = y[i]! + h * (B1 * k1[i]! + B3 * k3[i]! + B4 * k4[i]! + B5 * k5[i]! + B6 * k6[i]!);
    }
    derivFn(t + h, yNext, k7);

    // Scaled RMS error norm
    let errSq = 0;
    for (let i = 0; i < dim; i++) {
      const err =
        h *
        (E1 * k1[i]! +
          E3 * k3[i]! +
          E4 * k4[i]! +
          E5 * k5[i]! +
          E6 * k6[i]! +
          E7 * k7[i]!);
      if (!Number.isFinite(err) || !Number.isFinite(yNext[i])) {
        throw new PhysicsIntegrityError('RK45 numerical integrator produced non-finite state.');
      }
      const sc = atol + rtol * Math.max(Math.abs(y[i]!), Math.abs(yNext[i]!));
      const ratio = err / sc;
      errSq += ratio * ratio;
    }
    const errNorm = Math.sqrt(errSq / dim);

    if (errNorm <= 1) {
      // Accept step
      t += h;
      y.set(yNext);
      k1.set(k7); // FSAL reuse
      steps++;

      if (shouldStop?.(t, y)) {
        recorded.push(t, ...y);
        truncatedReason = 'impact';
        break;
      }

      if (dir * (t - nextSampleT) >= 0 || Math.abs(tEnd - t) <= 1e-12) {
        if (recorded.length / sampleStride < maxOut) {
          recorded.push(t, ...y);
        }
        while (dir * (t - nextSampleT) >= 0) {
          nextSampleT += dir * targetSampleDt;
        }
      }

      // Grow step smoothly
      const factor = errNorm === 0 ? 5 : Math.min(5, Math.max(0.2, 0.9 * Math.pow(errNorm, -0.2)));
      h = dir * Math.min(maxStep, Math.max(minStep, Math.abs(h) * factor));
    } else {
      // Reject step & shrink
      const factor = Math.max(0.1, Math.min(0.5, 0.9 * Math.pow(errNorm, -0.25)));
      const nextAbsH = Math.abs(h) * factor;
      if (nextAbsH < minStep) {
        throw new PhysicsIntegrityError(
          `RK45 step size underflow (< ${minStep} s) near gravitational singularity.`
        );
      }
      h = dir * nextAbsH;
    }
  }

  // Ensure final point is included
  const lastStoredT = recorded[recorded.length - sampleStride];
  if (lastStoredT !== t) {
    recorded.push(t, ...y);
  }

  return {
    samples: Float64Array.from(recorded),
    finalT: t,
    finalY: y,
    steps,
    truncatedReason,
  };
}
