import type { BodySystemId, StateVector, TrajectorySegment, Vec3 } from '../types';
import { CELESTIAL_BODIES, DEG_TO_RAD } from '../constants/bodies';
import { getBodyStateInSystemRoot } from '../ephemeris/analytical';
import { dot, norm, normalize, scale, sub } from '../math/vec3';

export type EclipseStatus = 'sunlit' | 'umbra_earth' | 'umbra_moon';

export interface EclipseAnalysis {
  readonly status: EclipseStatus;
  readonly sunDirBci: Vec3;
  readonly sunlitFraction: number; // [0, 1] across active trajectory segment
  readonly eclipseDurationSec: number; // total eclipsed seconds in active segment
  readonly segmentSpanSec: number;
}

const EARTH_OBLIQUITY_RAD = CELESTIAL_BODIES.earth.obliquityRad;

/**
 * Analytical solar direction unit vector (pointing FROM Earth TOWARD the Sun) in Earth
 * Equatorial BCI J2000 coordinates at `epochSec` (seconds since J2000.0).
 * Uses standard low-precision solar ephemeris (Astronomical Almanac, ~0.01° accuracy).
 */
export function getSunDirectionEarthBci(epochSec: number): Vec3 {
  const daysSinceJ2000 = epochSec / 86_400;
  const meanLonDeg = (280.46 + 0.9856474 * daysSinceJ2000) % 360;
  const meanAnomRad = ((357.528 + 0.9856003 * daysSinceJ2000) % 360) * DEG_TO_RAD;
  const eclLonRad =
    (meanLonDeg + 1.915 * Math.sin(meanAnomRad) + 0.02 * Math.sin(2 * meanAnomRad)) * DEG_TO_RAD;

  const cosL = Math.cos(eclLonRad);
  const sinL = Math.sin(eclLonRad);
  const cosE = Math.cos(EARTH_OBLIQUITY_RAD);
  const sinE = Math.sin(EARTH_OBLIQUITY_RAD);

  return normalize([cosL, sinL * cosE, sinL * sinE]);
}

/**
 * Cylindrical umbra shadow test behind an occulting spherical body:
 * Returns true if `posRelBody` lies on the anti-solar side (`dot(r, sunDir) < 0`)
 * and within perpendicular distance `bodyRadius` of the shadow axis.
 */
export function isInCylindricalShadow(
  posRelBody: Vec3,
  sunDir: Vec3,
  bodyRadius: number
): boolean {
  const proj = dot(posRelBody, sunDir);
  if (proj >= 0) return false; // Sunlit side of terminator
  const perp = sub(posRelBody, scale(sunDir, proj));
  return norm(perp) < bodyRadius;
}

/**
 * Evaluates instantaneous eclipse status (Sunlit, Earth Umbra, or Moon Umbra) for a
 * spacecraft in Earth-only, Earth–Moon, or CR3BP systems.
 */
export function evaluatePointEclipse(
  scPosEarthBci: Vec3,
  epochSec: number,
  systemId: BodySystemId
): { readonly status: EclipseStatus; readonly sunDirBci: Vec3 } {
  const sunDirBci = getSunDirectionEarthBci(epochSec);

  if (isInCylindricalShadow(scPosEarthBci, sunDirBci, CELESTIAL_BODIES.earth.radius)) {
    return { status: 'umbra_earth', sunDirBci };
  }

  if (systemId === 'earth_moon' || systemId === 'earth_moon_cr3bp') {
    const moonPos = getBodyStateInSystemRoot('moon', epochSec, systemId).r;
    const relMoon = sub(scPosEarthBci, moonPos);
    if (isInCylindricalShadow(relMoon, sunDirBci, CELESTIAL_BODIES.moon.radius)) {
      return { status: 'umbra_moon', sunDirBci };
    }
  }

  return { status: 'sunlit', sunDirBci };
}

/**
 * Computes live eclipse state + sunlit fraction across the active trajectory segment.
 */
export function computeEclipseAnalysis(
  currentState: StateVector,
  activeSegment: TrajectorySegment,
  systemId: BodySystemId
): EclipseAnalysis | null {
  if (systemId === 'solar_system') return null;

  const toEarthBci = (bodyId: string, epochSec: number, r: Vec3): Vec3 => {
    if (bodyId === 'earth') return r;
    const bPos = getBodyStateInSystemRoot(bodyId as 'moon', epochSec, systemId).r;
    return [bPos[0] + r[0], bPos[1] + r[1], bPos[2] + r[2]];
  };

  const nowEarth = toEarthBci(currentState.bodyId, currentState.epochSec, currentState.r);
  const nowRes = evaluatePointEclipse(nowEarth, currentState.epochSec, systemId);

  const s = activeSegment.samples;
  const nPts = s.length / 7;
  let totalDt = 0;
  let eclipseDt = 0;

  for (let i = 1; i < nPts; i++) {
    const prevOff = (i - 1) * 7;
    const off = i * 7;
    const t0 = s[prevOff]!;
    const t1 = s[off]!;
    const dt = Math.max(0, t1 - t0);
    if (dt === 0) continue;
    const midT = 0.5 * (t0 + t1);
    const midR: Vec3 = [
      0.5 * (s[prevOff + 1]! + s[off + 1]!),
      0.5 * (s[prevOff + 2]! + s[off + 2]!),
      0.5 * (s[prevOff + 3]! + s[off + 3]!),
    ];
    const midEarth = toEarthBci(activeSegment.bodyId, midT, midR);
    const ev = evaluatePointEclipse(midEarth, midT, systemId);
    totalDt += dt;
    if (ev.status !== 'sunlit') {
      eclipseDt += dt;
    }
  }

  const sunlitFraction = totalDt > 0 ? Math.max(0, Math.min(1, 1 - eclipseDt / totalDt)) : 1;

  return {
    status: nowRes.status,
    sunDirBci: nowRes.sunDirBci,
    sunlitFraction,
    eclipseDurationSec: eclipseDt,
    segmentSpanSec: totalDt,
  };
}
