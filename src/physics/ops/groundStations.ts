import type { BodySystemId, CelestialBody, StateVector, TrajectorySegment, Vec3 } from '../types';
import { CELESTIAL_BODIES, DEG_TO_RAD, RAD_TO_DEG } from '../constants/bodies';
import { bcfToBci, bciToBcf } from '../frames/transforms';
import { getBodyStateInSystemRoot } from '../ephemeris/analytical';
import { dot, norm, sub } from '../math/vec3';

export const SPEED_OF_LIGHT_MPS = 299_792_458;

export interface GroundStation {
  readonly id: string;
  readonly name: string;
  readonly shortName: string;
  readonly category: 'LEO' | 'DSN';
  readonly latDeg: number;
  readonly lonDeg: number;
  readonly minElevationDeg: number;
}

export const GROUND_STATIONS: readonly GroundStation[] = [
  {
    id: 'ksc',
    name: 'Cape Canaveral (KSC)',
    shortName: 'KSC',
    category: 'LEO',
    latDeg: 28.4889,
    lonDeg: -80.5778,
    minElevationDeg: 5,
  },
  {
    id: 'houston',
    name: 'Houston Mission Control (JSC)',
    shortName: 'Houston',
    category: 'LEO',
    latDeg: 29.5593,
    lonDeg: -95.09,
    minElevationDeg: 5,
  },
  {
    id: 'svalbard',
    name: 'Svalbard Polar Station (SvalSat)',
    shortName: 'Svalbard',
    category: 'LEO',
    latDeg: 78.2298,
    lonDeg: 15.4078,
    minElevationDeg: 5,
  },
  {
    id: 'kourou',
    name: 'Kourou (Guiana Space Centre)',
    shortName: 'Kourou',
    category: 'LEO',
    latDeg: 5.236,
    lonDeg: -52.7686,
    minElevationDeg: 5,
  },
  {
    id: 'dsn-goldstone',
    name: 'NASA DSN Goldstone (California)',
    shortName: 'DSN Goldstone',
    category: 'DSN',
    latDeg: 35.4267,
    lonDeg: -116.89,
    minElevationDeg: 10,
  },
  {
    id: 'dsn-madrid',
    name: 'NASA DSN Madrid (Spain)',
    shortName: 'DSN Madrid',
    category: 'DSN',
    latDeg: 40.4314,
    lonDeg: -4.2481,
    minElevationDeg: 10,
  },
  {
    id: 'dsn-canberra',
    name: 'NASA DSN Canberra (Australia)',
    shortName: 'DSN Canberra',
    category: 'DSN',
    latDeg: -35.4014,
    lonDeg: 148.9817,
    minElevationDeg: 10,
  },
];

export const DSN_AUTO_STATION_ID = 'dsn-auto';

export function getGroundStationById(id: string | null): GroundStation | null {
  if (!id) return null;
  return GROUND_STATIONS.find((s) => s.id === id) ?? null;
}

export interface StationLookAngles {
  readonly station: GroundStation;
  readonly elevationDeg: number;
  readonly azimuthDeg: number;
  readonly slantRangeMeters: number;
  readonly oneWayLightTimeSec: number;
  readonly isAboveMask: boolean;
  readonly isLunarOcculted: boolean;
  readonly inView: boolean;
  readonly stationPosBci: Vec3;
  readonly stationUpBci: Vec3;
}

export interface PredictedPass {
  readonly stationName: string;
  readonly aosEpochSec: number;
  readonly losEpochSec: number;
  readonly maxElevationDeg: number;
  readonly durationSec: number;
}

export interface StationTrackingSummary {
  readonly mode: 'single' | 'dsn_auto';
  readonly activeLook: StationLookAngles;
  readonly allDsnLooks?: readonly StationLookAngles[];
  readonly upcomingPasses: readonly PredictedPass[];
}

/**
 * Spherical surface position in Earth-Centered Fixed (BCF / ECEF) meters.
 */
export function latLonToBcf(latDeg: number, lonDeg: number, radiusMeters: number): Vec3 {
  const lat = latDeg * DEG_TO_RAD;
  const lon = lonDeg * DEG_TO_RAD;
  const cosLat = Math.cos(lat);
  return [
    radiusMeters * cosLat * Math.cos(lon),
    radiusMeters * cosLat * Math.sin(lon),
    radiusMeters * Math.sin(lat),
  ];
}

/**
 * Checks if the Moon's sphere occludes the line-of-sight segment from Earth station `p1`
 * to spacecraft `p2` (both in Earth-centered inertial meters).
 */
export function isOccludedByBody(
  p1: Vec3,
  p2: Vec3,
  occluderCenter: Vec3,
  occluderRadius: number
): boolean {
  const d = sub(p2, p1);
  const segLenSq = dot(d, d);
  if (segLenSq < 1e-6) return false;
  const toCenter = sub(occluderCenter, p1);
  const t = dot(toCenter, d) / segLenSq;
  // Occluder must lie strictly between station and spacecraft
  if (t <= 0 || t >= 1) return false;
  const closest: Vec3 = [p1[0] + t * d[0], p1[1] + t * d[1], p1[2] + t * d[2]];
  const distToCenter = norm(sub(closest, occluderCenter));
  return distToCenter < occluderRadius;
}

/**
 * Computes exact topocentric Azimuth, Elevation, Slant Range, Light-Time, and Lunar Occultation
 * from an Earth ground station to a spacecraft expressed in Earth-centered inertial (ECI) meters.
 */
export function computeStationLookAngles(
  station: GroundStation,
  scPosEarthBci: Vec3,
  epochSec: number,
  systemId: BodySystemId,
  earth: CelestialBody = CELESTIAL_BODIES.earth
): StationLookAngles {
  const stBcf = latLonToBcf(station.latDeg, station.lonDeg, earth.radius);
  const scBcf = bciToBcf(scPosEarthBci, earth, epochSec);
  const rhoBcf = sub(scBcf, stBcf);
  const slantRangeMeters = norm(rhoBcf);

  const lat = station.latDeg * DEG_TO_RAD;
  const lon = station.lonDeg * DEG_TO_RAD;
  const sinLat = Math.sin(lat);
  const cosLat = Math.cos(lat);
  const sinLon = Math.sin(lon);
  const cosLon = Math.cos(lon);

  // Local ENU unit vectors in BCF
  const east: Vec3 = [-sinLon, cosLon, 0];
  const north: Vec3 = [-sinLat * cosLon, -sinLat * sinLon, cosLat];
  const up: Vec3 = [cosLat * cosLon, cosLat * sinLon, sinLat];

  const rE = dot(rhoBcf, east);
  const rN = dot(rhoBcf, north);
  const rU = dot(rhoBcf, up);

  const horiz = Math.hypot(rE, rN);
  const elevationDeg = Math.atan2(rU, horiz) * RAD_TO_DEG;
  const azimuthDeg = ((Math.atan2(rE, rN) * RAD_TO_DEG) % 360 + 360) % 360;

  const stationPosBci = bcfToBci(stBcf, earth, epochSec);
  const stationUpBci = bcfToBci(up, earth, epochSec);

  let isLunarOcculted = false;
  if (systemId === 'earth_moon' || systemId === 'earth_moon_cr3bp') {
    const moonPos = getBodyStateInSystemRoot('moon', epochSec, systemId).r;
    isLunarOcculted = isOccludedByBody(
      stationPosBci,
      scPosEarthBci,
      moonPos,
      CELESTIAL_BODIES.moon.radius
    );
  }

  const isAboveMask = elevationDeg >= station.minElevationDeg;
  return {
    station,
    elevationDeg,
    azimuthDeg,
    slantRangeMeters,
    oneWayLightTimeSec: slantRangeMeters / SPEED_OF_LIGHT_MPS,
    isAboveMask,
    isLunarOcculted,
    inView: isAboveMask && !isLunarOcculted,
    stationPosBci,
    stationUpBci,
  };
}

/**
 * Resolves either a single selected station or the automatic best-elevation NASA DSN station
 * (Goldstone, Madrid, Canberra) + scans upcoming trajectory samples for AOS/LOS passes.
 */
export function evaluateStationTracking(
  selectionId: string | null,
  currentState: StateVector,
  segments: readonly TrajectorySegment[],
  systemId: BodySystemId,
  simTimeSec: number
): StationTrackingSummary | null {
  if (!selectionId || systemId === 'solar_system') return null;

  const toEarthBci = (st: { bodyId: string; epochSec: number; r: Vec3 }): Vec3 => {
    if (st.bodyId === 'earth') return st.r;
    const bPos = getBodyStateInSystemRoot(st.bodyId as 'moon', st.epochSec, systemId).r;
    return [bPos[0] + st.r[0], bPos[1] + st.r[1], bPos[2] + st.r[2]];
  };

  const scEarthNow = toEarthBci(currentState);
  const dsnStations = GROUND_STATIONS.filter((s) => s.category === 'DSN');

  let mode: 'single' | 'dsn_auto' = 'single';
  let activeLook: StationLookAngles;
  let allDsnLooks: StationLookAngles[] | undefined;

  if (selectionId === DSN_AUTO_STATION_ID) {
    mode = 'dsn_auto';
    allDsnLooks = dsnStations.map((st) =>
      computeStationLookAngles(st, scEarthNow, simTimeSec, systemId)
    );
    // Pick highest-elevation unocculted DSN dish (or highest elevation overall)
    activeLook = [...allDsnLooks].sort((a, b) => {
      if (a.inView !== b.inView) return a.inView ? -1 : 1;
      return b.elevationDeg - a.elevationDeg;
    })[0]!;
  } else {
    const st = getGroundStationById(selectionId);
    if (!st) return null;
    activeLook = computeStationLookAngles(st, scEarthNow, simTimeSec, systemId);
  }

  // Scan future segment samples for upcoming AOS/LOS passes (up to 4 passes)
  const stationToPredict = activeLook.station;
  const upcomingPasses: PredictedPass[] = [];
  let inPass = false;
  let aosEpoch = 0;
  let maxEl = -90;
  let lastT = simTimeSec;

  for (const seg of segments) {
    if (seg.endEpochSec < simTimeSec) continue;
    const s = seg.samples;
    const nPts = s.length / 7;
    const step = Math.max(1, Math.floor(nPts / 220));
    for (let i = 0; i < nPts; i += step) {
      const off = i * 7;
      const t = s[off]!;
      if (t < simTimeSec) continue;
      const scE = toEarthBci({
        bodyId: seg.bodyId,
        epochSec: t,
        r: [s[off + 1]!, s[off + 2]!, s[off + 3]!],
      });
      const look = computeStationLookAngles(stationToPredict, scE, t, systemId);
      if (look.inView) {
        if (!inPass) {
          inPass = true;
          aosEpoch = t;
          maxEl = look.elevationDeg;
        } else if (look.elevationDeg > maxEl) {
          maxEl = look.elevationDeg;
        }
      } else if (inPass) {
        inPass = false;
        upcomingPasses.push({
          stationName: stationToPredict.shortName,
          aosEpochSec: aosEpoch,
          losEpochSec: t,
          maxElevationDeg: maxEl,
          durationSec: Math.max(0, t - aosEpoch),
        });
        if (upcomingPasses.length >= 4) break;
      }
      lastT = t;
    }
    if (upcomingPasses.length >= 4) break;
  }

  if (inPass && upcomingPasses.length < 4 && lastT > aosEpoch) {
    upcomingPasses.push({
      stationName: stationToPredict.shortName,
      aosEpochSec: aosEpoch,
      losEpochSec: lastT,
      maxElevationDeg: maxEl,
      durationSec: lastT - aosEpoch,
    });
  }

  return {
    mode,
    activeLook,
    allDsnLooks,
    upcomingPasses,
  };
}
