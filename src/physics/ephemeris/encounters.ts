import type { BodyId, BodySystemId, StateVector, Vec3 } from '../types';
import { getBody } from '../constants/bodies';
import { propagateUniversal } from '../kepler/universal';
import { eclipticToEquatorial, equatorialToEcliptic } from '../frames/transforms';
import {
  getBodyParentInSystem,
  getBodyStateRelativeToParent,
  isEclipticSystem,
} from './analytical';
import { add, cross, normalize, scale, sub } from '../math/vec3';

export interface TargetedFlybyParams {
  readonly systemId: BodySystemId;
  readonly targetBodyId: BodyId;
  readonly periapsisEpochSec: number;
  readonly periapsisAltitudeMeters: number;
  readonly vInfinityMps: number;
  /** Leading (+1 = pass ahead / slow down) or trailing (-1 = pass behind / gravity assist boost) */
  readonly trailingSide: 1 | -1;
  /** Optional out-of-plane tilt of the flyby plane (rad) */
  readonly planeTiltRad?: number;
  /** Departure lead time before SOI entry (seconds) */
  readonly leadTimeSec: number;
}

/**
 * Deterministically constructs an exact parent-frame initial StateVector at `t0` that is
 * guaranteed to intercept `targetBodyId`'s SOI, pass periapsis at `periapsisAltitudeMeters`
 * with hyperbolic excess speed `vInfinityMps`, and exit back into the parent's SOI.
 *
 * Works via exact time-reversible backward Kepler propagation from target periapsis.
 */
export function buildTargetedFlybyInitialState(params: TargetedFlybyParams): StateVector {
  const {
    systemId,
    targetBodyId,
    periapsisEpochSec,
    periapsisAltitudeMeters,
    vInfinityMps,
    trailingSide,
    planeTiltRad = 0,
    leadTimeSec,
  } = params;

  const target = getBody(targetBodyId);
  const parentId = getBodyParentInSystem(systemId, targetBodyId);
  if (!parentId) {
    throw new Error(`Target body ${targetBodyId} has no parent in system ${systemId}`);
  }
  const parent = getBody(parentId);

  // Target body's motion in parent frame at periapsis epoch
  const targetAtPe = getBodyStateRelativeToParent(targetBodyId, periapsisEpochSec, systemId);
  const tHat = normalize(targetAtPe.v); // along target's orbital velocity
  const rHatBody = normalize(targetAtPe.r); // radially outward from parent
  const hHatBody = normalize(cross(targetAtPe.r, targetAtPe.v)); // orbit normal

  // Build flyby periapsis position & velocity in parent orientation:
  // Passing on the trailing side (-tHat) bends the spacecraft velocity toward +tHat (classic gravity-assist boost!).
  const rp = target.radius + periapsisAltitudeMeters;
  const vPe = Math.sqrt(vInfinityMps * vInfinityMps + (2 * target.mu) / rp);

  const cosTilt = Math.cos(planeTiltRad);
  const sinTilt = Math.sin(planeTiltRad);

  // Periapsis offset direction: trailing (-tHat) or leading (+tHat), slightly angled radially
  const peDirRaw = add(
    scale(tHat, trailingSide === -1 ? -0.92 : 0.92),
    add(scale(rHatBody, 0.39 * cosTilt), scale(hHatBody, 0.39 * sinTilt))
  );
  const peDir = normalize(peDirRaw);

  // Velocity at periapsis perpendicular to peDir, generally moving outward (+rHatBody) across the target's orbit
  const flybyNormal = normalize(
    add(scale(hHatBody, cosTilt), scale(rHatBody, -sinTilt))
  );
  // For trailing gravity assist (-tHat periapsis), counterclockwise around +hHat gives vPe aligned with +rHatBody -> bends into +tHat!
  const vPeDir = normalize(cross(flybyNormal, peDir));

  const rPeParentOrient = scale(peDir, rp);
  const vPeParentOrient = scale(vPeDir, vPe);

  // Convert into target body's local BCI frame (applying Ecliptic -> Equatorial in Solar System mode)
  const rPeLocal: Vec3 = isEclipticSystem(systemId)
    ? eclipticToEquatorial(rPeParentOrient, target.obliquityRad)
    : rPeParentOrient;
  const vPeLocal: Vec3 = isEclipticSystem(systemId)
    ? eclipticToEquatorial(vPeParentOrient, target.obliquityRad)
    : vPeParentOrient;

  const peState: StateVector = {
    epochSec: periapsisEpochSec,
    bodyId: targetBodyId,
    r: rPeLocal,
    v: vPeLocal,
  };

  // Analytically find backward time to cross r = r_SOI (hyperbolic true anomaly at r_SOI)
  const aAbs = target.mu / (vInfinityMps * vInfinityMps);
  const e = 1 + rp / aAbs;
  const coshH = (1 + target.soiRadius / aAbs) / e;
  const H = Math.acosh(Math.max(1.0001, coshH));
  const nHyp = Math.sqrt(target.mu / (aAbs * aAbs * aAbs));
  const dtToSoi = (e * Math.sinh(H) - H) / nHyp;

  // Step slightly past r_SOI backward so spacecraft clearly starts outside SOI before entering
  const enterEpoch = periapsisEpochSec - dtToSoi * 1.002;
  const stateAtEnterLocal = propagateUniversal(peState, enterEpoch - periapsisEpochSec, target.mu);

  // Transform back to parent frame at enterEpoch
  const targetAtEnter = getBodyStateRelativeToParent(targetBodyId, enterEpoch, systemId);
  const rRelParent = isEclipticSystem(systemId)
    ? equatorialToEcliptic(stateAtEnterLocal.r, target.obliquityRad)
    : stateAtEnterLocal.r;
  const vRelParent = isEclipticSystem(systemId)
    ? equatorialToEcliptic(stateAtEnterLocal.v, target.obliquityRad)
    : stateAtEnterLocal.v;

  const parentAtEnter: StateVector = {
    epochSec: enterEpoch,
    bodyId: parentId,
    r: add(targetAtEnter.r, rRelParent),
    v: add(targetAtEnter.v, vRelParent),
  };

  // Propagate backward in parent frame by leadTimeSec to get crisp departure seed
  const departState = propagateUniversal(parentAtEnter, -leadTimeSec, parent.mu);
  return {
    ...departState,
    // Keep exact epochSec so ephemeris alignment matches the targeted encounter
    epochSec: departState.epochSec,
  };
}

/**
 * Helper to verify that two states in different frames match in parent inertial space.
 */
export function parentInertialDifference(
  parentState: StateVector,
  childState: StateVector,
  systemId: BodySystemId
): { readonly posResidualMeters: number; readonly velResidualMps: number } {
  const child = getBody(childState.bodyId);
  const childBodyState = getBodyStateRelativeToParent(
    childState.bodyId,
    childState.epochSec,
    systemId
  );
  const rRel = isEclipticSystem(systemId)
    ? equatorialToEcliptic(childState.r, child.obliquityRad)
    : childState.r;
  const vRel = isEclipticSystem(systemId)
    ? equatorialToEcliptic(childState.v, child.obliquityRad)
    : childState.v;

  const rReconstructed = add(childBodyState.r, rRel);
  const vReconstructed = add(childBodyState.v, vRel);

  const dr = sub(parentState.r, rReconstructed);
  const dv = sub(parentState.v, vReconstructed);
  return {
    posResidualMeters: Math.hypot(dr[0], dr[1], dr[2]),
    velResidualMps: Math.hypot(dv[0], dv[1], dv[2]),
  };
}
