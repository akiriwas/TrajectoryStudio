import { PhysicsIntegrityError } from '../validation/sanitize';

export interface YoshidaOptions {
  /** Fixed symplectic step size in seconds (auto-chosen from span & maxSteps if omitted) */
  readonly stepSec?: number;
  /** Maximum symplectic steps before clean truncation (default 50,000 per R-05) */
  readonly maxSteps?: number;
  /** Maximum output samples to record (default 1400, hard cap 4096) */
  readonly maxOutputSamples?: number;
  /** Optional early-termination predicate (e.g., body surface collision) */
  readonly shouldStop?: (t: number, r: Float64Array, v: Float64Array) => boolean;
}

export interface YoshidaResult {
  /** Packed stride-7 samples: [t, rx, ry, rz, vx, vy, vz, ...] */
  readonly samples: Float64Array;
  readonly finalT: number;
  readonly finalR: readonly [number, number, number];
  readonly finalV: readonly [number, number, number];
  readonly steps: number;
  readonly truncatedReason?: 'impact' | 'step_budget';
}

// Yoshida (1990) 4th-order symplectic composition coefficients
const CBRT_2 = Math.cbrt(2);
const W1 = 1 / (2 - CBRT_2);
const W0 = -CBRT_2 / (2 - CBRT_2);

const C1 = 0.5 * W1;
const C2 = 0.5 * (W0 + W1);
const C3 = C2;
const C4 = C1;

const D1 = W1;
const D2 = W0;
const D3 = W1;

/**
 * 4th-order Symplectic Yoshida (Forest-Ruth) integrator for 3D Hamiltonian gravitational systems:
 *   dr/dt = v,   dv/dt = a(t, r)
 *
 * Preserves phase-space volume and exhibits bounded long-term energy / Jacobi constant error
 * with zero secular energy drift. Supports forward and backward time propagation.
 */
export function integrateYoshida4(
  r0: readonly [number, number, number],
  v0: readonly [number, number, number],
  t0: number,
  tEnd: number,
  accelFn: (t: number, r: Float64Array, outA: Float64Array) => void,
  options?: YoshidaOptions
): YoshidaResult {
  const maxSteps = Math.min(50_000, options?.maxSteps ?? 50_000);
  const maxOut = Math.min(4096, Math.max(2, options?.maxOutputSamples ?? 1400));
  const shouldStop = options?.shouldStop;

  const r = Float64Array.from(r0);
  const v = Float64Array.from(v0);
  const a = new Float64Array(3);

  const span = tEnd - t0;
  if (Math.abs(span) < 1e-12) {
    const out = Float64Array.from([t0, r[0]!, r[1]!, r[2]!, v[0]!, v[1]!, v[2]!]);
    return {
      samples: out,
      finalT: t0,
      finalR: [r[0]!, r[1]!, r[2]!],
      finalV: [v[0]!, v[1]!, v[2]!],
      steps: 0,
    };
  }

  const dir = span >= 0 ? 1 : -1;
  const absSpan = Math.abs(span);
  const requestedStep = options?.stepSec ?? Math.max(60, absSpan / 4000);
  const totalStepsNeeded = Math.ceil(absSpan / requestedStep);
  const stepsToRun = Math.min(maxSteps, totalStepsNeeded);
  const h = dir * (absSpan / totalStepsNeeded);
  const absH = Math.abs(h);

  const recorded: number[] = [t0, r[0]!, r[1]!, r[2]!, v[0]!, v[1]!, v[2]!];
  const sampleStrideSteps = Math.max(1, Math.floor(stepsToRun / (maxOut - 1)));

  let t = t0;
  let steps = 0;
  let truncatedReason: 'impact' | 'step_budget' | undefined;

  for (let s = 1; s <= stepsToRun; s++) {
    // Adjust final step cleanly so we land exactly on tEnd if within step budget
    const stepH =
      s === totalStepsNeeded ? tEnd - t : h;

    // Drift 1
    r[0]! += C1 * stepH * v[0]!;
    r[1]! += C1 * stepH * v[1]!;
    r[2]! += C1 * stepH * v[2]!;
    const t1 = t + C1 * stepH;

    // Kick 1
    accelFn(t1, r, a);
    v[0]! += D1 * stepH * a[0]!;
    v[1]! += D1 * stepH * a[1]!;
    v[2]! += D1 * stepH * a[2]!;

    // Drift 2
    r[0]! += C2 * stepH * v[0]!;
    r[1]! += C2 * stepH * v[1]!;
    r[2]! += C2 * stepH * v[2]!;
    const t2 = t1 + C2 * stepH;

    // Kick 2
    accelFn(t2, r, a);
    v[0]! += D2 * stepH * a[0]!;
    v[1]! += D2 * stepH * a[1]!;
    v[2]! += D2 * stepH * a[2]!;

    // Drift 3
    r[0]! += C3 * stepH * v[0]!;
    r[1]! += C3 * stepH * v[1]!;
    r[2]! += C3 * stepH * v[2]!;
    const t3 = t2 + C3 * stepH;

    // Kick 3
    accelFn(t3, r, a);
    v[0]! += D3 * stepH * a[0]!;
    v[1]! += D3 * stepH * a[1]!;
    v[2]! += D3 * stepH * a[2]!;

    // Drift 4
    r[0]! += C4 * stepH * v[0]!;
    r[1]! += C4 * stepH * v[1]!;
    r[2]! += C4 * stepH * v[2]!;
    t = t3 + C4 * stepH;
    steps = s;

    if (
      !Number.isFinite(r[0]) ||
      !Number.isFinite(r[1]) ||
      !Number.isFinite(r[2]) ||
      !Number.isFinite(v[0]) ||
      !Number.isFinite(v[1]) ||
      !Number.isFinite(v[2])
    ) {
      throw new PhysicsIntegrityError('Yoshida symplectic integrator produced non-finite state.');
    }

    if (shouldStop?.(t, r, v)) {
      recorded.push(t, r[0]!, r[1]!, r[2]!, v[0]!, v[1]!, v[2]!);
      truncatedReason = 'impact';
      break;
    }

    if (s % sampleStrideSteps === 0 && recorded.length / 7 < maxOut) {
      recorded.push(t, r[0]!, r[1]!, r[2]!, v[0]!, v[1]!, v[2]!);
    }
  }

  if (!truncatedReason && totalStepsNeeded > maxSteps && absH > 0) {
    truncatedReason = 'step_budget';
  }

  if (recorded[recorded.length - 7] !== t) {
    recorded.push(t, r[0]!, r[1]!, r[2]!, v[0]!, v[1]!, v[2]!);
  }

  return {
    samples: Float64Array.from(recorded),
    finalT: t,
    finalR: [r[0]!, r[1]!, r[2]!],
    finalV: [v[0]!, v[1]!, v[2]!],
    steps,
    truncatedReason,
  };
}
