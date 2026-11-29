import type {
  BodyId,
  BodySystemId,
  ClosestApproachResult,
  ManeuverNode,
  PhysicsModelId,
  StateVector,
  Vec3,
} from '../types';
import { CELESTIAL_BODIES, DEG_TO_RAD, getBody, RAD_TO_DEG } from '../constants/bodies';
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
import { bciToVnb } from '../frames/vnb';
import { cross, distance, dot, norm, normalize, sub } from '../math/vec3';

const INV_PHI = (Math.sqrt(5) - 1) / 2;

export interface RendezvousAnalysis {
  readonly targetId: string;
  readonly targetLabel: string;
  readonly bodyId: BodyId;
  readonly currentRangeMeters: number;
  /** Positive when distance is decreasing (closing), negative when separating */
  readonly closingRateMps: number;
  readonly currentRelativeSpeedMps: number;
  /** Signed orbital phase angle in (-180, +180] deg: positive = Target is AHEAD of Chaser */
  readonly phaseAngleDeg: number;
  readonly closestApproach: ClosestApproachResult;
  readonly chaserVelAtCa: Vec3;
  readonly targetVelAtCa: Vec3;
  /** Exact impulsive VNB burn [prograde, normal, radialOut] (m/s) to match Target velocity at CA */
  readonly brakingDvVnb: Vec3;
  readonly brakingDvMagMps: number;
  readonly lookaheadOrbits: number;
}

/**
 * Signed orbital phase angle (deg) from Chaser to Target measured around Chaser's angular momentum h_hat.
 * Positive (+0..+180 deg) means Target is AHEAD of Chaser along the orbit; negative means BEHIND.
 */
export function computePhaseAngleDeg(chaser: StateVector, target: StateVector): number {
  const rC = normalize(chaser.r);
  const rT = normalize(target.r);
  const hVec = cross(chaser.r, chaser.v);
  const hMag = norm(hVec);
  if (hMag < 1e-9) return 0;
  const hHat = [hVec[0] / hMag, hVec[1] / hMag, hVec[2] / hMag] as const;

  // Project rT into Chaser's orbital plane for clean phase angle even with small inclination offsets
  const projDot = dot(rT, hHat);
  const rTProjRaw: Vec3 = [
    rT[0] - projDot * hHat[0],
    rT[1] - projDot * hHat[1],
    rT[2] - projDot * hHat[2],
  ];
  const rTProjMag = norm(rTProjRaw);
  const rTPlane = rTProjMag > 1e-9 ? normalize(rTProjRaw) : rT;

  const sinVal = dot(cross(rC, rTPlane), hHat);
  const cosVal = Math.max(-1, Math.min(1, dot(rC, rTPlane)));
  return Math.atan2(sinVal, cosVal) * RAD_TO_DEG;
}

/**
 * Computes full multi-orbit Rendezvous & Closest Approach analysis between a maneuvered Chaser
 * and a moving Target spacecraft. Works in both Earth LEO (`keplerian`) and multi-body
 * same-SOI Lunar/Planetary orbits (`patched_conics`)!
 */
export function computeRendezvousAnalysis(params: {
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
}): RendezvousAnalysis | null {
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
  } = params;

  const targetBody = getBody(targetInitial.bodyId);
  const ledgerSeeds =
    physicsModelId !== 'patched_conics' && chaserLedger.length > 0
      ? resolveLedgerSeeds(chaserInitial, chaserLedger, targetBody)
      : null;

  const evalChaser = (t: number): StateVector => {
    if (physicsModelId === 'patched_conics') {
      return propagatePatchedConicsState(
        chaserInitial,
        chaserLedger,
        t,
        bodySystemId,
        patchedChain
      ).state;
    }
    if (ledgerSeeds) {
      return propagateWithResolvedSeeds(ledgerSeeds, t, targetBody.mu).state;
    }
    return propagateUniversal(chaserInitial, t - chaserInitial.epochSec, targetBody.mu);
  };

  const evalTarget = (t: number): StateVector =>
    propagateUniversal(targetInitial, t - targetInitial.epochSec, targetBody.mu);

  const chaserNow = evalChaser(simTimeSec);
  if (chaserNow.bodyId !== targetInitial.bodyId) {
    return null;
  }
  const targetNow = evalTarget(simTimeSec);

  const drNow = sub(targetNow.r, chaserNow.r);
  const dvNow = sub(targetNow.v, chaserNow.v);
  const currentRangeMeters = norm(drNow);
  const currentRelativeSpeedMps = norm(dvNow);
  // Closing rate > 0 means range is decreasing: -d/dt |r_t - r_c| = -(dr . dv) / |dr|
  const closingRateMps =
    currentRangeMeters > 1e-6 ? -dot(drNow, dvNow) / currentRangeMeters : 0;
  const phaseAngleDeg = computePhaseAngleDeg(chaserNow, targetNow);

  const chaserCoe = stateVectorToElements(chaserNow, targetBody.mu);
  const targetCoe = stateVectorToElements(targetNow, targetBody.mu);
  const basePeriod = Math.max(
    chaserCoe.periodSec ?? 5_600,
    targetCoe.periodSec ?? 5_600
  );
  const clampedLookahead = Math.max(1, Math.min(5, lookaheadOrbits));
  const horizonSec = basePeriod * clampedLookahead;
  const steps = Math.max(180, Math.round(clampedLookahead * 140));

  const evalSep = (t: number) => {
    const c = evalChaser(t);
    const tgt = evalTarget(t);
    if (c.bodyId !== tgt.bodyId) {
      return { t, d: Number.POSITIVE_INFINITY, c, tgt };
    }
    return { t, d: distance(c.r, tgt.r), c, tgt };
  };

  let bestIdx = 0;
  let best = evalSep(simTimeSec);
  const dt = horizonSec / steps;

  for (let i = 1; i <= steps; i++) {
    const cand = evalSep(simTimeSec + i * dt);
    if (cand.d < best.d) {
      best = cand;
      bestIdx = i;
    }
  }

  // Golden-section refinement around coarse minimum to < 0.05 s accuracy
  let a = simTimeSec + Math.max(0, bestIdx - 1) * dt;
  let b = simTimeSec + Math.min(steps, bestIdx + 1) * dt;
  let cPt = b - INV_PHI * (b - a);
  let dPt = a + INV_PHI * (b - a);
  let fc = evalSep(cPt);
  let fd = evalSep(dPt);

  for (let iter = 0; iter < 40 && b - a > 0.02; iter++) {
    if (fc.d < fd.d) {
      b = dPt;
      dPt = cPt;
      fd = fc;
      cPt = b - INV_PHI * (b - a);
      fc = evalSep(cPt);
    } else {
      a = cPt;
      cPt = dPt;
      fc = fd;
      dPt = a + INV_PHI * (b - a);
      fd = evalSep(dPt);
    }
  }

  const refined = fc.d < fd.d ? fc : fd;
  const winner = refined.d < best.d ? refined : best;
  const dvMatchBci = sub(winner.tgt.v, winner.c.v);
  const brakingDvVnb = bciToVnb(dvMatchBci, winner.c);
  const brakingDvMagMps = norm(dvMatchBci);

  return {
    targetId,
    targetLabel,
    bodyId: targetInitial.bodyId,
    currentRangeMeters,
    closingRateMps,
    currentRelativeSpeedMps,
    phaseAngleDeg,
    closestApproach: {
      epochSec: winner.t,
      distanceMeters: winner.d,
      chaserPos: winner.c.r,
      targetPos: winner.tgt.r,
      relativeSpeedMps: brakingDvMagMps,
    },
    chaserVelAtCa: winner.c.v,
    targetVelAtCa: winner.tgt.v,
    brakingDvVnb,
    brakingDvMagMps,
    lookaheadOrbits: clampedLookahead,
  };
}

export interface Artemis3MissionData {
  readonly orionInitial: StateVector;
  readonly blueMoonInitial: StateVector;
  readonly starshipInitial: StateVector;
  readonly phase1Burn1EpochSec: number;
  readonly phase1Burn1DvVnb: Vec3;
  readonly phase1Burn2EpochSec: number;
  readonly phase1Burn2DvVnb: Vec3;
}

/**
 * Constructs NASA's restructured Artemis III Dual-Lander LEO Rendezvous campaign (33 deg inclination):
 * - NASA Orion starts in 555 km circular checkout orbit
 * - Blue Origin Blue Moon Mk2 orbits at 440 km (Phase 1 Hohmann transfer burns pre-computed!)
 * - SpaceX Starship V3 HLS orbits at 381 km (ready for Phase 2 transfer & docking!)
 */
export function buildArtemis3DualLanderMission(): Artemis3MissionData {
  const earth = CELESTIAL_BODIES.earth;
  const incRad = 33.0 * DEG_TO_RAD;
  const raanRad = 25.0 * DEG_TO_RAD;

  const rOrion = earth.radius + 555_000;
  const rBlueMoon = earth.radius + 440_000;
  const rStarship = earth.radius + 381_000;

  const wOrion = Math.sqrt(earth.mu / (rOrion ** 3));
  const wBlueMoon = Math.sqrt(earth.mu / (rBlueMoon ** 3));

  // Phase 1 Hohmann transfer down from 555 km -> 440 km starting at T+5 min (300 s)
  const burn1Epoch = 300;
  const aTrans = 0.5 * (rOrion + rBlueMoon);
  const tTrans = Math.PI * Math.sqrt((aTrans ** 3) / earth.mu);
  const burn2Epoch = burn1Epoch + tTrans;

  const vOrionCirc = Math.sqrt(earth.mu / rOrion);
  const vTransAp = Math.sqrt(earth.mu * (2 / rOrion - 1 / aTrans));
  const vTransPe = Math.sqrt(earth.mu * (2 / rBlueMoon - 1 / aTrans));
  const vBlueMoonCirc = Math.sqrt(earth.mu / rBlueMoon);

  const dv1Prograde = vTransAp - vOrionCirc; // ~ -32.4 m/s Retrograde
  const dv2Prograde = vBlueMoonCirc - vTransPe; // ~ -32.6 m/s Retrograde

  // Orion starts at nu = 0 at t = 0; at burn1Epoch Orion is at nu_b1 = wOrion * burn1Epoch,
  // and arrives at 440 km perilune at angle nu_arr = nu_b1 + pi at burn2Epoch.
  // Place Blue Moon so its angle at burn2Epoch equals nu_arr EXACTLY!
  const nuArrival = wOrion * burn1Epoch + Math.PI;
  const blueMoonNu0 =
    (((nuArrival - wBlueMoon * burn2Epoch) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);

  // Place SpaceX Starship V3 HLS at 381 km (~65 deg ahead of Blue Moon at t = 0 for clean visual & Phase 2 separation!)
  const starshipNu0 = (blueMoonNu0 + 65 * DEG_TO_RAD) % (2 * Math.PI);

  const orionInitial = elementsToStateVector(
    {
      semiMajorAxis: rOrion,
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

  const blueMoonInitial = elementsToStateVector(
    {
      semiMajorAxis: rBlueMoon,
      eccentricity: 0,
      inclination: incRad,
      raan: raanRad,
      argPeriapsis: 0,
      trueAnomaly: blueMoonNu0,
    },
    earth.mu,
    0,
    'earth'
  );

  const starshipInitial = elementsToStateVector(
    {
      semiMajorAxis: rStarship,
      eccentricity: 0,
      inclination: incRad,
      raan: raanRad,
      argPeriapsis: 0,
      trueAnomaly: starshipNu0,
    },
    earth.mu,
    0,
    'earth'
  );

  return {
    orionInitial,
    blueMoonInitial,
    starshipInitial,
    phase1Burn1EpochSec: burn1Epoch,
    phase1Burn1DvVnb: [dv1Prograde, 0, 0],
    phase1Burn2EpochSec: burn2Epoch,
    phase1Burn2DvVnb: [dv2Prograde, 0, 0],
  };
}

export interface IssRendezvousMissionData {
  readonly dragonInitial: StateVector;
  readonly issInitial: StateVector;
}

/**
 * Crew Dragon (395 km phasing orbit) trailing the ISS (420 km, 51.6 deg) by +18 deg.
 */
export function buildIssRendezvousMission(): IssRendezvousMissionData {
  const earth = CELESTIAL_BODIES.earth;
  const incRad = 51.64 * DEG_TO_RAD;
  const raanRad = 40.0 * DEG_TO_RAD;

  const dragonInitial = elementsToStateVector(
    {
      semiMajorAxis: earth.radius + 395_000,
      eccentricity: 0.0005,
      inclination: incRad,
      raan: raanRad,
      argPeriapsis: 0,
      trueAnomaly: 0,
    },
    earth.mu,
    0,
    'earth'
  );

  const issInitial = elementsToStateVector(
    {
      semiMajorAxis: earth.radius + 420_000,
      eccentricity: 0.0005,
      inclination: incRad,
      raan: raanRad,
      argPeriapsis: 0,
      trueAnomaly: 18 * DEG_TO_RAD,
    },
    earth.mu,
    0,
    'earth'
  );

  return { dragonInitial, issInitial };
}

export interface Apollo11LorMissionData {
  readonly eagleInitial: StateVector;
  readonly columbiaInitial: StateVector;
  readonly interceptEpochSec: number;
  readonly circularizeDvMps: number;
}

/**
 * Apollo 11 Lunar Orbit Rendezvous inside Moon SOI:
 * Lunar Module Eagle ascends on a 15 x 111 km transfer ellipse to meet Command Module Columbia
 * right at 111 km apolune (~57 min later), ready for a +23.4 m/s Prograde docking brake!
 */
export function buildApollo11LorMission(): Apollo11LorMissionData {
  const moon = CELESTIAL_BODIES.moon;
  const rpLm = moon.radius + 15_000;
  const raLm = moon.radius + 111_000;
  const aLm = 0.5 * (rpLm + raLm);
  const eLm = (raLm - rpLm) / (raLm + rpLm);

  const tIntercept = Math.PI * Math.sqrt((aLm ** 3) / moon.mu);
  const wCsm = Math.sqrt(moon.mu / (raLm ** 3));
  // Columbia must be at nu = pi at t = tIntercept -> starts slightly ahead of Eagle at t = 0
  const columbiaNu0 =
    (((Math.PI - wCsm * tIntercept) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);

  const vLmAp = Math.sqrt(moon.mu * (2 / raLm - 1 / aLm));
  const vCsmCirc = Math.sqrt(moon.mu / raLm);

  const eagleInitial = elementsToStateVector(
    {
      semiMajorAxis: aLm,
      eccentricity: eLm,
      inclination: 0,
      raan: 0,
      argPeriapsis: 0,
      trueAnomaly: 0,
    },
    moon.mu,
    0,
    'moon'
  );

  const columbiaInitial = elementsToStateVector(
    {
      semiMajorAxis: raLm,
      eccentricity: 0,
      inclination: 0,
      raan: 0,
      argPeriapsis: 0,
      trueAnomaly: columbiaNu0,
    },
    moon.mu,
    0,
    'moon'
  );

  return {
    eagleInitial,
    columbiaInitial,
    interceptEpochSec: tIntercept,
    circularizeDvMps: vCsmCirc - vLmAp,
  };
}
