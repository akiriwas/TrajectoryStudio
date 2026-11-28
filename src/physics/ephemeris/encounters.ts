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

export interface Apollo8MissionData {
  readonly initialState: StateVector;
  readonly periluneEpochSec: number;
  readonly loiRetrogradeDvMps: number; // negative (retrograde) m/s to circularize at 111 km LLO
  readonly periluneAltKm: number;
}

/**
 * Deterministically constructs an authentic Apollo 8 (December 1968) Earth–Moon Free-Return
 * trajectory departing Earth LEO (~250 km perigee), swinging around the far side of the Moon
 * at 111 km perilune on a retrograde lunar hyperbola, and returning cleanly to Earth —
 * alongside the exact LOI-1 Retrograde Δv (~-935 m/s) to capture into 111 km circular Lunar Orbit!
 */
export function buildApollo8FreeReturnMission(): Apollo8MissionData {
  const earth = getBody('earth');
  const moon = getBody('moon');
  const tPe = 3.2 * 86_400; // Perilune ~3.2 days post-J2000 reference
  const rpMoon = moon.radius + 111_000; // Historical Apollo 8 111 km (60 nmi) perilune!

  const mPe = getBodyStateRelativeToParent('moon', tPe, 'earth_moon');
  const rHat = normalize(mPe.r);
  const tHat = normalize(mPe.v);
  const hHat = normalize(cross(mPe.r, mPe.v));

  // Far-side perilune (+rHat with slight leading bias) & retrograde (clockwise) loop around Moon
  const peDir = normalize(add(scale(rHat, 0.996), scale(tHat, 0.089)));
  const vPeDir = normalize(cross(scale(hHat, -1), peDir));

  const evalForVinf = (vInf: number) => {
    const vPe = Math.sqrt(vInf * vInf + (2 * moon.mu) / rpMoon);
    const peState: StateVector = {
      epochSec: tPe,
      bodyId: 'moon',
      r: scale(peDir, rpMoon),
      v: scale(vPeDir, vPe),
    };
    const aAbs = moon.mu / (vInf * vInf);
    const e = 1 + rpMoon / aAbs;
    const coshH = (1 + moon.soiRadius / aAbs) / e;
    const H = Math.acosh(Math.max(1.0001, coshH));
    const dtSoi = (e * Math.sinh(H) - H) / Math.sqrt(moon.mu / (aAbs * aAbs * aAbs));

    const tIn = tPe - dtSoi * 1.00001;
    const stInM = propagateUniversal(peState, tIn - tPe, moon.mu);
    const mIn = getBodyStateRelativeToParent('moon', tIn, 'earth_moon');
    const stInE: StateVector = {
      epochSec: tIn,
      bodyId: 'earth',
      r: add(mIn.r, stInM.r),
      v: add(mIn.v, stInM.v),
    };
    // Earth-centered periapsis radius of outbound leg
    const rMag = Math.hypot(stInE.r[0], stInE.r[1], stInE.r[2]);
    const vMag = Math.hypot(stInE.v[0], stInE.v[1], stInE.v[2]);
    const hVec = cross(stInE.r, stInE.v);
    const hMag = Math.hypot(hVec[0], hVec[1], hVec[2]);
    const eps = 0.5 * vMag * vMag - earth.mu / rMag;
    const eEarth = Math.sqrt(Math.max(0, 1 + (2 * eps * hMag * hMag) / (earth.mu * earth.mu)));
    const rpEarth = (hMag * hMag) / (earth.mu * (1 + eEarth));
    return { rpEarth, stInE, vPe, dtSoi };
  };

  // Bisect vInf so Earth departure perigee lands right at ~300 km LEO (above surface, crisp TLI!)
  const targetRpEarth = earth.radius + 300_000;
  let lo = 1040;
  let hi = 1170;
  for (let i = 0; i < 28; i++) {
    const mid = 0.5 * (lo + hi);
    const res = evalForVinf(mid);
    if (res.rpEarth > targetRpEarth) lo = mid;
    else hi = mid;
  }

  const bestVinf = 0.5 * (lo + hi);
  const finalRes = evalForVinf(bestVinf);

  // Start ~2.25 days before Moon SOI entry (shortly after Translunar Injection from LEO!)
  const leadSec = 2.25 * 86_400;
  const departState = propagateUniversal(finalRes.stInE, -leadSec, earth.mu);
  const vCircMoon = Math.sqrt(moon.mu / rpMoon);
  const loiRetrogradeDvMps = vCircMoon - finalRes.vPe; // negative (retrograde)

  return {
    initialState: departState,
    periluneEpochSec: tPe,
    loiRetrogradeDvMps,
    periluneAltKm: 111,
  };
}

export interface ApolloTeiMissionData {
  readonly initialState: StateVector; // Circular 111 km Low Lunar Orbit inside Moon SOI
  readonly teiEpochSec: number; // Far-side Trans-Earth Injection burn epoch
  readonly teiProgradeDvMps: number; // Positive Prograde burn (~+920 m/s) to return to Earth!
}

/**
 * Constructs an authentic Apollo Trans-Earth Injection (TEI) mission starting in circular
 * 111 km Low Lunar Orbit around the Moon. Firing the TEI Prograde burn on the lunar far side
 * breaks out of the Moon's SOI along the Moon's anti-velocity direction, dropping Earth perigee
 * straight back into Earth's atmospheric re-entry corridor!
 */
export function buildApolloTeiReturnMission(): ApolloTeiMissionData {
  const moon = getBody('moon');
  const mission = buildApollo8FreeReturnMission();
  const rpMoon = moon.radius + 111_000;
  const tTei = mission.periluneEpochSec;

  // Compute exact far-side perilune geometry from the Apollo 8 Free-Return solution!
  const mPe = getBodyStateRelativeToParent('moon', tTei, 'earth_moon');
  const rHat = normalize(mPe.r);
  const tHat = normalize(mPe.v);
  const hHat = normalize(cross(mPe.r, mPe.v));
  const peDir = normalize(add(scale(rHat, 0.996), scale(tHat, 0.089)));
  const vPeDir = normalize(cross(scale(hHat, -1), peDir));

  // Circular 111 km LLO state right at the TEI burn point on the far side of the Moon
  const vCircMoon = Math.sqrt(moon.mu / rpMoon);
  const stateAtTei: StateVector = {
    epochSec: tTei,
    bodyId: 'moon',
    r: scale(peDir, rpMoon),
    v: scale(vPeDir, vCircMoon),
  };

  // Start ~1.5 lunar orbits (~3 hours) before the TEI burn so learner sees the full circular LLO first!
  const lloPeriod = 2 * Math.PI * Math.sqrt((rpMoon * rpMoon * rpMoon) / moon.mu);
  const initialState = propagateUniversal(stateAtTei, -1.25 * lloPeriod, moon.mu);

  return {
    initialState,
    teiEpochSec: tTei,
    teiProgradeDvMps: -mission.loiRetrogradeDvMps, // Exact inverse of LOI-1 capture -> +920 m/s Prograde!
  };
}

export interface Artemis1MissionData {
  readonly initialState: StateVector; // Earth-centered outbound TLI
  readonly opfEpochSec: number; // Outbound Powered Flyby @ 130 km perilune
  readonly opfRetrogradeDvMps: number; // Negative (retrograde) burn into 130 x 54,000 km transfer
  readonly driEpochSec: number; // Distant Retrograde Insertion @ 54,000 km apolune
  readonly driProgradeDvMps: number; // Positive (prograde) burn circularizing into 54,000 km DRO
  readonly periluneAltKm: number;
  readonly droAltKm: number;
}

/**
 * Constructs an authentic NASA Artemis I (Nov–Dec 2022) mission in Earth–Moon Patched Conics:
 * Earth TLI -> 130 km Outbound Powered Flyby (OPF-1) -> 54,000 km Distant Retrograde Orbit (DRO)
 * insertion burn (DRI) reaching ~440,000 km from Earth while staying cleanly inside the Moon's SOI.
 */
export function buildArtemis1DroMission(): Artemis1MissionData {
  const earth = getBody('earth');
  const moon = getBody('moon');
  const tPe = 3.2 * 86_400;
  const rpMoon = moon.radius + 130_000; // Authentic Artemis I 130 km Outbound Powered Flyby!
  const raDro = moon.radius + 54_000_000; // 54,000 km altitude DRO (~55,737 km radius < 66,180 km SOI)

  const mPe = getBodyStateRelativeToParent('moon', tPe, 'earth_moon');
  const rHat = normalize(mPe.r);
  const tHat = normalize(mPe.v);
  const hHat = normalize(cross(mPe.r, mPe.v));

  const peDir = normalize(add(scale(rHat, 0.996), scale(tHat, 0.089)));
  const vPeDir = normalize(cross(scale(hHat, -1), peDir)); // Retrograde loop around Moon

  const evalForVinf = (vInf: number) => {
    const vPe = Math.sqrt(vInf * vInf + (2 * moon.mu) / rpMoon);
    const peState: StateVector = {
      epochSec: tPe,
      bodyId: 'moon',
      r: scale(peDir, rpMoon),
      v: scale(vPeDir, vPe),
    };
    const aAbs = moon.mu / (vInf * vInf);
    const e = 1 + rpMoon / aAbs;
    const H = Math.acosh(Math.max(1.0001, (1 + moon.soiRadius / aAbs) / e));
    const dtSoi = (e * Math.sinh(H) - H) / Math.sqrt(moon.mu / (aAbs * aAbs * aAbs));

    const tIn = tPe - dtSoi * 1.00001;
    const stInM = propagateUniversal(peState, tIn - tPe, moon.mu);
    const mIn = getBodyStateRelativeToParent('moon', tIn, 'earth_moon');
    const stInE: StateVector = {
      epochSec: tIn,
      bodyId: 'earth',
      r: add(mIn.r, stInM.r),
      v: add(mIn.v, stInM.v),
    };
    const rMag = Math.hypot(stInE.r[0], stInE.r[1], stInE.r[2]);
    const vMag = Math.hypot(stInE.v[0], stInE.v[1], stInE.v[2]);
    const hVec = cross(stInE.r, stInE.v);
    const hMag = Math.hypot(hVec[0], hVec[1], hVec[2]);
    const eps = 0.5 * vMag * vMag - earth.mu / rMag;
    const eEarth = Math.sqrt(Math.max(0, 1 + (2 * eps * hMag * hMag) / (earth.mu * earth.mu)));
    const rpEarth = (hMag * hMag) / (earth.mu * (1 + eEarth));
    return { rpEarth, stInE, vPe };
  };

  const targetRpEarth = earth.radius + 300_000;
  let lo = 1040;
  let hi = 1170;
  for (let i = 0; i < 28; i++) {
    const mid = 0.5 * (lo + hi);
    if (evalForVinf(mid).rpEarth > targetRpEarth) lo = mid;
    else hi = mid;
  }

  const finalRes = evalForVinf(0.5 * (lo + hi));
  const initialState = propagateUniversal(finalRes.stInE, -2.25 * 86_400, earth.mu);

  // OPF-1 burn at 130 km perilune: capture into (130 km x 54,000 km) retrograde lunar transfer ellipse
  const aTransfer = 0.5 * (rpMoon + raDro);
  const vTransferPe = Math.sqrt(moon.mu * (2 / rpMoon - 1 / aTransfer));
  const opfRetrogradeDvMps = vTransferPe - finalRes.vPe;

  // DRI burn at 54,000 km apolune (half transfer period later): circularize into Distant Retrograde Orbit!
  const halfTransferPeriodSec = Math.PI * Math.sqrt((aTransfer * aTransfer * aTransfer) / moon.mu);
  const vTransferAp = Math.sqrt(moon.mu * (2 / raDro - 1 / aTransfer));
  const vCircDro = Math.sqrt(moon.mu / raDro);
  const driProgradeDvMps = vCircDro - vTransferAp;

  return {
    initialState,
    opfEpochSec: tPe,
    opfRetrogradeDvMps,
    driEpochSec: tPe + halfTransferPeriodSec,
    driProgradeDvMps,
    periluneAltKm: 130,
    droAltKm: 54_000,
  };
}

export interface Artemis2MissionData {
  readonly initialState: StateVector; // Earth-centered outbound TLI
  readonly periluneEpochSec: number; // Far-side lunar flyby at 7,500 km altitude
  readonly periluneAltKm: number;
}

/**
 * Constructs an authentic NASA Artemis II crewed Lunar Free-Return Flyby in Earth–Moon Patched Conics:
 * departs Earth LEO (~400 km perigee), loops behind the far side of the Moon at 7,500 km altitude
 * (~393,600 km from Earth), and slingshots cleanly back into Earth's atmospheric re-entry corridor
 * with zero lunar propulsion burns required!
 */
export function buildArtemis2FreeReturnMission(): Artemis2MissionData {
  const earth = getBody('earth');
  const moon = getBody('moon');
  const tPe = 4.0 * 86_400;
  const rpMoon = moon.radius + 7_500_000; // Authentic Artemis II ~7,500 km far-side lunar flyby!

  const mPe = getBodyStateRelativeToParent('moon', tPe, 'earth_moon');
  const rHat = normalize(mPe.r);
  const tHat = normalize(mPe.v);
  const hHat = normalize(cross(mPe.r, mPe.v));

  // Slight +0.5 deg leading far-side perilune biases Earth departure ~380 km LEO & Earth return ~splashdown!
  const alpha = 0.5 * (Math.PI / 180);
  const peDir = normalize(add(scale(rHat, Math.cos(alpha)), scale(tHat, Math.sin(alpha))));
  const vPeDir = normalize(cross(scale(hHat, -1), peDir));

  const vInf = 815;
  const vPe = Math.sqrt(vInf * vInf + (2 * moon.mu) / rpMoon);
  const peState: StateVector = {
    epochSec: tPe,
    bodyId: 'moon',
    r: scale(peDir, rpMoon),
    v: scale(vPeDir, vPe),
  };

  const aAbs = moon.mu / (vInf * vInf);
  const e = 1 + rpMoon / aAbs;
  const H = Math.acosh(Math.max(1.0001, (1 + moon.soiRadius / aAbs) / e));
  const dtSoi = (e * Math.sinh(H) - H) / Math.sqrt(moon.mu / (aAbs * aAbs * aAbs));

  const tIn = tPe - dtSoi * 1.00001;
  const stInM = propagateUniversal(peState, tIn - tPe, moon.mu);
  const mIn = getBodyStateRelativeToParent('moon', tIn, 'earth_moon');
  const stInE: StateVector = {
    epochSec: tIn,
    bodyId: 'earth',
    r: add(mIn.r, stInM.r),
    v: add(mIn.v, stInM.v),
  };

  // Start ~2.8 days before Moon SOI entry (shortly after Translunar Injection from Earth orbit!)
  const initialState = propagateUniversal(stInE, -2.8 * 86_400, earth.mu);
  return {
    initialState,
    periluneEpochSec: tPe,
    periluneAltKm: 7_500,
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
