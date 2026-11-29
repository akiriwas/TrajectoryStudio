import type {
  BodyId,
  BodySystemId,
  ManeuverNode,
  PhysicsModelId,
  StateVector,
  Vec3,
} from '../types';
import { CELESTIAL_BODIES, DEG_TO_RAD, getBody } from '../constants/bodies';
import { elementsToStateVector, stateVectorToElements } from '../kepler/coe';
import { propagateUniversal } from '../kepler/universal';
import {
  propagateWithResolvedSeeds,
  resolveLedgerSeeds,
} from '../maneuvers/ledger';
import {
  propagatePatchedConicsState,
  type PatchedConicsEvaluation,
} from '../propagators/patchedConics';
import { cross, dot, norm, normalize, scale, sub } from '../math/vec3';

export interface LvlhBasis {
  /** R-Bar (+Radial Out): r_t / |r_t| */
  readonly rHat: Vec3;
  /** V-Bar (+Along-Track / Velocity direction): cHat x rHat */
  readonly iHat: Vec3;
  /** C-Bar (+Cross-Track / Angular momentum): (r_t x v_t) / |r_t x v_t| */
  readonly cHat: Vec3;
  /** Target orbital angular velocity vector in BCI (rad/s) */
  readonly omegaVec: Vec3;
}

export interface LvlhRelativeState {
  readonly epochSec: number;
  /** R-Bar radial offset in meters (+ above target, - below target) */
  readonly rBarMeters: number;
  /** V-Bar along-track offset in meters (+ ahead of target, - behind target) */
  readonly vBarMeters: number;
  /** C-Bar cross-track offset in meters (out-of-plane) */
  readonly cBarMeters: number;
  /** Rotating-frame radial velocity (m/s) */
  readonly rDotMps: number;
  /** Rotating-frame along-track velocity (m/s) */
  readonly vDotMps: number;
  /** Rotating-frame cross-track velocity (m/s) */
  readonly cDotMps: number;
}

export interface RelativePointSample {
  readonly epochSec: number;
  readonly rBarMeters: number;
  readonly vBarMeters: number;
  readonly cBarMeters: number;
  readonly isPostBurn: boolean;
}

export interface RelativeTrajectorySeries {
  readonly targetId: string;
  readonly targetLabel: string;
  readonly bodyId: BodyId;
  readonly current: LvlhRelativeState;
  readonly pastPoints: readonly RelativePointSample[];
  readonly futurePoints: readonly RelativePointSample[];
  readonly burnMarkers: readonly {
    readonly id: string;
    readonly label: string;
    readonly epochSec: number;
    readonly rBarMeters: number;
    readonly vBarMeters: number;
  }[];
  readonly closestApproachPoint: {
    readonly epochSec: number;
    readonly rBarMeters: number;
    readonly vBarMeters: number;
    readonly cBarMeters: number;
    readonly distanceMeters: number;
  } | null;
  readonly meanMotionRadPerSec: number;
}

/**
 * Constructs the right-handed Target LVLH / RIC orbital reference frame:
 * R-Bar (rHat = radial out), I-Bar / V-Bar (iHat = along-track), C-Bar (cHat = cross-track).
 */
export function computeLvlhBasis(target: StateVector): LvlhBasis {
  const rMag = norm(target.r);
  const rHat = normalize(target.r);
  const hVec = cross(target.r, target.v);
  const hMag = norm(hVec);
  const cHat: Vec3 = hMag > 1e-9 ? scale(hVec, 1 / hMag) : [0, 0, 1];
  const iHat = normalize(cross(cHat, rHat));
  const omegaVec: Vec3 = rMag > 1 ? scale(hVec, 1 / (rMag * rMag)) : [0, 0, 0];
  return { rHat, iHat, cHat, omegaVec };
}

/**
 * Computes the exact nonlinear relative position and rotating-frame velocity
 * of `chaser` expressed in `target`'s LVLH / RIC frame (meters, m/s).
 * Includes the exact transport term: v_rel_LVLH = (v_c - v_t) - omega_t x (r_c - r_t).
 */
export function computeLvlhRelativeState(
  chaser: StateVector,
  target: StateVector
): LvlhRelativeState {
  const basis = computeLvlhBasis(target);
  const dr = sub(chaser.r, target.r);
  const dvInertial = sub(chaser.v, target.v);
  const dvRot = sub(dvInertial, cross(basis.omegaVec, dr));

  return {
    epochSec: chaser.epochSec,
    rBarMeters: dot(dr, basis.rHat),
    vBarMeters: dot(dr, basis.iHat),
    cBarMeters: dot(dr, basis.cHat),
    rDotMps: dot(dvRot, basis.rHat),
    vDotMps: dot(dvRot, basis.iHat),
    cDotMps: dot(dvRot, basis.cHat),
  };
}

/**
 * Samples the exact nonlinear relative trajectory (past + future multi-orbit)
 * in the active Target's rotating LVLH (V-Bar / R-Bar / C-Bar) frame.
 * Works identically for Earth LEO (`keplerian`) and Moon SOI (`patched_conics`).
 */
export function sampleRelativeTrajectory(params: {
  readonly chaserInitial: StateVector;
  readonly chaserLedger: readonly ManeuverNode[];
  readonly targetId: string;
  readonly targetLabel: string;
  readonly targetInitial: StateVector;
  readonly simTimeSec: number;
  readonly lookaheadOrbits: number;
  readonly bodySystemId: BodySystemId;
  readonly physicsModelId: PhysicsModelId;
  readonly patchedChain?: PatchedConicsEvaluation;
  readonly closestApproachEpochSec?: number | null;
}): RelativeTrajectorySeries | null {
  const {
    chaserInitial,
    chaserLedger,
    targetId,
    targetLabel,
    targetInitial,
    simTimeSec,
    lookaheadOrbits,
    bodySystemId,
    physicsModelId,
    patchedChain,
    closestApproachEpochSec,
  } = params;

  const targetBody = getBody(targetInitial.bodyId);
  const ledgerSeeds =
    physicsModelId !== 'patched_conics' && chaserLedger.length > 0
      ? resolveLedgerSeeds(chaserInitial, chaserLedger, targetBody)
      : null;

  const evalChaser = (t: number): { state: StateVector; isPostBurn: boolean } => {
    if (physicsModelId === 'patched_conics') {
      const prop = propagatePatchedConicsState(
        chaserInitial,
        chaserLedger,
        t,
        bodySystemId,
        patchedChain
      );
      const hasFutureBurnBeforeT = chaserLedger.some(
        (n) => n.burnEpochSec > simTimeSec && n.burnEpochSec <= t
      );
      return { state: prop.state, isPostBurn: hasFutureBurnBeforeT };
    }
    const state = ledgerSeeds
      ? propagateWithResolvedSeeds(ledgerSeeds, t, targetBody.mu).state
      : propagateUniversal(chaserInitial, t - chaserInitial.epochSec, targetBody.mu);
    const hasFutureBurnBeforeT = chaserLedger.some(
      (n) => n.burnEpochSec > simTimeSec && n.burnEpochSec <= t
    );
    return { state, isPostBurn: hasFutureBurnBeforeT };
  };

  const evalTarget = (t: number): StateVector =>
    propagateUniversal(targetInitial, t - targetInitial.epochSec, targetBody.mu);

  const chaserNow = evalChaser(simTimeSec).state;
  if (chaserNow.bodyId !== targetInitial.bodyId) return null;
  const targetNow = evalTarget(simTimeSec);

  const current = computeLvlhRelativeState(chaserNow, targetNow);
  const tgtCoe = stateVectorToElements(targetNow, targetBody.mu);
  const periodSec = tgtCoe.periodSec ?? 5_600;
  const meanMotionRadPerSec =
    tgtCoe.semiMajorAxis > 0
      ? Math.sqrt(targetBody.mu / (tgtCoe.semiMajorAxis ** 3))
      : (2 * Math.PI) / periodSec;

  // Sample past trail (0.25 orbit)
  const pastDuration = periodSec * 0.25;
  const pastSteps = 45;
  const pastPoints: RelativePointSample[] = [];
  for (let i = pastSteps; i >= 0; i--) {
    const t = simTimeSec - (i / pastSteps) * pastDuration;
    const c = evalChaser(t);
    if (c.state.bodyId !== targetInitial.bodyId) continue;
    const rel = computeLvlhRelativeState(c.state, evalTarget(t));
    pastPoints.push({
      epochSec: t,
      rBarMeters: rel.rBarMeters,
      vBarMeters: rel.vBarMeters,
      cBarMeters: rel.cBarMeters,
      isPostBurn: false,
    });
  }

  // Sample future trajectory over lookaheadOrbits (1..5)
  const clampedLookahead = Math.max(1, Math.min(5, lookaheadOrbits));
  const futureDuration = periodSec * clampedLookahead;
  const futureSteps = Math.max(160, Math.round(clampedLookahead * 120));
  const futurePoints: RelativePointSample[] = [];
  for (let i = 0; i <= futureSteps; i++) {
    const t = simTimeSec + (i / futureSteps) * futureDuration;
    const c = evalChaser(t);
    if (c.state.bodyId !== targetInitial.bodyId) break;
    const rel = computeLvlhRelativeState(c.state, evalTarget(t));
    futurePoints.push({
      epochSec: t,
      rBarMeters: rel.rBarMeters,
      vBarMeters: rel.vBarMeters,
      cBarMeters: rel.cBarMeters,
      isPostBurn: c.isPostBurn,
    });
  }

  // Project planned burn nodes inside [simTimeSec, simTimeSec + futureDuration]
  const burnMarkers = chaserLedger
    .filter((n) => n.burnEpochSec >= simTimeSec && n.burnEpochSec <= simTimeSec + futureDuration)
    .map((n, idx) => {
      const c = evalChaser(n.burnEpochSec).state;
      const rel = computeLvlhRelativeState(c, evalTarget(n.burnEpochSec));
      return {
        id: n.id,
        label: n.label ?? `Burn #${idx + 1}`,
        epochSec: n.burnEpochSec,
        rBarMeters: rel.rBarMeters,
        vBarMeters: rel.vBarMeters,
      };
    });

  let closestApproachPoint: RelativeTrajectorySeries['closestApproachPoint'] = null;
  if (closestApproachEpochSec !== undefined && closestApproachEpochSec !== null) {
    const c = evalChaser(closestApproachEpochSec).state;
    if (c.bodyId === targetInitial.bodyId) {
      const rel = computeLvlhRelativeState(c, evalTarget(closestApproachEpochSec));
      closestApproachPoint = {
        epochSec: closestApproachEpochSec,
        rBarMeters: rel.rBarMeters,
        vBarMeters: rel.vBarMeters,
        cBarMeters: rel.cBarMeters,
        distanceMeters: Math.hypot(rel.rBarMeters, rel.vBarMeters, rel.cBarMeters),
      };
    }
  }

  return {
    targetId,
    targetLabel,
    bodyId: targetInitial.bodyId,
    current,
    pastPoints,
    futurePoints,
    burnMarkers,
    closestApproachPoint,
    meanMotionRadPerSec,
  };
}

/**
 * Constructs a zero-burn natural 2:1 Safety Ellipse ("Football" Fly-Around) in LEO (420 km):
 * Chaser shares the exact same semi-major axis as the Target (zero secular drift!), with
 * eccentricity e = r_amp / a so it traces a bounded 10 km (V-Bar) x 5 km (R-Bar) ellipse!
 */
export function buildFootballFlyAroundMission(): {
  readonly chaserInitial: StateVector;
  readonly targetInitial: StateVector;
} {
  const earth = CELESTIAL_BODIES.earth;
  const aRef = earth.radius + 420_000;
  const incRad = 51.64 * DEG_TO_RAD;
  const raanRad = 30 * DEG_TO_RAD;
  const rAmpMeters = 5_000; // 5 km R-Bar semi-axis -> 10 km V-Bar semi-axis (exact 2:1!)
  const eChaser = rAmpMeters / aRef;

  const targetInitial = elementsToStateVector(
    {
      semiMajorAxis: aRef,
      eccentricity: 0,
      inclination: incRad,
      raan: raanRad,
      argPeriapsis: 0,
      trueAnomaly: 0,
    },
    earth.mu,
    0,
    'earth'
  );

  // At nu = 0 (perigee), Chaser is -5 km below Target on R-Bar, moving faster (+V-Bar) to trace the 2:1 football!
  const chaserInitial = elementsToStateVector(
    {
      semiMajorAxis: aRef,
      eccentricity: eChaser,
      inclination: incRad,
      raan: raanRad,
      argPeriapsis: 0,
      trueAnomaly: 0,
    },
    earth.mu,
    0,
    'earth'
  );

  return { chaserInitial, targetInitial };
}

/**
 * Constructs a classic Gemini / Space Shuttle Co-Elliptic Approach in LEO:
 * Chaser orbits 15 km below a 420 km circular station, trailing 35 km behind on V-Bar,
 * gliding forward at a steady constant closing rate along the R-Bar = -15 km rail!
 */
export function buildCoEllipticApproachMission(): {
  readonly chaserInitial: StateVector;
  readonly targetInitial: StateVector;
} {
  const earth = CELESTIAL_BODIES.earth;
  const aTarget = earth.radius + 420_000;
  const aChaser = earth.radius + 405_000; // 15 km lower co-elliptic rail
  const incRad = 51.64 * DEG_TO_RAD;
  const raanRad = 35 * DEG_TO_RAD;
  // Trailing 35 km behind target -> phase angle deltaTheta = +35,000 / aTarget rad
  const phaseRad = 35_000 / aTarget;

  const chaserInitial = elementsToStateVector(
    {
      semiMajorAxis: aChaser,
      eccentricity: 0,
      inclination: incRad,
      raan: raanRad,
      argPeriapsis: 0,
      trueAnomaly: 0,
    },
    earth.mu,
    0,
    'earth'
  );

  const targetInitial = elementsToStateVector(
    {
      semiMajorAxis: aTarget,
      eccentricity: 0,
      inclination: incRad,
      raan: raanRad,
      argPeriapsis: 0,
      trueAnomaly: phaseRad,
    },
    earth.mu,
    0,
    'earth'
  );

  return { chaserInitial, targetInitial };
}
