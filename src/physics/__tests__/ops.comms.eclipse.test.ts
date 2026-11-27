import { describe, expect, it } from 'vitest';
import {
  computeStationLookAngles,
  DSN_AUTO_STATION_ID,
  evaluateStationTracking,
  getGroundStationById,
  latLonToBcf,
  SPEED_OF_LIGHT_MPS,
} from '../ops/groundStations';
import {
  computeEclipseAnalysis,
  evaluatePointEclipse,
  getSunDirectionEarthBci,
  isInCylindricalShadow,
} from '../ops/eclipse';
import { CELESTIAL_BODIES } from '../constants/bodies';
import { bcfToBci } from '../frames/transforms';
import { keplerianPropagator } from '../propagators/keplerian';
import { getBodyStateInSystemRoot } from '../ephemeris/analytical';
import { add, norm, scale } from '../math/vec3';

const EARTH = CELESTIAL_BODIES.earth;
const MOON = CELESTIAL_BODIES.moon;

describe('LEO & Lunar Mission Ops: Ground Stations, DSN Tracking, Lunar Occultation & Umbra Eclipse', () => {
  it('computes exact 90 deg zenith elevation directly overhead Cape Canaveral and negative elevation on opposite side of Earth', () => {
    const ksc = getGroundStationById('ksc')!;
    const epochSec = 3600;
    const stBcf = latLonToBcf(ksc.latDeg, ksc.lonDeg, EARTH.radius);
    const scOverheadBcf = scale(stBcf, (EARTH.radius + 420_000) / EARTH.radius);
    const scOverheadBci = bcfToBci(scOverheadBcf, EARTH, epochSec);

    const lookUp = computeStationLookAngles(ksc, scOverheadBci, epochSec, 'earth_only');
    expect(lookUp.elevationDeg).toBeCloseTo(90, 5);
    expect(lookUp.slantRangeMeters).toBeCloseTo(420_000, 1);
    expect(lookUp.inView).toBe(true);
    expect(lookUp.oneWayLightTimeSec).toBeCloseTo(420_000 / SPEED_OF_LIGHT_MPS, 9);

    // Antipodal satellite on opposite side of Earth must be strictly below horizon
    const scOppositeBci = scale(scOverheadBci, -1);
    const lookDown = computeStationLookAngles(ksc, scOppositeBci, epochSec, 'earth_only');
    expect(lookDown.elevationDeg).toBeLessThan(-80);
    expect(lookDown.inView).toBe(false);
  });

  it('detects NASA DSN Auto continuous lunar coverage (~1.28 s light time) AND detects Lunar Occultation blackout behind Moon', () => {
    const epochSec = 0;
    const moonPos = getBodyStateInSystemRoot('moon', epochSec, 'earth_moon').r;
    const moonDir = scale(moonPos, 1 / norm(moonPos));

    // Spacecraft on Earth-facing near side of Moon (500 km above near surface) -> visible to at least one DSN dish!
    const nearSidePos = add(moonPos, scale(moonDir, -(MOON.radius + 500_000)));
    const nearState = {
      epochSec,
      bodyId: 'earth' as const,
      r: nearSidePos,
      v: [0, 1000, 0] as const,
    };
    const dsnNear = evaluateStationTracking(
      DSN_AUTO_STATION_ID,
      nearState,
      [],
      'earth_moon',
      epochSec
    );
    expect(dsnNear).not.toBeNull();
    expect(dsnNear!.activeLook.isLunarOcculted).toBe(false);
    expect(dsnNear!.activeLook.oneWayLightTimeSec).toBeGreaterThan(1.1);
    expect(dsnNear!.activeLook.oneWayLightTimeSec).toBeLessThan(1.5);

    // Spacecraft directly behind far side of Moon (111 km Apollo 8 perilune!) -> Lunar Occultation blackout!
    const farSidePos = add(moonPos, scale(moonDir, MOON.radius + 111_000));
    const farState = {
      epochSec,
      bodyId: 'earth' as const,
      r: farSidePos,
      v: [0, 1000, 0] as const,
    };
    const dsnFar = evaluateStationTracking(
      DSN_AUTO_STATION_ID,
      farState,
      [],
      'earth_moon',
      epochSec
    );
    expect(dsnFar).not.toBeNull();
    expect(dsnFar!.activeLook.isLunarOcculted).toBe(true);
    expect(dsnFar!.activeLook.inView).toBe(false);
  });

  it('computes accurate cylindrical Earth & Moon Umbra eclipse status and LEO sunlit fraction (~60-65%)', () => {
    const sunDir = getSunDirectionEarthBci(0);
    expect(norm(sunDir)).toBeCloseTo(1, 12);

    // Point directly behind Earth on anti-solar axis -> Earth Umbra
    const behindEarth = scale(sunDir, -(EARTH.radius + 500_000));
    expect(isInCylindricalShadow(behindEarth, sunDir, EARTH.radius)).toBe(true);
    expect(evaluatePointEclipse(behindEarth, 0, 'earth_only').status).toBe('umbra_earth');

    // Point on sunlit side -> Sunlit
    const sunSide = scale(sunDir, EARTH.radius + 500_000);
    expect(evaluatePointEclipse(sunSide, 0, 'earth_only').status).toBe('sunlit');

    // Equatorial 420 km LEO orbit should spend ~35% of its orbit in Earth's shadow (~60-70% sunlit)
    const rLeo = EARTH.radius + 420_000;
    const vLeo = Math.sqrt(EARTH.mu / rLeo);
    const leoState = {
      epochSec: 0,
      bodyId: 'earth' as const,
      r: [rLeo, 0, 0] as const,
      v: [0, vLeo, 0] as const,
    };
    const seg = keplerianPropagator.sampleTrajectory(leoState, EARTH);
    const analysis = computeEclipseAnalysis(leoState, seg, 'earth_only')!;
    expect(analysis.sunlitFraction).toBeGreaterThan(0.55);
    expect(analysis.sunlitFraction).toBeLessThan(0.72);
    expect(analysis.eclipseDurationSec).toBeGreaterThan(1500);
    expect(analysis.eclipseDurationSec).toBeLessThan(2600);

    // Point directly behind Moon on anti-solar axis -> Lunar Umbra
    const moonPos = getBodyStateInSystemRoot('moon', 0, 'earth_moon').r;
    const behindMoon = add(moonPos, scale(sunDir, -(MOON.radius + 200_000)));
    expect(evaluatePointEclipse(behindMoon, 0, 'earth_moon').status).toBe('umbra_moon');
  });
});
