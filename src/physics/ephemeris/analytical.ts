import type { BodyId, BodySystemId, StateVector, Vec3 } from '../types';
import { CELESTIAL_BODIES, DEG_TO_RAD, getBody } from '../constants/bodies';
import { elementsToStateVector, stateAtTrueAnomaly, stateVectorToElements } from '../kepler/coe';
import { propagateUniversal } from '../kepler/universal';
import { add, wrapAngle2Pi } from '../math/vec3';
import { equatorialToEcliptic } from '../frames/transforms';

export const AU_METERS = 149_597_870_700;

interface AnalyticalOrbitElements {
  readonly bodyId: BodyId;
  readonly parentId: BodyId;
  readonly semiMajorAxis: number; // m
  readonly eccentricity: number;
  readonly inclinationRad: number;
  readonly raanRad: number;
  readonly argPeriapsisRad: number;
  readonly meanAnomalyJ2000Rad: number;
}

/**
 * Analytical J2000 Keplerian ephemerides (NASA JPL / Standish J2000 mean elements).
 * - Earth–Moon mode: Earth Equatorial BCI frame (Moon inclined 5.145° with clear AN/DN nodes).
 * - Earth–Moon CR3BP mode: Circular coplanar Moon (e = 0, i = 0) so L1–L5 are strictly stationary.
 * - Solar System mode: Heliocentric Ecliptic J2000 frame (Venus, Earth, Mars, Jupiter).
 */
const SOLAR_SYSTEM_ORBITS: Readonly<Partial<Record<BodyId, AnalyticalOrbitElements>>> = {
  venus: {
    bodyId: 'venus',
    parentId: 'sun',
    semiMajorAxis: 0.72333199 * AU_METERS,
    eccentricity: 0.00677323,
    inclinationRad: 3.39471 * DEG_TO_RAD,
    raanRad: 76.68069 * DEG_TO_RAD,
    argPeriapsisRad: (131.53298 - 76.68069) * DEG_TO_RAD,
    meanAnomalyJ2000Rad: (181.97973 - 131.53298) * DEG_TO_RAD,
  },
  earth: {
    bodyId: 'earth',
    parentId: 'sun',
    semiMajorAxis: 1.00000011 * AU_METERS,
    eccentricity: 0.01671022,
    inclinationRad: 0.00005 * DEG_TO_RAD,
    raanRad: 0,
    argPeriapsisRad: 102.94719 * DEG_TO_RAD,
    meanAnomalyJ2000Rad: (100.46435 - 102.94719) * DEG_TO_RAD,
  },
  mars: {
    bodyId: 'mars',
    parentId: 'sun',
    semiMajorAxis: 1.52366231 * AU_METERS,
    eccentricity: 0.09341233,
    inclinationRad: 1.85061 * DEG_TO_RAD,
    raanRad: 49.57854 * DEG_TO_RAD,
    argPeriapsisRad: (336.04084 - 49.57854) * DEG_TO_RAD,
    meanAnomalyJ2000Rad: (355.45332 - 336.04084) * DEG_TO_RAD,
  },
  jupiter: {
    bodyId: 'jupiter',
    parentId: 'sun',
    semiMajorAxis: 5.20336301 * AU_METERS,
    eccentricity: 0.04839266,
    inclinationRad: 1.3053 * DEG_TO_RAD,
    raanRad: 100.55615 * DEG_TO_RAD,
    argPeriapsisRad: (14.75385 - 100.55615) * DEG_TO_RAD,
    meanAnomalyJ2000Rad: (34.40438 - 14.75385) * DEG_TO_RAD,
  },
};

const EARTH_MOON_ORBIT: AnalyticalOrbitElements = {
  bodyId: 'moon',
  parentId: 'earth',
  semiMajorAxis: 384_400_000,
  eccentricity: 0.0549,
  inclinationRad: 5.145 * DEG_TO_RAD,
  raanRad: 125.08 * DEG_TO_RAD,
  argPeriapsisRad: 318.15 * DEG_TO_RAD,
  meanAnomalyJ2000Rad: 115.36 * DEG_TO_RAD,
};

const EARTH_MOON_CR3BP_ORBIT: AnalyticalOrbitElements = {
  bodyId: 'moon',
  parentId: 'earth',
  semiMajorAxis: 384_400_000,
  eccentricity: 0,
  inclinationRad: 0,
  raanRad: 0,
  argPeriapsisRad: 0,
  meanAnomalyJ2000Rad: 0,
};

/**
 * Solve Kepler's equation M = E - e sin(E) for elliptic orbit to < 1e-13 rad.
 */
function meanToTrueAnomaly(meanAnomalyRad: number, e: number): number {
  const M = wrapAngle2Pi(meanAnomalyRad);
  if (e < 1e-12) return M;
  let E = M + e * Math.sin(M);
  for (let i = 0; i < 16; i++) {
    const f = E - e * Math.sin(E) - M;
    const df = 1 - e * Math.cos(E);
    const dE = f / df;
    E -= dE;
    if (Math.abs(dE) < 1e-13) break;
  }
  return wrapAngle2Pi(
    2 * Math.atan2(Math.sqrt(1 + e) * Math.sin(E / 2), Math.sqrt(1 - e) * Math.cos(E / 2))
  );
}

const j2000SeedCache = new Map<string, StateVector>();

function getOrbitDefinition(
  systemId: BodySystemId,
  bodyId: BodyId
): AnalyticalOrbitElements | null {
  if (systemId === 'earth_moon' && bodyId === 'moon') {
    return EARTH_MOON_ORBIT;
  }
  if (systemId === 'earth_moon_cr3bp' && bodyId === 'moon') {
    return EARTH_MOON_CR3BP_ORBIT;
  }
  if (systemId === 'solar_system') {
    return SOLAR_SYSTEM_ORBITS[bodyId] ?? null;
  }
  return null;
}

function getJ2000Seed(systemId: BodySystemId, def: AnalyticalOrbitElements): StateVector {
  const key = `${systemId}:${def.bodyId}`;
  const cached = j2000SeedCache.get(key);
  if (cached) return cached;

  const parent = getBody(def.parentId);
  const nu0 = meanToTrueAnomaly(def.meanAnomalyJ2000Rad, def.eccentricity);
  const seed = elementsToStateVector(
    {
      semiMajorAxis: def.semiMajorAxis,
      eccentricity: def.eccentricity,
      inclination: def.inclinationRad,
      raan: wrapAngle2Pi(def.raanRad),
      argPeriapsis: wrapAngle2Pi(def.argPeriapsisRad),
      trueAnomaly: nu0,
    },
    parent.mu,
    0,
    def.parentId
  );
  j2000SeedCache.set(key, seed);
  return seed;
}

export function isEclipticSystem(systemId: BodySystemId): boolean {
  return systemId === 'solar_system';
}

export function getSystemRootBody(systemId: BodySystemId): BodyId {
  return systemId === 'solar_system' ? 'sun' : 'earth';
}

export function getSystemBodies(systemId: BodySystemId): readonly BodyId[] {
  switch (systemId) {
    case 'earth_only':
      return ['earth'];
    case 'earth_moon':
    case 'earth_moon_cr3bp':
      return ['earth', 'moon'];
    case 'solar_system':
      return ['sun', 'venus', 'earth', 'mars', 'jupiter'];
  }
}

export function getBodyParentInSystem(systemId: BodySystemId, bodyId: BodyId): BodyId | null {
  const def = getOrbitDefinition(systemId, bodyId);
  return def ? def.parentId : null;
}

export function getChildBodies(systemId: BodySystemId, parentId: BodyId): readonly BodyId[] {
  const all = getSystemBodies(systemId);
  return all.filter((id) => getBodyParentInSystem(systemId, id) === parentId);
}

/**
 * Analytical state (r, v) of `bodyId` relative to its parent body in `systemId` at `epochSec`.
 * Returned in the system's inertial reference orientation (Equatorial BCI for Earth–Moon,
 * Heliocentric Ecliptic J2000 for Solar System).
 */
export function getBodyStateRelativeToParent(
  bodyId: BodyId,
  epochSec: number,
  systemId: BodySystemId
): StateVector {
  // Exact Idealized Circular Coplanar Earth–Moon CR3BP synodic motion (using mu_Earth + mu_Moon)
  if (systemId === 'earth_moon_cr3bp' && bodyId === 'moon') {
    const D = 384_400_000;
    const muTotal = CELESTIAL_BODIES.earth.mu + CELESTIAL_BODIES.moon.mu;
    const omega = Math.sqrt(muTotal / (D * D * D));
    const theta = omega * epochSec;
    const c = Math.cos(theta);
    const s = Math.sin(theta);
    return {
      epochSec,
      bodyId: 'earth',
      r: [D * c, D * s, 0],
      v: [-D * omega * s, D * omega * c, 0],
    };
  }

  const def = getOrbitDefinition(systemId, bodyId);
  if (!def) {
    return {
      epochSec,
      bodyId,
      r: [0, 0, 0],
      v: [0, 0, 0],
    };
  }
  const parent = getBody(def.parentId);
  const seed = getJ2000Seed(systemId, def);
  return propagateUniversal(seed, epochSec, parent.mu);
}

/**
 * Analytical state (r, v) of `bodyId` relative to the system root body at `epochSec`,
 * expressed in the system root inertial orientation.
 */
export function getBodyStateInSystemRoot(
  bodyId: BodyId,
  epochSec: number,
  systemId: BodySystemId
): { readonly r: Vec3; readonly v: Vec3 } {
  const root = getSystemRootBody(systemId);
  if (bodyId === root) {
    return { r: [0, 0, 0], v: [0, 0, 0] };
  }

  let rSum: Vec3 = [0, 0, 0];
  let vSum: Vec3 = [0, 0, 0];
  let curr: BodyId | null = bodyId;
  let guard = 0;

  while (curr && curr !== root && guard < 6) {
    const rel = getBodyStateRelativeToParent(curr, epochSec, systemId);
    rSum = add(rSum, rel.r);
    vSum = add(vSum, rel.v);
    curr = getBodyParentInSystem(systemId, curr);
    guard++;
  }

  return { r: rSum, v: vSum };
}

/**
 * Converts a spacecraft StateVector in `state.bodyId`'s local BCI frame into
 * system-root inertial coordinates (applying Equatorial -> Ecliptic rotation for
 * planetary bodies in `solar_system` Ecliptic J2000 mode per Phase 1.5 §2.1).
 */
export function convertStateToSystemRoot(
  state: StateVector,
  systemId: BodySystemId
): { readonly r: Vec3; readonly v: Vec3 } {
  const root = getSystemRootBody(systemId);
  let rOrient = state.r;
  let vOrient = state.v;

  if (isEclipticSystem(systemId) && state.bodyId !== root) {
    const obl = CELESTIAL_BODIES[state.bodyId].obliquityRad;
    rOrient = equatorialToEcliptic(rOrient, obl);
    vOrient = equatorialToEcliptic(vOrient, obl);
  }

  const bodyRoot = getBodyStateInSystemRoot(state.bodyId, state.epochSec, systemId);
  return {
    r: add(bodyRoot.r, rOrient),
    v: add(bodyRoot.v, vOrient),
  };
}

export interface SampledBodyOrbit {
  readonly bodyId: BodyId;
  readonly parentId: BodyId;
  readonly points: readonly Vec3[]; // closed loop in parent inertial frame
  readonly ascendingNode: Vec3 | null;
  readonly descendingNode: Vec3 | null;
  readonly periodSec: number;
}

/**
 * Samples a child body's full analytical orbit in its parent's inertial frame,
 * including exact Ascending Node (AN) and Descending Node (DN) positions for teaching overlays.
 */
export function sampleBodyOrbitInParent(
  bodyId: BodyId,
  systemId: BodySystemId,
  numSamples = 160
): SampledBodyOrbit | null {
  const def = getOrbitDefinition(systemId, bodyId);
  if (!def) return null;

  const parent = getBody(def.parentId);
  const seed = getJ2000Seed(systemId, def);
  const coe = stateVectorToElements(seed, parent.mu);
  const periodSec = coe.periodSec ?? 2 * Math.PI * Math.sqrt(Math.pow(def.semiMajorAxis, 3) / parent.mu);

  const points: Vec3[] = [];
  for (let i = 0; i <= numSamples; i++) {
    const E = (i / numSamples) * 2 * Math.PI;
    const nu =
      2 *
      Math.atan2(
        Math.sqrt(1 + coe.eccentricity) * Math.sin(E / 2),
        Math.sqrt(1 - coe.eccentricity) * Math.cos(E / 2)
      );
    const st = stateAtTrueAnomaly(coe, nu, parent.mu, 0, def.parentId);
    points.push(st.r);
  }

  let ascendingNode: Vec3 | null = null;
  let descendingNode: Vec3 | null = null;
  if (!coe.degenerate.isEquatorial) {
    const nuAn = wrapAngle2Pi(-coe.argPeriapsis);
    const nuDn = wrapAngle2Pi(Math.PI - coe.argPeriapsis);
    ascendingNode = stateAtTrueAnomaly(coe, nuAn, parent.mu, 0, def.parentId).r;
    descendingNode = stateAtTrueAnomaly(coe, nuDn, parent.mu, 0, def.parentId).r;
  }

  return {
    bodyId,
    parentId: def.parentId,
    points,
    ascendingNode,
    descendingNode,
    periodSec,
  };
}
