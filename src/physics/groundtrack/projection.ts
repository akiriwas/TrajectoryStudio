import type { CelestialBody, ManeuverNode, StateVector } from '../types';
import { RAD_TO_DEG } from '../constants/bodies';
import { bcfToGeocentricLatLonAlt, bciToBcf } from '../frames/transforms';
import { propagateWithLedger } from '../maneuvers/ledger';
import { propagateUniversal } from '../kepler/universal';
import { stateVectorToElements } from '../kepler/coe';

export interface GroundTrackPoint {
  readonly epochSec: number;
  readonly latDeg: number; // [-90, +90]
  readonly lonDeg: number; // [-180, +180]
  readonly altMeters: number;
}

export interface GroundTrackSeries {
  /** Sub-satellite point at referenceEpochSec */
  readonly current: GroundTrackPoint;
  /** Anti-meridian-split polylines for past track */
  readonly pastPolylines: readonly (readonly GroundTrackPoint[])[];
  /** Anti-meridian-split polylines for future track */
  readonly futurePolylines: readonly (readonly GroundTrackPoint[])[];
  /** Horizon / visibility footprint polygons (anti-meridian-split) */
  readonly footprintPolylines: readonly (readonly { latDeg: number; lonDeg: number }[])[];
  /** Ground horizon angular radius in degrees */
  readonly footprintRadiusDeg: number;
}

/**
 * Splits a continuous sequence of lat/lon points cleanly across the +/-180 deg anti-meridian
 * with exact boundary interpolation so 2D maps never draw horizontal wrap-around streaks.
 */
export function splitAntimeridianPolylines<T extends { latDeg: number; lonDeg: number }>(
  points: readonly T[]
): T[][] {
  if (points.length === 0) return [];
  const polylines: T[][] = [];
  let current: T[] = [points[0]!];

  for (let i = 1; i < points.length; i++) {
    const prev = points[i - 1]!;
    const next = points[i]!;
    const dLon = next.lonDeg - prev.lonDeg;

    if (Math.abs(dLon) > 180) {
      // Compute crossing latitude at +/-180 deg
      const wrappedNextLon = dLon > 0 ? next.lonDeg - 360 : next.lonDeg + 360;
      const boundaryLon = dLon > 0 ? -180 : 180;
      const denom = wrappedNextLon - prev.lonDeg;
      const frac = Math.abs(denom) > 1e-9 ? (boundaryLon - prev.lonDeg) / denom : 0.5;
      const crossLat = prev.latDeg + Math.max(0, Math.min(1, frac)) * (next.latDeg - prev.latDeg);

      current.push({ ...prev, latDeg: crossLat, lonDeg: boundaryLon });
      polylines.push(current);

      const enterLon = -boundaryLon;
      current = [{ ...next, latDeg: crossLat, lonDeg: enterLon }, next];
    } else {
      current.push(next);
    }
  }

  if (current.length > 0) {
    polylines.push(current);
  }
  return polylines;
}

/**
 * Computes the spherical horizon visibility footprint circle around (latRad, lonRad)
 * at altitude altMeters above a spherical body of radius bodyRadius.
 */
export function computeVisibilityFootprint(
  latRad: number,
  lonRad: number,
  altMeters: number,
  bodyRadius: number,
  segments = 72
): {
  polylines: { latDeg: number; lonDeg: number }[][];
  radiusDeg: number;
} {
  if (altMeters <= 0) {
    return { polylines: [], radiusDeg: 0 };
  }
  const rho = Math.acos(Math.max(0, Math.min(1, bodyRadius / (bodyRadius + altMeters))));
  const sinLat = Math.sin(latRad);
  const cosLat = Math.cos(latRad);
  const sinRho = Math.sin(rho);
  const cosRho = Math.cos(rho);

  const ring: { latDeg: number; lonDeg: number }[] = [];
  for (let i = 0; i <= segments; i++) {
    const az = (i / segments) * 2 * Math.PI;
    const phi = Math.asin(Math.max(-1, Math.min(1, sinLat * cosRho + cosLat * sinRho * Math.cos(az))));
    const dLam = Math.atan2(
      Math.sin(az) * sinRho * cosLat,
      cosRho - sinLat * Math.sin(phi)
    );
    let lam = lonRad + dLam;
    while (lam > Math.PI) lam -= 2 * Math.PI;
    while (lam < -Math.PI) lam += 2 * Math.PI;
    ring.push({ latDeg: phi * RAD_TO_DEG, lonDeg: lam * RAD_TO_DEG });
  }

  return {
    polylines: splitAntimeridianPolylines(ring),
    radiusDeg: rho * RAD_TO_DEG,
  };
}

function stateToGroundPoint(state: StateVector, body: CelestialBody): GroundTrackPoint {
  const rBcf = bciToBcf(state.r, body, state.epochSec);
  const { latRad, lonRad, altMeters } = bcfToGeocentricLatLonAlt(rBcf, body);
  return {
    epochSec: state.epochSec,
    latDeg: latRad * RAD_TO_DEG,
    lonDeg: lonRad * RAD_TO_DEG,
    altMeters,
  };
}

/**
 * Generates synchronized past + future ground-track polylines and visibility footprint
 * for an orbit (with optional maneuver ledger).
 */
export function computeGroundTrackSeries(
  initialState: StateVector,
  ledger: readonly ManeuverNode[],
  refEpochSec: number,
  body: CelestialBody,
  options?: {
    futureOrbits?: number;
    pastFraction?: number;
    samplesPerOrbit?: number;
  }
): GroundTrackSeries {
  const currentState =
    ledger.length > 0
      ? propagateWithLedger(initialState, ledger, refEpochSec, body).state
      : propagateUniversal(initialState, refEpochSec - initialState.epochSec, body.mu);

  const coe = stateVectorToElements(currentState, body.mu);
  const basePeriod = coe.periodSec ?? 7200; // 2-hour window for open/hyperbolic trajectories
  const futureOrbits = Math.max(0.5, Math.min(3, options?.futureOrbits ?? 1.5));
  const pastFraction = Math.max(0, Math.min(1, options?.pastFraction ?? 0.35));
  const samplesPerOrbit = Math.max(60, Math.min(240, options?.samplesPerOrbit ?? 140));

  const pastSpan = basePeriod * pastFraction;
  const futureSpan = basePeriod * futureOrbits;

  const pastCount = Math.max(2, Math.round(samplesPerOrbit * pastFraction));
  const futureCount = Math.max(2, Math.round(samplesPerOrbit * futureOrbits));

  const pastPts: GroundTrackPoint[] = [];
  for (let i = 0; i <= pastCount; i++) {
    const t = refEpochSec - pastSpan + (i / pastCount) * pastSpan;
    const st =
      ledger.length > 0
        ? propagateWithLedger(initialState, ledger, t, body).state
        : propagateUniversal(initialState, t - initialState.epochSec, body.mu);
    pastPts.push(stateToGroundPoint(st, body));
  }

  const futurePts: GroundTrackPoint[] = [];
  for (let i = 0; i <= futureCount; i++) {
    const t = refEpochSec + (i / futureCount) * futureSpan;
    const st =
      ledger.length > 0
        ? propagateWithLedger(initialState, ledger, t, body).state
        : propagateUniversal(initialState, t - initialState.epochSec, body.mu);
    futurePts.push(stateToGroundPoint(st, body));
  }

  const current = stateToGroundPoint(currentState, body);
  const rBcfNow = bciToBcf(currentState.r, body, currentState.epochSec);
  const llNow = bcfToGeocentricLatLonAlt(rBcfNow, body);
  const fp = computeVisibilityFootprint(llNow.latRad, llNow.lonRad, llNow.altMeters, body.radius);

  return {
    current,
    pastPolylines: splitAntimeridianPolylines(pastPts),
    futurePolylines: splitAntimeridianPolylines(futurePts),
    footprintPolylines: fp.polylines,
    footprintRadiusDeg: fp.radiusDeg,
  };
}
