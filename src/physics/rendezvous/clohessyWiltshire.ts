import type { StateVector, Vec3 } from '../types';
import { getBody } from '../constants/bodies';
import { add, scale } from '../math/vec3';
import { bciToVnb, applyImpulsiveBurn } from '../frames/vnb';
import { propagateUniversal } from '../kepler/universal';
import { computeLvlhBasis, computeLvlhRelativeState } from './lvlh';

export interface CwState {
  /** [R-Bar (x), V-Bar (y), C-Bar (z)] in meters */
  readonly rRic: Vec3;
  /** [R-Dot (vx), V-Dot (vy), C-Dot (vz)] in m/s */
  readonly vRic: Vec3;
}

export interface CwTwoBurnSolution {
  /** Departure impulsive delta-v in RIC [R-Bar, V-Bar, C-Bar] (m/s) */
  readonly dv1Ric: Vec3;
  /** Arrival braking delta-v in RIC [R-Bar, V-Bar, C-Bar] (m/s) */
  readonly dv2Ric: Vec3;
  readonly dv1MagMps: number;
  readonly dv2MagMps: number;
  readonly totalDvMps: number;
  readonly transferTimeSec: number;
}

/**
 * Closed-form Clohessy–Wiltshire (Hill's) linearized relative-motion propagator
 * for a circular reference orbit with mean motion `n` (rad/s).
 * Convention: x = R-Bar (radial out), y = V-Bar (along-track), z = C-Bar (cross-track).
 */
export function propagateCwState(
  r0Ric: Vec3,
  v0Ric: Vec3,
  n: number,
  dtSec: number
): CwState {
  const [x0, y0, z0] = r0Ric;
  const [vx0, vy0, vz0] = v0Ric;
  if (Math.abs(n) < 1e-12 || Math.abs(dtSec) < 1e-12) {
    return { rRic: [...r0Ric] as [number, number, number], vRic: [...v0Ric] as [number, number, number] };
  }

  const nt = n * dtSec;
  const c = Math.cos(nt);
  const s = Math.sin(nt);

  // Position (Phi_rr * r0 + Phi_rv * v0)
  const x = (4 - 3 * c) * x0 + (s / n) * vx0 + (2 / n) * (1 - c) * vy0;
  const y =
    6 * (s - nt) * x0 +
    y0 -
    (2 / n) * (1 - c) * vx0 +
    ((4 * s - 3 * nt) / n) * vy0;
  const z = c * z0 + (s / n) * vz0;

  // Velocity (Phi_vr * r0 + Phi_vv * v0)
  const vx = 3 * n * s * x0 + c * vx0 + 2 * s * vy0;
  const vy = 6 * n * (c - 1) * x0 - 2 * s * vx0 + (4 * c - 3) * vy0;
  const vz = -n * s * z0 + c * vz0;

  return {
    rRic: [x, y, z],
    vRic: [vx, vy, vz],
  };
}

/**
 * Analytical Clohessy–Wiltshire Two-Burn Rendezvous Solver:
 * Computes the exact departure burn `dv1Ric` at t = 0 and braking burn `dv2Ric` at t = dtSec
 * to drive the chaser from `(r0Ric, v0Ric)` to stationary docking `(0, 0, 0)` at the target!
 * Returns null near singular transfer angles (sin(nt) ~ 0 for out-of-plane or det(Phi_rv) ~ 0).
 */
export function solveCwTwoBurnIntercept(
  r0Ric: Vec3,
  v0Ric: Vec3,
  n: number,
  transferTimeSec: number
): CwTwoBurnSolution | null {
  if (n <= 0 || transferTimeSec <= 1) return null;
  const nt = n * transferTimeSec;
  const c = Math.cos(nt);
  const s = Math.sin(nt);

  // In-plane 2x2 sub-matrix Phi_rv:
  // [ a11  a12 ] = [ s/n,          2(1-c)/n     ]
  // [ a21  a22 ] = [ -2(1-c)/n,    (4s - 3nt)/n ]
  const a11 = s / n;
  const a12 = (2 * (1 - c)) / n;
  const a21 = -a12;
  const a22 = (4 * s - 3 * nt) / n;
  const det = a11 * a22 - a12 * a21;
  if (Math.abs(det) < 1e-9) return null;

  // Free drift position at t = transferTimeSec with v0 = 0 (Phi_rr * r0):
  const [x0, y0, z0] = r0Ric;
  const rxFree = (4 - 3 * c) * x0;
  const ryFree = 6 * (s - nt) * x0 + y0;

  // Solve Phi_rv * v0Req = -Phi_rr * r0
  const vxReq = (a22 * -rxFree - a12 * -ryFree) / det;
  const vyReq = (-a21 * -rxFree + a11 * -ryFree) / det;

  // Out-of-plane: z(t) = c*z0 + (s/n)*vzReq = 0 -> vzReq = -n*cot(nt)*z0
  let vzReq = 0;
  if (Math.abs(z0) > 1e-6) {
    if (Math.abs(s) < 1e-5) return null;
    vzReq = (-n * c * z0) / s;
  }

  const dv1Ric: Vec3 = [vxReq - v0Ric[0], vyReq - v0Ric[1], vzReq - v0Ric[2]];
  const arrival = propagateCwState(r0Ric, [vxReq, vyReq, vzReq], n, transferTimeSec);
  const dv2Ric: Vec3 = [-arrival.vRic[0], -arrival.vRic[1], -arrival.vRic[2]];

  const dv1MagMps = Math.hypot(dv1Ric[0], dv1Ric[1], dv1Ric[2]);
  const dv2MagMps = Math.hypot(dv2Ric[0], dv2Ric[1], dv2Ric[2]);

  return {
    dv1Ric,
    dv2Ric,
    dv1MagMps,
    dv2MagMps,
    totalDvMps: dv1MagMps + dv2MagMps,
    transferTimeSec,
  };
}

export interface CwTwoBurnVnbPlan {
  readonly burn1EpochSec: number;
  readonly burn1DvVnb: Vec3;
  readonly burn2EpochSec: number;
  readonly burn2DvVnb: Vec3;
  readonly dv1MagMps: number;
  readonly dv2MagMps: number;
  readonly totalDvMps: number;
  readonly transferTimeSec: number;
}

/**
 * Computes an executable 2-burn VNB maneuver pair (Departure at chaserState.epochSec +
 * Braking at epochSec + transferTimeSec) using the Clohessy–Wiltshire targeting equations
 * projected cleanly from Target LVLH/RIC into BCI and then Chaser VNB!
 */
export function computeCwTwoBurnVnbPlan(
  chaserState: StateVector,
  targetState: StateVector,
  transferTimeSec: number
): CwTwoBurnVnbPlan | null {
  if (chaserState.bodyId !== targetState.bodyId) return null;
  const body = getBody(targetState.bodyId);
  const rT = Math.hypot(targetState.r[0], targetState.r[1], targetState.r[2]);
  if (rT <= body.radius) return null;
  const n = Math.sqrt(body.mu / (rT * rT * rT));

  const rel0 = computeLvlhRelativeState(chaserState, targetState);
  const cw = solveCwTwoBurnIntercept(
    [rel0.rBarMeters, rel0.vBarMeters, rel0.cBarMeters],
    [rel0.rDotMps, rel0.vDotMps, rel0.cDotMps],
    n,
    transferTimeSec
  );
  if (!cw) return null;

  // Convert Burn 1 from Target LVLH/RIC -> BCI -> Chaser VNB
  const basis1 = computeLvlhBasis(targetState);
  const dv1Bci = add(
    add(scale(basis1.rHat, cw.dv1Ric[0]), scale(basis1.iHat, cw.dv1Ric[1])),
    scale(basis1.cHat, cw.dv1Ric[2])
  );
  const burn1DvVnb = bciToVnb(dv1Bci, chaserState);

  // Propagate nonlinearly to arrival epoch so Burn 2 matches the true nonlinear Target velocity!
  const chaserPost1 = applyImpulsiveBurn(chaserState, burn1DvVnb);
  const chaserArrival = propagateUniversal(chaserPost1, transferTimeSec, body.mu);
  const targetArrival = propagateUniversal(targetState, transferTimeSec, body.mu);
  const dv2Bci: Vec3 = [
    targetArrival.v[0] - chaserArrival.v[0],
    targetArrival.v[1] - chaserArrival.v[1],
    targetArrival.v[2] - chaserArrival.v[2],
  ];
  const burn2DvVnb = bciToVnb(dv2Bci, chaserArrival);

  const dv1MagMps = Math.hypot(burn1DvVnb[0], burn1DvVnb[1], burn1DvVnb[2]);
  const dv2MagMps = Math.hypot(burn2DvVnb[0], burn2DvVnb[1], burn2DvVnb[2]);

  return {
    burn1EpochSec: chaserState.epochSec,
    burn1DvVnb,
    burn2EpochSec: chaserState.epochSec + transferTimeSec,
    burn2DvVnb,
    dv1MagMps,
    dv2MagMps,
    totalDvMps: dv1MagMps + dv2MagMps,
    transferTimeSec,
  };
}
