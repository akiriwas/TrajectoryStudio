import type { BodyId, CelestialBody, StateVector } from '../types';

export const DEG_TO_RAD = Math.PI / 180;
export const RAD_TO_DEG = 180 / Math.PI;
export const TWO_PI = 2 * Math.PI;

/** J2000.0 Julian Date: 2000-01-01T12:00:00Z */
export const J2000_JD = 2451545.0;
export const J2000_UNIX_MS = Date.UTC(2000, 0, 1, 12, 0, 0);

/**
 * Standardized physical constants (IAU / NASA JPL / WGS-84) in pure SI units.
 */
export const CELESTIAL_BODIES: Readonly<Record<BodyId, CelestialBody>> = {
  earth: {
    id: 'earth',
    name: 'Earth',
    mu: 3.986004418e14,
    radius: 6_378_137, // WGS-84 equatorial radius (m)
    j2: 1.08262668e-3,
    rotationRate: 7.292115e-5, // rad/s sidereal
    primeMeridianJ2000: 280.46061837 * DEG_TO_RAD, // IAU 1982 GMST at J2000.0
    obliquityRad: 23.4392911 * DEG_TO_RAD,
    soiRadius: 9.24e8,
    parentId: 'sun',
    colorDark: '#1E5B94',
    colorLight: '#3B82F6',
    atmosphereColor: '#60A5FA',
  },
  moon: {
    id: 'moon',
    name: 'Moon',
    mu: 4.9048695e12,
    radius: 1_737_400,
    j2: 2.032e-4,
    rotationRate: 2.6617e-6,
    primeMeridianJ2000: 38.3213 * DEG_TO_RAD,
    obliquityRad: 6.687 * DEG_TO_RAD,
    soiRadius: 6.618e7,
    parentId: 'earth',
    colorDark: '#94A3B8',
    colorLight: '#64748B',
  },
  sun: {
    id: 'sun',
    name: 'Sun',
    mu: 1.32712440018e20,
    radius: 6.957e8,
    j2: 2.2e-7,
    rotationRate: 2.865e-6,
    primeMeridianJ2000: 84.176 * DEG_TO_RAD,
    obliquityRad: 0,
    soiRadius: Number.POSITIVE_INFINITY,
    parentId: null,
    colorDark: '#F59E0B',
    colorLight: '#D97706',
    atmosphereColor: '#FDE68A',
  },
  venus: {
    id: 'venus',
    name: 'Venus',
    mu: 3.24859e14,
    radius: 6_051_800,
    j2: 4.458e-6,
    rotationRate: -2.992e-7, // retrograde
    primeMeridianJ2000: 160.2 * DEG_TO_RAD,
    obliquityRad: 177.36 * DEG_TO_RAD,
    soiRadius: 6.16e8,
    parentId: 'sun',
    colorDark: '#D97706',
    colorLight: '#B45309',
  },
  mars: {
    id: 'mars',
    name: 'Mars',
    mu: 4.282837e13,
    radius: 3_396_200,
    j2: 1.96045e-3,
    rotationRate: 7.0882e-5,
    primeMeridianJ2000: 176.63 * DEG_TO_RAD,
    obliquityRad: 25.19 * DEG_TO_RAD,
    soiRadius: 5.77e8,
    parentId: 'sun',
    colorDark: '#C2410C',
    colorLight: '#9A3412',
  },
  jupiter: {
    id: 'jupiter',
    name: 'Jupiter',
    mu: 1.26686534e17,
    radius: 71_492_000,
    j2: 1.4736e-2,
    rotationRate: 1.7585e-4,
    primeMeridianJ2000: 284.95 * DEG_TO_RAD,
    obliquityRad: 3.13 * DEG_TO_RAD,
    soiRadius: 4.82e10,
    parentId: 'sun',
    colorDark: '#B45309',
    colorLight: '#92400E',
  },
};

export function getBody(id: BodyId): CelestialBody {
  return CELESTIAL_BODIES[id];
}

/**
 * Default educational initial orbit around Earth:
 * Inclined elliptical orbit so all 6 orbital elements (a, e, i, Ω, ω, ν)
 * are clearly visible and non-degenerate on first launch!
 * a = 12,000 km, e = 0.30, i = 28.5 deg, Ω = 40 deg, ω = 30 deg, ν = 35 deg.
 */
export const DEFAULT_EARTH_COE = {
  semiMajorAxis: 12_000_000, // 12,000 km
  eccentricity: 0.3,
  inclination: 28.5 * DEG_TO_RAD,
  raan: 40 * DEG_TO_RAD,
  argPeriapsis: 30 * DEG_TO_RAD,
  trueAnomaly: 35 * DEG_TO_RAD,
} as const;

export function createDefaultCircularState(bodyId: BodyId, epochSec = 0): StateVector {
  const body = getBody(bodyId);
  const rMag = body.radius * 1.5;
  const vMag = Math.sqrt(body.mu / rMag);
  return {
    epochSec,
    bodyId,
    r: [rMag, 0, 0],
    v: [0, vMag, 0],
  };
}
