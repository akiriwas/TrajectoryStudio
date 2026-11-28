import type {
  CelestialBody,
  OrbitalElements,
  PropagatorCapabilities,
  StateVector,
  TrajectoryEvent,
  TrajectorySegment,
  Vec3,
} from '../types';
import { integrateRk45 } from '../math/rk45';
import { stateVectorToElements } from '../kepler/coe';
import { assertFiniteState } from '../validation/sanitize';
import { norm } from '../math/vec3';
import { computeDragAcceleration, type DragConfig } from './atmosphere';

export const J2_CAPABILITIES: PropagatorCapabilities = {
  id: 'j2_rk45',
  isAsync: true,
  supportsManeuvers: true,
  supportsCoeEditing: true,
  supportsBackwardTime: true,
  supportsMultiBody: false,
  maxSafeTimeWarp: 50_000,
  validitySummary:
    'Numerical Dormand-Prince RK45 with zonal harmonic J₂ equatorial bulge gravity. Accurately demonstrates nodal regression (Ω̇), apsidal precession (ω̇), and Sun-Synchronous Orbits.',
};

/**
 * Computes exact point-mass + J2 oblateness acceleration (m/s^2) in BCI equatorial frame.
 */
export function computeJ2Acceleration(r: Vec3, body: CelestialBody): Vec3 {
  const x = r[0];
  const y = r[1];
  const z = r[2];
  const r2 = x * x + y * y + z * z;
  const rMag = Math.sqrt(r2);
  const r3 = r2 * rMag;
  const r5 = r3 * r2;

  const muOverR3 = -body.mu / r3;
  const z2OverR2 = (z * z) / r2;
  const j2Factor = (1.5 * body.j2 * body.mu * body.radius * body.radius) / r5;

  const ax = muOverR3 * x + j2Factor * x * (5 * z2OverR2 - 1);
  const ay = muOverR3 * y + j2Factor * y * (5 * z2OverR2 - 1);
  const az = muOverR3 * z + j2Factor * z * (5 * z2OverR2 - 3);
  return [ax, ay, az];
}

/**
 * Closed-form orbit-averaged secular J2 precession rates (rad/s & deg/day):
 * - Nodal precession:   Omega_dot = -3/2 * J2 * (R / p)^2 * n * cos(i)
 * - Apsidal precession: omega_dot =  3/4 * J2 * (R / p)^2 * n * (5*cos^2(i) - 1)
 */
export function computeAnalyticalJ2Rates(
  elements: OrbitalElements,
  body: CelestialBody
): {
  raanDotRadPerSec: number;
  raanDotDegPerDay: number;
  argpDotRadPerSec: number;
  argpDotDegPerDay: number;
} | null {
  if (elements.semiMajorAxis <= 0 || !Number.isFinite(elements.semiMajorAxis)) {
    return null;
  }
  const a = elements.semiMajorAxis;
  const p = elements.semiLatusRectum;
  const n = Math.sqrt(body.mu / (a * a * a));
  const rpRatio = body.radius / p;
  const cosI = Math.cos(elements.inclination);

  const common = 1.5 * body.j2 * rpRatio * rpRatio * n;
  const raanDotRadPerSec = -common * cosI;
  const argpDotRadPerSec = 0.5 * common * (5 * cosI * cosI - 1);
  const toDegPerDay = (180 / Math.PI) * 86_400;

  return {
    raanDotRadPerSec,
    raanDotDegPerDay: raanDotRadPerSec * toDegPerDay,
    argpDotRadPerSec,
    argpDotDegPerDay: argpDotRadPerSec * toDegPerDay,
  };
}

/**
 * Integrates a single spacecraft state under central gravity + J2 (+ optional atmospheric drag)
 * from initial.epochSec to targetEpochSec.
 */
export function propagateJ2State(
  initial: StateVector,
  targetEpochSec: number,
  body: CelestialBody,
  maxSteps = 50_000,
  dragConfig?: DragConfig
): StateVector {
  assertFiniteState(initial, 'propagateJ2State.initial');
  if (Math.abs(targetEpochSec - initial.epochSec) < 1e-9) {
    return { ...initial, epochSec: targetEpochSec };
  }

  const y0 = [initial.r[0], initial.r[1], initial.r[2], initial.v[0], initial.v[1], initial.v[2]];
  const deriv = (_t: number, y: Float64Array, out: Float64Array) => {
    const rVec: Vec3 = [y[0]!, y[1]!, y[2]!];
    const vVec: Vec3 = [y[3]!, y[4]!, y[5]!];
    const aJ2 = computeJ2Acceleration(rVec, body);
    const aDrag = computeDragAcceleration(rVec, vVec, body, dragConfig);
    out[0] = vVec[0];
    out[1] = vVec[1];
    out[2] = vVec[2];
    out[3] = aJ2[0] + aDrag[0];
    out[4] = aJ2[1] + aDrag[1];
    out[5] = aJ2[2] + aDrag[2];
  };

  // Stop cleanly at surface or 80 km dense re-entry interface when drag is active
  const stopRadius = dragConfig?.enabled && body.id === 'earth' ? body.radius + 80_000 : body.radius;

  const res = integrateRk45(y0, initial.epochSec, targetEpochSec, deriv, {
    rtol: 1e-9,
    atol: 1e-6,
    maxSteps,
    maxOutputSamples: 2,
    shouldStop: (_t, y) => Math.hypot(y[0]!, y[1]!, y[2]!) <= stopRadius,
  });

  return assertFiniteState(
    {
      epochSec: res.finalT,
      bodyId: initial.bodyId,
      r: [res.finalY[0]!, res.finalY[1]!, res.finalY[2]!],
      v: [res.finalY[3]!, res.finalY[4]!, res.finalY[5]!],
    },
    'propagateJ2State.result'
  );
}

/**
 * Numerically integrates a multi-orbit J2 (+ optional atmospheric drag) trajectory segment using RK45,
 * recording up to `maxSamples` (<= 4096) packed [t, rx, ry, rz, vx, vy, vz] vertices.
 */
export function sampleJ2Trajectory(
  initial: StateVector,
  body: CelestialBody,
  durationSec: number,
  options?: {
    maxSamples?: number;
    maxSteps?: number;
    segmentIndex?: number;
    sourceNodeId?: string | null;
    dragConfig?: DragConfig;
  }
): TrajectorySegment {
  assertFiniteState(initial, 'sampleJ2Trajectory.initial');
  const dragConfig = options?.dragConfig;
  const y0 = [initial.r[0], initial.r[1], initial.r[2], initial.v[0], initial.v[1], initial.v[2]];
  const deriv = (_t: number, y: Float64Array, out: Float64Array) => {
    const rVec: Vec3 = [y[0]!, y[1]!, y[2]!];
    const vVec: Vec3 = [y[3]!, y[4]!, y[5]!];
    const aJ2 = computeJ2Acceleration(rVec, body);
    const aDrag = computeDragAcceleration(rVec, vVec, body, dragConfig);
    out[0] = vVec[0];
    out[1] = vVec[1];
    out[2] = vVec[2];
    out[3] = aJ2[0] + aDrag[0];
    out[4] = aJ2[1] + aDrag[1];
    out[5] = aJ2[2] + aDrag[2];
  };

  const stopRadius = dragConfig?.enabled && body.id === 'earth' ? body.radius + 80_000 : body.radius;

  const res = integrateRk45(y0, initial.epochSec, initial.epochSec + durationSec, deriv, {
    rtol: 1e-9,
    atol: 1e-6,
    maxSteps: options?.maxSteps ?? 50_000,
    maxOutputSamples: options?.maxSamples ?? 1200,
    shouldStop: (_t, y) => Math.hypot(y[0]!, y[1]!, y[2]!) <= stopRadius,
  });

  const elements = stateVectorToElements(initial, body.mu);
  const events: TrajectoryEvent[] = [];
  if (res.truncatedReason === 'impact') {
    events.push({
      kind: 'impact',
      epochSec: res.finalT,
      bodyId: initial.bodyId,
      r: [res.finalY[0]!, res.finalY[1]!, res.finalY[2]!],
      v: [res.finalY[3]!, res.finalY[4]!, res.finalY[5]!],
    });
  }

  return {
    segmentIndex: options?.segmentIndex ?? 0,
    bodyId: initial.bodyId,
    startEpochSec: initial.epochSec,
    endEpochSec: res.finalT,
    initialState: initial,
    elements,
    samples: res.samples,
    events,
    sourceNodeId: options?.sourceNodeId ?? null,
    truncatedReason: res.truncatedReason,
    isClosed: false,
  };
}

/**
 * Fast linear interpolation along a pre-sampled numerical TrajectorySegment
 * so 60 FPS playback scrubs smoothly across pre-computed Web Worker trajectories!
 */
export function interpolateTrajectorySegment(
  segment: TrajectorySegment,
  targetEpochSec: number
): StateVector | null {
  const n = segment.samples.length / 7;
  if (n < 1) return null;
  const tFirst = segment.samples[0]!;
  const tLast = segment.samples[(n - 1) * 7]!;
  if (targetEpochSec < tFirst || targetEpochSec > tLast) return null;
  if (n === 1) {
    return {
      epochSec: tFirst,
      bodyId: segment.bodyId,
      r: [segment.samples[1]!, segment.samples[2]!, segment.samples[3]!],
      v: [segment.samples[4]!, segment.samples[5]!, segment.samples[6]!],
    };
  }

  // Binary search for bracketing interval [lo, hi]
  let lo = 0;
  let hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (segment.samples[mid * 7]! <= targetEpochSec) lo = mid;
    else hi = mid;
  }

  const o0 = lo * 7;
  const o1 = hi * 7;
  const t0 = segment.samples[o0]!;
  const t1 = segment.samples[o1]!;
  const frac = t1 > t0 ? (targetEpochSec - t0) / (t1 - t0) : 0;

  const r: Vec3 = [
    segment.samples[o0 + 1]! + frac * (segment.samples[o1 + 1]! - segment.samples[o0 + 1]!),
    segment.samples[o0 + 2]! + frac * (segment.samples[o1 + 2]! - segment.samples[o0 + 2]!),
    segment.samples[o0 + 3]! + frac * (segment.samples[o1 + 3]! - segment.samples[o0 + 3]!),
  ];
  const v: Vec3 = [
    segment.samples[o0 + 4]! + frac * (segment.samples[o1 + 4]! - segment.samples[o0 + 4]!),
    segment.samples[o0 + 5]! + frac * (segment.samples[o1 + 5]! - segment.samples[o0 + 5]!),
    segment.samples[o0 + 6]! + frac * (segment.samples[o1 + 6]! - segment.samples[o0 + 6]!),
  ];
  if (norm(r) <= 0) return null;
  return { epochSec: targetEpochSec, bodyId: segment.bodyId, r, v };
}
