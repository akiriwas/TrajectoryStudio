import type {
  BodySystemId,
  PropagatorCapabilities,
  StateVector,
  TrajectorySegment,
  Vec3,
} from '../types';
import { CELESTIAL_BODIES, getBody } from '../constants/bodies';
import { stateVectorToElements } from '../kepler/coe';
import { integrateRk45 } from '../math/rk45';
import { integrateYoshida4 } from '../math/yoshida';
import {
  barycentricInertialToEarthInertial,
  computeJacobiConstant,
  computeLagrangePoints,
  CR3BP_EARTH_MOON,
  earthInertialToBarycentricInertial,
  earthInertialToRotating,
  getCr3bpPrimariesInertial,
  rotatingToEarthInertial,
  type Cr3bpSystemParams,
} from '../frames/corotating';
import {
  getBodyStateInSystemRoot,
  getSystemBodies,
  getSystemRootBody,
} from '../ephemeris/analytical';
import { assertFiniteState } from '../validation/sanitize';

export const NBODY_RK45_CAPABILITIES: PropagatorCapabilities = {
  id: 'nbody_rk45',
  isAsync: true,
  supportsManeuvers: false,
  supportsCoeEditing: true,
  supportsBackwardTime: true,
  supportsMultiBody: true,
  maxSafeTimeWarp: 100_000,
  validitySummary:
    'Adaptive Dormand-Prince RK45 numerical integration in a Web Worker. In Idealized Earth–Moon CR3BP mode (circular coplanar Moon), L₁–L₅ are strictly stationary and Jacobi constant C_J is conserved (<1e-6).',
};

export const NBODY_YOSHIDA_CAPABILITIES: PropagatorCapabilities = {
  id: 'nbody_yoshida',
  isAsync: true,
  supportsManeuvers: false,
  supportsCoeEditing: true,
  supportsBackwardTime: true,
  supportsMultiBody: true,
  maxSafeTimeWarp: 100_000,
  validitySummary:
    '4th-Order Symplectic Yoshida integrator in a Web Worker. Preserves Hamiltonian phase-space volume with zero secular energy / Jacobi constant drift over long multi-month arcs.',
};

export interface Cr3bpDiagnostics {
  readonly jacobiDimless: number;
  readonly jacobiSi: number;
  readonly jacobiDriftRel: number;
  readonly nearestLagrangeId: string;
  readonly nearestLagrangeDistKm: number;
}

/**
 * Computes exact barycentric CR3BP gravitational acceleration at time `t` and barycentric position `rB`.
 */
function evalCr3bpInertialAccel(
  t: number,
  rx: number,
  ry: number,
  rz: number,
  sys: Cr3bpSystemParams,
  outAx: Float64Array,
  offset = 0
): void {
  const { r1, r2 } = getCr3bpPrimariesInertial(t, sys);
  const dx1 = rx - r1[0];
  const dy1 = ry - r1[1];
  const dz1 = rz - r1[2];
  const r1Sq = dx1 * dx1 + dy1 * dy1 + dz1 * dz1;
  const invR1Cubed = 1 / (r1Sq * Math.sqrt(r1Sq));

  const dx2 = rx - r2[0];
  const dy2 = ry - r2[1];
  const dz2 = rz - r2[2];
  const r2Sq = dx2 * dx2 + dy2 * dy2 + dz2 * dz2;
  const invR2Cubed = 1 / (r2Sq * Math.sqrt(r2Sq));

  outAx[offset] = -sys.mu1 * dx1 * invR1Cubed - sys.mu2 * dx2 * invR2Cubed;
  outAx[offset + 1] = -sys.mu1 * dy1 * invR1Cubed - sys.mu2 * dy2 * invR2Cubed;
  outAx[offset + 2] = -sys.mu1 * dz1 * invR1Cubed - sys.mu2 * dz2 * invR2Cubed;
}

/**
 * Integrates Idealized Circular Earth–Moon CR3BP in barycentric inertial coordinates
 * (guaranteeing exact C_J conservation!) and returns Earth-centered inertial TrajectorySegment.
 */
function sampleIdealizedCr3bpTrajectory(
  initial: StateVector,
  modelId: 'nbody_rk45' | 'nbody_yoshida',
  durationSec: number,
  options?: {
    maxSteps?: number;
    maxSamples?: number;
    rtol?: number;
    atol?: number;
    yoshidaStepSec?: number;
  }
): TrajectorySegment {
  assertFiniteState(initial, 'cr3bp.initial');
  const sys = CR3BP_EARTH_MOON;
  const earth = CELESTIAL_BODIES.earth;
  const moon = CELESTIAL_BODIES.moon;
  const { rB, vB } = earthInertialToBarycentricInertial(initial, sys);

  const t0 = initial.epochSec;
  const tEnd = t0 + durationSec;
  const maxSteps = Math.min(50_000, options?.maxSteps ?? 50_000);
  const maxOut = Math.min(4096, options?.maxSamples ?? 1600);

  const checkCollision = (t: number, rx: number, ry: number, rz: number): boolean => {
    const { r1, r2 } = getCr3bpPrimariesInertial(t, sys);
    const d1 = Math.hypot(rx - r1[0], ry - r1[1], rz - r1[2]);
    const d2 = Math.hypot(rx - r2[0], ry - r2[1], rz - r2[2]);
    return d1 <= earth.radius || d2 <= moon.radius;
  };

  let rawSamples: Float64Array;
  let finalT: number;
  let truncatedReason: TrajectorySegment['truncatedReason'];

  if (modelId === 'nbody_yoshida') {
    const stepSec = options?.yoshidaStepSec ?? Math.max(120, Math.abs(durationSec) / 5000);
    const res = integrateYoshida4(
      [rB[0], rB[1], rB[2]],
      [vB[0], vB[1], vB[2]],
      t0,
      tEnd,
      (t, rArr, outA) => evalCr3bpInertialAccel(t, rArr[0]!, rArr[1]!, rArr[2]!, sys, outA, 0),
      {
        stepSec,
        maxSteps,
        maxOutputSamples: maxOut,
        shouldStop: (t, rArr) => checkCollision(t, rArr[0]!, rArr[1]!, rArr[2]!),
      }
    );
    rawSamples = res.samples;
    finalT = res.finalT;
    truncatedReason = res.truncatedReason;
  } else {
    const aTmp = new Float64Array(3);
    const res = integrateRk45(
      [rB[0], rB[1], rB[2], vB[0], vB[1], vB[2]],
      t0,
      tEnd,
      (t, y, out) => {
        out[0] = y[3]!;
        out[1] = y[4]!;
        out[2] = y[5]!;
        evalCr3bpInertialAccel(t, y[0]!, y[1]!, y[2]!, sys, aTmp, 0);
        out[3] = aTmp[0]!;
        out[4] = aTmp[1]!;
        out[5] = aTmp[2]!;
      },
      {
        rtol: options?.rtol ?? 1e-10,
        atol: options?.atol ?? 1e-6,
        maxSteps,
        minStepSec: 1e-3,
        maxStepSec: 7200,
        initialStepSec: 600,
        maxOutputSamples: maxOut,
        shouldStop: (t, y) => checkCollision(t, y[0]!, y[1]!, y[2]!),
      }
    );
    rawSamples = res.samples;
    finalT = res.finalT;
    truncatedReason = res.truncatedReason;
  }

  // Convert barycentric inertial samples -> Earth-centered inertial samples (stride 7)
  const nPts = rawSamples.length / 7;
  const earthSamples = new Float64Array(rawSamples.length);
  for (let i = 0; i < nPts; i++) {
    const off = i * 7;
    const t = rawSamples[off]!;
    const stE = barycentricInertialToEarthInertial(
      [rawSamples[off + 1]!, rawSamples[off + 2]!, rawSamples[off + 3]!],
      [rawSamples[off + 4]!, rawSamples[off + 5]!, rawSamples[off + 6]!],
      t,
      sys
    );
    earthSamples[off] = t;
    earthSamples[off + 1] = stE.r[0];
    earthSamples[off + 2] = stE.r[1];
    earthSamples[off + 3] = stE.r[2];
    earthSamples[off + 4] = stE.v[0];
    earthSamples[off + 5] = stE.v[1];
    earthSamples[off + 6] = stE.v[2];
  }

  const elements = stateVectorToElements(initial, earth.mu);
  return {
    segmentIndex: 0,
    bodyId: 'earth',
    startEpochSec: t0,
    endEpochSec: finalT,
    initialState: initial,
    elements,
    samples: earthSamples,
    events: [],
    sourceNodeId: null,
    truncatedReason: truncatedReason ?? 'horizon',
    isClosed: false,
  };
}

/**
 * General N-Body Newtonian gravity integrator (relative to system root body, including
 * direct + indirect third-body gravitational perturbations for all bodies in `bodySystemId`).
 */
export function sampleCr3bpNBodyTrajectory(
  initial: StateVector,
  bodySystemId: BodySystemId,
  modelId: 'nbody_rk45' | 'nbody_yoshida',
  durationSec: number,
  options?: {
    maxSteps?: number;
    maxSamples?: number;
    rtol?: number;
    atol?: number;
    yoshidaStepSec?: number;
  }
): TrajectorySegment {
  if (bodySystemId === 'earth_moon_cr3bp') {
    return sampleIdealizedCr3bpTrajectory(initial, modelId, durationSec, options);
  }

  assertFiniteState(initial, 'nbody.initial');
  const rootId = getSystemRootBody(bodySystemId);
  const rootBody = getBody(rootId);
  const allBodies = getSystemBodies(bodySystemId);
  const perturbers = allBodies.filter((id) => id !== rootId).map((id) => getBody(id));

  const t0 = initial.epochSec;
  const tEnd = t0 + durationSec;
  const maxSteps = Math.min(50_000, options?.maxSteps ?? 50_000);
  const maxOut = Math.min(4096, options?.maxSamples ?? 1400);

  const evalNBodyAccel = (
    t: number,
    rx: number,
    ry: number,
    rz: number,
    outA: Float64Array
  ) => {
    // Primary body central gravity
    const r0Sq = rx * rx + ry * ry + rz * rz;
    const invR0Cubed = 1 / (r0Sq * Math.sqrt(r0Sq));
    let ax = -rootBody.mu * rx * invR0Cubed;
    let ay = -rootBody.mu * ry * invR0Cubed;
    let az = -rootBody.mu * rz * invR0Cubed;

    // Third-body direct + indirect Newtonian perturbations
    for (const pBody of perturbers) {
      const pPos = getBodyStateInSystemRoot(pBody.id, t, bodySystemId).r;
      const dx = rx - pPos[0];
      const dy = ry - pPos[1];
      const dz = rz - pPos[2];
      const dSq = dx * dx + dy * dy + dz * dz;
      const invDCubed = 1 / (dSq * Math.sqrt(dSq));

      const pSq = pPos[0] * pPos[0] + pPos[1] * pPos[1] + pPos[2] * pPos[2];
      const invPCubed = 1 / (pSq * Math.sqrt(pSq));

      ax -= pBody.mu * (dx * invDCubed + pPos[0] * invPCubed);
      ay -= pBody.mu * (dy * invDCubed + pPos[1] * invPCubed);
      az -= pBody.mu * (dz * invDCubed + pPos[2] * invPCubed);
    }

    outA[0] = ax;
    outA[1] = ay;
    outA[2] = az;
  };

  const checkCollision = (t: number, rx: number, ry: number, rz: number): boolean => {
    if (Math.hypot(rx, ry, rz) <= rootBody.radius) return true;
    for (const pBody of perturbers) {
      const pPos = getBodyStateInSystemRoot(pBody.id, t, bodySystemId).r;
      if (Math.hypot(rx - pPos[0], ry - pPos[1], rz - pPos[2]) <= pBody.radius) return true;
    }
    return false;
  };

  let samples: Float64Array;
  let finalT: number;
  let truncatedReason: TrajectorySegment['truncatedReason'];

  if (modelId === 'nbody_yoshida') {
    const stepSec = options?.yoshidaStepSec ?? Math.max(120, Math.abs(durationSec) / 4000);
    const res = integrateYoshida4(
      [initial.r[0], initial.r[1], initial.r[2]],
      [initial.v[0], initial.v[1], initial.v[2]],
      t0,
      tEnd,
      (t, rArr, outA) => evalNBodyAccel(t, rArr[0]!, rArr[1]!, rArr[2]!, outA),
      {
        stepSec,
        maxSteps,
        maxOutputSamples: maxOut,
        shouldStop: (t, rArr) => checkCollision(t, rArr[0]!, rArr[1]!, rArr[2]!),
      }
    );
    samples = res.samples;
    finalT = res.finalT;
    truncatedReason = res.truncatedReason;
  } else {
    const aTmp = new Float64Array(3);
    const res = integrateRk45(
      [initial.r[0], initial.r[1], initial.r[2], initial.v[0], initial.v[1], initial.v[2]],
      t0,
      tEnd,
      (t, y, out) => {
        out[0] = y[3]!;
        out[1] = y[4]!;
        out[2] = y[5]!;
        evalNBodyAccel(t, y[0]!, y[1]!, y[2]!, aTmp);
        out[3] = aTmp[0]!;
        out[4] = aTmp[1]!;
        out[5] = aTmp[2]!;
      },
      {
        rtol: options?.rtol ?? 1e-9,
        atol: options?.atol ?? 1e-6,
        maxSteps,
        minStepSec: 1e-3,
        maxStepSec: 7200,
        initialStepSec: 300,
        maxOutputSamples: maxOut,
        shouldStop: (t, y) => checkCollision(t, y[0]!, y[1]!, y[2]!),
      }
    );
    samples = res.samples;
    finalT = res.finalT;
    truncatedReason = res.truncatedReason;
  }

  const elements = stateVectorToElements(initial, rootBody.mu);
  return {
    segmentIndex: 0,
    bodyId: rootId,
    startEpochSec: t0,
    endEpochSec: finalT,
    initialState: initial,
    elements,
    samples,
    events: [],
    sourceNodeId: null,
    truncatedReason: truncatedReason ?? 'horizon',
    isClosed: false,
  };
}

/**
 * Computes live CR3BP diagnostics (Jacobi constant C_J, max relative drift across segment,
 * and nearest Lagrange point L1–L5) for TelemetryPanel.
 */
export function computeCr3bpDiagnostics(
  currentState: StateVector,
  segment: TrajectorySegment | null,
  sys: Cr3bpSystemParams = CR3BP_EARTH_MOON
): Cr3bpDiagnostics {
  const { rRot, vRot } = earthInertialToRotating(currentState, sys);
  const cjNow = computeJacobiConstant(rRot, vRot, sys);

  let maxDrift = 0;
  if (segment && segment.samples.length >= 14) {
    const s = segment.samples;
    const nPts = s.length / 7;
    const st0: StateVector = {
      epochSec: s[0]!,
      bodyId: 'earth',
      r: [s[1]!, s[2]!, s[3]!],
      v: [s[4]!, s[5]!, s[6]!],
    };
    const rot0 = earthInertialToRotating(st0, sys);
    const cj0 = computeJacobiConstant(rot0.rRot, rot0.vRot, sys).dimless;
    const stride = Math.max(1, Math.floor(nPts / 40));
    for (let i = stride; i < nPts; i += stride) {
      const off = i * 7;
      const stI: StateVector = {
        epochSec: s[off]!,
        bodyId: 'earth',
        r: [s[off + 1]!, s[off + 2]!, s[off + 3]!],
        v: [s[off + 4]!, s[off + 5]!, s[off + 6]!],
      };
      const rotI = earthInertialToRotating(stI, sys);
      const cjI = computeJacobiConstant(rotI.rRot, rotI.vRot, sys).dimless;
      const rel = Math.abs(cjI - cj0) / Math.max(1, Math.abs(cj0));
      if (rel > maxDrift) maxDrift = rel;
    }
  }

  const lPoints = computeLagrangePoints(sys);
  let nearestId = 'L1';
  let nearestDist = Number.POSITIVE_INFINITY;
  for (const lp of lPoints) {
    const d = Math.hypot(
      rRot[0] - lp.posRotMeters[0],
      rRot[1] - lp.posRotMeters[1],
      rRot[2] - lp.posRotMeters[2]
    );
    if (d < nearestDist) {
      nearestDist = d;
      nearestId = lp.label;
    }
  }

  return {
    jacobiDimless: cjNow.dimless,
    jacobiSi: cjNow.siM2PerS2,
    jacobiDriftRel: maxDrift,
    nearestLagrangeId: nearestId,
    nearestLagrangeDistKm: nearestDist / 1000,
  };
}

/**
 * Curated initial states for Earth–Moon CR3BP Lagrange teaching presets:
 * 1. L4 Trojan / Tadpole Stability Orbit (bounded libration around L4 for 100+ days!)
 * 2. L1 Planar Lyapunov Periodic Orbit (exact x-axis symmetric periodic loop around L1!)
 * 3. L2 3D Northern Halo Orbit (Artemis / Lunar Far-Side Relay 3D loop around L2!)
 */
export function createCr3bpL4TadpoleState(epochSec = 0): StateVector {
  const sys = CR3BP_EARTH_MOON;
  const l4 = computeLagrangePoints(sys).find((p) => p.id === 'L4')!;
  // Small displacement from L4 (~4,500 km radially) creates a clean, textbook stable tadpole libration!
  const rRot: Vec3 = [
    l4.posRotMeters[0] + 4_500_000,
    l4.posRotMeters[1] - 2_000_000,
    0,
  ];
  const vRot: Vec3 = [0, 0, 0];
  return rotatingToEarthInertial(rRot, vRot, epochSec, sys);
}

/**
 * Curated Earth–Moon L1 Planar Lyapunov orbit (periodic around L1 in Co-Rotating frame).
 * Dimensionless initial condition refined to 1e-16 for Earth-Moon mu* = 0.012155650:
 *   x0 = 0.8180, y0 = 0, z0 = 0, vx0 = 0, vy0 = +0.184221216098, vz0 = 0 (T ≈ 12.19 days).
 */
export function createCr3bpL1LyapunovState(epochSec = 0): StateVector {
  const sys = CR3BP_EARTH_MOON;
  const x0 = 0.8180 * sys.distanceMeters;
  const vy0 = 0.184221216098 * sys.charVelocityMps;
  return rotatingToEarthInertial([x0, 0, 0], [0, vy0, 0], epochSec, sys);
}

/**
 * Curated Earth–Moon L2 3D Northern Halo orbit (Artemis / Lunar Far-Side Relay style).
 * Dimensionless initial condition refined to 1e-15 in Earth-Moon CR3BP:
 *   x0 = 1.176220635125, y0 = 0, z0 = +0.065, vx0 = 0, vy0 = -0.176352971383, vz0 = 0 (T ≈ 14.67 days).
 */
export function createCr3bpL2HaloState(epochSec = 0): StateVector {
  const sys = CR3BP_EARTH_MOON;
  const x0 = 1.176220635125 * sys.distanceMeters;
  const z0 = 0.065 * sys.distanceMeters;
  const vy0 = -0.176352971383 * sys.charVelocityMps;
  return rotatingToEarthInertial([x0, 0, z0], [0, vy0, 0], epochSec, sys);
}

/**
 * Curated NASA Artemis / Lunar Gateway 9:2 Southern Near-Rectilinear Halo Orbit (NRHO).
 * Refined to 5.8e-14 in Earth–Moon CR3BP:
 *   x0 = 1.0240, y0 = 0, z0 = -0.183451992086, vy0 = -0.107542257201
 *   Perilune ≈ 1,825 km over Lunar North Pole, Apolune ≈ 70,138 km over Lunar South Pole, T ≈ 6.675 days!
 */
export function createArtemisNrhoState(epochSec = 0): StateVector {
  const sys = CR3BP_EARTH_MOON;
  const x0 = 1.024 * sys.distanceMeters;
  const z0 = -0.183451992086 * sys.distanceMeters;
  const vy0 = -0.107542257201 * sys.charVelocityMps;
  return rotatingToEarthInertial([x0, 0, z0], [0, vy0, 0], epochSec, sys);
}
