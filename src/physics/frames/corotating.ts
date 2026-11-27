import type { StateVector, Vec3 } from '../types';
import { CELESTIAL_BODIES } from '../constants/bodies';
import { rotateZ } from '../math/vec3';

export type LagrangePointId = 'L1' | 'L2' | 'L3' | 'L4' | 'L5';

export interface Cr3bpSystemParams {
  /** Primary (Earth) GM in m^3/s^2 */
  readonly mu1: number;
  /** Secondary (Moon) GM in m^3/s^2 */
  readonly mu2: number;
  /** Total GM (mu1 + mu2) in m^3/s^2 */
  readonly muTotal: number;
  /** Dimensionless CR3BP mass parameter mu* = mu2 / (mu1 + mu2) */
  readonly muStar: number;
  /** Constant circular primary-secondary separation D in meters */
  readonly distanceMeters: number;
  /** Constant synodic angular velocity omega = sqrt((mu1 + mu2) / D^3) in rad/s */
  readonly omegaSyn: number;
  /** Synodic orbital period T = 2*pi / omega in seconds */
  readonly periodSec: number;
  /** Characteristic velocity V* = omega * D in m/s */
  readonly charVelocityMps: number;
}

export interface LagrangePointInfo {
  readonly id: LagrangePointId;
  readonly label: string;
  readonly stability: 'unstable' | 'stable';
  /** Position in barycentric co-rotating frame (meters) */
  readonly posRotMeters: Vec3;
  /** Position in canonical dimensionless CR3BP units (D = 1) */
  readonly posDimless: Vec3;
  /** Dimensionless Jacobi constant C_J of a stationary particle at this point */
  readonly jacobiDimless: number;
}

const D_EARTH_MOON = 384_400_000;
const MU_EARTH = CELESTIAL_BODIES.earth.mu;
const MU_MOON = CELESTIAL_BODIES.moon.mu;
const MU_TOTAL = MU_EARTH + MU_MOON;
const OMEGA_EM = Math.sqrt(MU_TOTAL / (D_EARTH_MOON * D_EARTH_MOON * D_EARTH_MOON));

/**
 * Idealized Circular Coplanar Earth–Moon CR3BP parameters (Phase 1.5 §2.3):
 * e_Moon = 0, i_Moon = 0 so L1–L5 are strictly stationary and Jacobi constant C_J is an exact invariant.
 */
export const CR3BP_EARTH_MOON: Cr3bpSystemParams = {
  mu1: MU_EARTH,
  mu2: MU_MOON,
  muTotal: MU_TOTAL,
  muStar: MU_MOON / MU_TOTAL,
  distanceMeters: D_EARTH_MOON,
  omegaSyn: OMEGA_EM,
  periodSec: (2 * Math.PI) / OMEGA_EM,
  charVelocityMps: OMEGA_EM * D_EARTH_MOON,
};

/**
 * Barycentric inertial positions & velocities of Earth (M1) and Moon (M2) at epochSec in idealized CR3BP.
 */
export function getCr3bpPrimariesInertial(
  epochSec: number,
  sys: Cr3bpSystemParams = CR3BP_EARTH_MOON
): {
  readonly r1: Vec3;
  readonly v1: Vec3;
  readonly r2: Vec3;
  readonly v2: Vec3;
} {
  const theta = sys.omegaSyn * epochSec;
  const c = Math.cos(theta);
  const s = Math.sin(theta);

  const d1 = -sys.muStar * sys.distanceMeters;
  const d2 = (1 - sys.muStar) * sys.distanceMeters;
  const v1Mag = d1 * sys.omegaSyn;
  const v2Mag = d2 * sys.omegaSyn;

  return {
    r1: [d1 * c, d1 * s, 0],
    v1: [-v1Mag * s, v1Mag * c, 0],
    r2: [d2 * c, d2 * s, 0],
    v2: [-v2Mag * s, v2Mag * c, 0],
  };
}

/**
 * Convert Earth-centered inertial StateVector -> Barycentric inertial (rB, vB).
 */
export function earthInertialToBarycentricInertial(
  state: StateVector,
  sys: Cr3bpSystemParams = CR3BP_EARTH_MOON
): { readonly rB: Vec3; readonly vB: Vec3 } {
  const { r1, v1 } = getCr3bpPrimariesInertial(state.epochSec, sys);
  return {
    rB: [state.r[0] + r1[0], state.r[1] + r1[1], state.r[2] + r1[2]],
    vB: [state.v[0] + v1[0], state.v[1] + v1[1], state.v[2] + v1[2]],
  };
}

/**
 * Convert Barycentric inertial (rB, vB) -> Earth-centered inertial StateVector.
 */
export function barycentricInertialToEarthInertial(
  rB: Vec3,
  vB: Vec3,
  epochSec: number,
  sys: Cr3bpSystemParams = CR3BP_EARTH_MOON
): StateVector {
  const { r1, v1 } = getCr3bpPrimariesInertial(epochSec, sys);
  return {
    epochSec,
    bodyId: 'earth',
    r: [rB[0] - r1[0], rB[1] - r1[1], rB[2] - r1[2]],
    v: [vB[0] - v1[0], vB[1] - v1[1], vB[2] - v1[2]],
  };
}

/**
 * Transform Barycentric Inertial (rB, vB) -> Barycentric Co-Rotating (rRot, vRot) at epochSec.
 * Uses exact transport theorem: v_rot = R(-wt) v_B - omega x r_rot.
 */
export function barycentricInertialToRotating(
  rB: Vec3,
  vB: Vec3,
  epochSec: number,
  sys: Cr3bpSystemParams = CR3BP_EARTH_MOON
): { readonly rRot: Vec3; readonly vRot: Vec3 } {
  const theta = sys.omegaSyn * epochSec;
  const rRot = rotateZ(rB, -theta);
  const vRotRaw = rotateZ(vB, -theta);
  // omega x rRot = (0, 0, w) x (x, y, z) = (-w*y, w*x, 0)
  // vRot = vRotRaw - omega x rRot = (vx + w*y, vy - w*x, vz)
  const vRot: Vec3 = [
    vRotRaw[0] + sys.omegaSyn * rRot[1],
    vRotRaw[1] - sys.omegaSyn * rRot[0],
    vRotRaw[2],
  ];
  return { rRot, vRot };
}

/**
 * Transform Barycentric Co-Rotating (rRot, vRot) -> Barycentric Inertial (rB, vB) at epochSec.
 */
export function rotatingToBarycentricInertial(
  rRot: Vec3,
  vRot: Vec3,
  epochSec: number,
  sys: Cr3bpSystemParams = CR3BP_EARTH_MOON
): { readonly rB: Vec3; readonly vB: Vec3 } {
  const theta = sys.omegaSyn * epochSec;
  const rB = rotateZ(rRot, theta);
  // v_inertial_in_rot = vRot + omega x rRot = (vx - w*y, vy + w*x, vz)
  const vInRot: Vec3 = [
    vRot[0] - sys.omegaSyn * rRot[1],
    vRot[1] + sys.omegaSyn * rRot[0],
    vRot[2],
  ];
  const vB = rotateZ(vInRot, theta);
  return { rB, vB };
}

/**
 * Convenience: Earth-centered inertial StateVector -> Barycentric Co-Rotating (rRot, vRot).
 */
export function earthInertialToRotating(
  state: StateVector,
  sys: Cr3bpSystemParams = CR3BP_EARTH_MOON
): { readonly rRot: Vec3; readonly vRot: Vec3 } {
  const { rB, vB } = earthInertialToBarycentricInertial(state, sys);
  return barycentricInertialToRotating(rB, vB, state.epochSec, sys);
}

/**
 * Convenience: Barycentric Co-Rotating (rRot, vRot) -> Earth-centered inertial StateVector.
 */
export function rotatingToEarthInertial(
  rRot: Vec3,
  vRot: Vec3,
  epochSec: number,
  sys: Cr3bpSystemParams = CR3BP_EARTH_MOON
): StateVector {
  const { rB, vB } = rotatingToBarycentricInertial(rRot, vRot, epochSec, sys);
  return barycentricInertialToEarthInertial(rB, vB, epochSec, sys);
}

/**
 * Exact net acceleration in the Barycentric Co-Rotating CR3BP frame (SI m/s^2).
 * Equals [0, 0, 0] to machine precision at all 5 Lagrange points (L1–L5) when vRot = [0, 0, 0].
 */
export function cr3bpRotatingAcceleration(
  rRot: Vec3,
  vRot: Vec3,
  sys: Cr3bpSystemParams = CR3BP_EARTH_MOON
): Vec3 {
  const [x, y, z] = rRot;
  const [vx, vy] = vRot;
  const x1 = -sys.muStar * sys.distanceMeters;
  const x2 = (1 - sys.muStar) * sys.distanceMeters;

  const dx1 = x - x1;
  const dx2 = x - x2;
  const r1Sq = dx1 * dx1 + y * y + z * z;
  const r2Sq = dx2 * dx2 + y * y + z * z;
  const r1Cubed = r1Sq * Math.sqrt(r1Sq);
  const r2Cubed = r2Sq * Math.sqrt(r2Sq);

  const w = sys.omegaSyn;
  const w2 = w * w;

  const ax = 2 * w * vy + w2 * x - (sys.mu1 * dx1) / r1Cubed - (sys.mu2 * dx2) / r2Cubed;
  const ay = -2 * w * vx + w2 * y - (sys.mu1 * y) / r1Cubed - (sys.mu2 * y) / r2Cubed;
  const az = -(sys.mu1 * z) / r1Cubed - (sys.mu2 * z) / r2Cubed;
  return [ax, ay, az];
}

/**
 * Exact Jacobi Constant C_J of the Circular Restricted Three-Body Problem:
 *   C_J (dimless) = x^2 + y^2 + 2*(1-mu)/r1 + 2*mu/r2 - (vx^2 + vy^2 + vz^2)
 *   C_J (SI m^2/s^2) = V_char^2 * C_J (dimless)
 */
export function computeJacobiConstant(
  rRot: Vec3,
  vRot: Vec3,
  sys: Cr3bpSystemParams = CR3BP_EARTH_MOON
): { readonly dimless: number; readonly siM2PerS2: number } {
  const invD = 1 / sys.distanceMeters;
  const invV = 1 / sys.charVelocityMps;

  const x = rRot[0] * invD;
  const y = rRot[1] * invD;
  const z = rRot[2] * invD;
  const vx = vRot[0] * invV;
  const vy = vRot[1] * invV;
  const vz = vRot[2] * invV;

  const r1 = Math.hypot(x + sys.muStar, y, z);
  const r2 = Math.hypot(x - (1 - sys.muStar), y, z);
  const vSq = vx * vx + vy * vy + vz * vz;

  const dimless = x * x + y * y + (2 * (1 - sys.muStar)) / r1 + (2 * sys.muStar) / r2 - vSq;
  const siM2PerS2 = dimless * sys.charVelocityMps * sys.charVelocityMps;
  return { dimless, siM2PerS2 };
}

/**
 * Safeguarded Newton-Raphson + bisection root-finder for collinear CR3BP Lagrange points
 * satisfying: f(x) = x - (1-mu)*(x+mu)/|x+mu|^3 - mu*(x-1+mu)/|x-1+mu|^3 = 0.
 */
function solveCollinearLagrangeX(muStar: number, loInit: number, hiInit: number): number {
  const evalF = (x: number): { f: number; df: number } => {
    const d1 = x + muStar;
    const d2 = x - (1 - muStar);
    const s1 = d1 >= 0 ? 1 : -1;
    const s2 = d2 >= 0 ? 1 : -1;
    const ad1 = Math.abs(d1);
    const ad2 = Math.abs(d2);
    const f = x - ((1 - muStar) * s1) / (ad1 * ad1) - (muStar * s2) / (ad2 * ad2);
    const df = 1 + (2 * (1 - muStar)) / (ad1 * ad1 * ad1) + (2 * muStar) / (ad2 * ad2 * ad2);
    return { f, df };
  };

  let lo = loInit;
  let hi = hiInit;
  let x = 0.5 * (lo + hi);
  for (let i = 0; i < 64; i++) {
    const { f, df } = evalF(x);
    if (f < 0) lo = x;
    else hi = x;
    if (Math.abs(f) < 1e-15 || hi - lo < 1e-15) break;
    const xNext = x - f / df;
    x = xNext > lo && xNext < hi ? xNext : 0.5 * (lo + hi);
  }
  return x;
}

let cachedEarthMoonLagrange: readonly LagrangePointInfo[] | null = null;

/**
 * Computes exact positions of all 5 CR3BP Lagrange Points (L1–L5) in the barycentric
 * co-rotating frame (net rotating acceleration < 1e-13 m/s^2).
 */
export function computeLagrangePoints(
  sys: Cr3bpSystemParams = CR3BP_EARTH_MOON
): readonly LagrangePointInfo[] {
  if (sys === CR3BP_EARTH_MOON && cachedEarthMoonLagrange) {
    return cachedEarthMoonLagrange;
  }

  const mu = sys.muStar;
  const D = sys.distanceMeters;

  const xL1 = solveCollinearLagrangeX(mu, -mu + 1e-4, 1 - mu - 1e-4);
  const xL2 = solveCollinearLagrangeX(mu, 1 - mu + 1e-4, 2.0);
  const xL3 = solveCollinearLagrangeX(mu, -2.0, -mu - 1e-4);
  const xL45 = 0.5 - mu;
  const yL4 = Math.sqrt(3) / 2;

  const makePoint = (
    id: LagrangePointId,
    label: string,
    stability: 'unstable' | 'stable',
    x: number,
    y: number
  ): LagrangePointInfo => {
    const posRotMeters: Vec3 = [x * D, y * D, 0];
    const cj = computeJacobiConstant(posRotMeters, [0, 0, 0], sys).dimless;
    return {
      id,
      label,
      stability,
      posRotMeters,
      posDimless: [x, y, 0],
      jacobiDimless: cj,
    };
  };

  const points: readonly LagrangePointInfo[] = [
    makePoint('L1', 'L₁', 'unstable', xL1, 0),
    makePoint('L2', 'L₂', 'unstable', xL2, 0),
    makePoint('L3', 'L₃', 'unstable', xL3, 0),
    makePoint('L4', 'L₄', 'stable', xL45, yL4),
    makePoint('L5', 'L₅', 'stable', xL45, -yL4),
  ];

  if (sys === CR3BP_EARTH_MOON) {
    cachedEarthMoonLagrange = points;
  }
  return points;
}
