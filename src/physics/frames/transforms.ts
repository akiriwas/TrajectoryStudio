import type { CelestialBody, Vec3 } from '../types';
import { norm, rotateX, rotateZ, wrapAngle2Pi } from '../math/vec3';

/**
 * Prime meridian rotation angle (GMST for Earth) in radians at epochSec (SI seconds since J2000.0).
 */
export function primeMeridianAngle(body: CelestialBody, epochSec: number): number {
  return wrapAngle2Pi(body.primeMeridianJ2000 + body.rotationRate * epochSec);
}

/**
 * Transform position from Body-Centered Inertial (BCI / ECI J2000) to Body-Centered Fixed (BCF / ECEF).
 */
export function bciToBcf(rBci: Vec3, body: CelestialBody, epochSec: number): Vec3 {
  const theta = primeMeridianAngle(body, epochSec);
  return rotateZ(rBci, -theta);
}

/**
 * Transform position from Body-Centered Fixed (BCF / ECEF) to Body-Centered Inertial (BCI / ECI J2000).
 */
export function bcfToBci(rBcf: Vec3, body: CelestialBody, epochSec: number): Vec3 {
  const theta = primeMeridianAngle(body, epochSec);
  return rotateZ(rBcf, theta);
}

/**
 * Geocentric latitude (rad, [-pi/2, pi/2]), East longitude (rad, [-pi, pi]), and spherical altitude (m).
 */
export function bcfToGeocentricLatLonAlt(
  rBcf: Vec3,
  body: CelestialBody
): { latRad: number; lonRad: number; altMeters: number } {
  const rMag = norm(rBcf);
  if (rMag === 0) {
    return { latRad: 0, lonRad: 0, altMeters: -body.radius };
  }
  const latRad = Math.asin(Math.max(-1, Math.min(1, rBcf[2] / rMag)));
  const lonRad = Math.atan2(rBcf[1], rBcf[0]);
  return { latRad, lonRad, altMeters: rMag - body.radius };
}

/**
 * Transform vector from Ecliptic J2000 to Equatorial J2000 (rotation about +X Vernal Equinox by -obliquity).
 */
export function eclipticToEquatorial(v: Vec3, obliquityRad: number): Vec3 {
  return rotateX(v, -obliquityRad);
}

/**
 * Transform vector from Equatorial J2000 to Ecliptic J2000 (rotation about +X Vernal Equinox by +obliquity).
 */
export function equatorialToEcliptic(v: Vec3, obliquityRad: number): Vec3 {
  return rotateX(v, obliquityRad);
}
