import { describe, expect, it } from 'vitest';
import { CELESTIAL_BODIES, DEG_TO_RAD, RAD_TO_DEG } from '../constants/bodies';
import { elementsToStateVector, stateVectorToElements } from '../kepler/coe';
import { isTleStale, parseTleText } from '../validation/tleParser';
import { propagateSgp4TemeMinutes } from '../propagators/sgp4Adapter';
import {
  computeAnalyticalJ2Rates,
  propagateJ2State,
  sampleJ2Trajectory,
} from '../propagators/j2';
import { distance } from '../math/vec3';

const EARTH = CELESTIAL_BODIES.earth;

describe('M4a Physics V&V Benchmarks: Vallado SGP4 TEME & J2 Secular Precession', () => {
  it('matches Vallado Revisiting Spacetrack Report #3 SGP4 Benchmark (Vanguard 1 #00005) in TEME (< 10 m)', () => {
    // Official Vallado (2006) Test Case #00005:
    const tle = {
      name: 'VANGUARD 1',
      line1: '1 00005U 58002B   00179.78495062  .00000023  00000-0  28098-4 0  4753',
      line2: '2 00005  34.2682 348.7242 1859667 331.7664  19.3264 10.82419157413667',
    };

    const parsed = parseTleText(`${tle.name}\n${tle.line1}\n${tle.line2}`);
    expect(parsed.ok).toBe(true);

    // Published Vallado (2006) TEME reference positions (km) & velocities (km/s):
    const refCases: { tsinceMin: number; rKm: [number, number, number]; vKms: [number, number, number] }[] = [
      {
        tsinceMin: 0.0,
        rKm: [7022.46529266, -1400.08296755, 0.03995155],
        vKms: [1.893841015, 6.405893759, 4.53480725],
      },
      {
        tsinceMin: 360.0,
        rKm: [-7154.03120202, -3783.17682504, -3536.19412294],
        vKms: [4.741887409, -4.151817765, -2.093935425],
      },
      {
        tsinceMin: 720.0,
        rKm: [-7134.59340119, 6531.68641334, 3260.27186483],
        vKms: [-4.113793027, -2.911922039, -2.557327851],
      },
      {
        tsinceMin: 1080.0,
        rKm: [5568.53901181, 4492.06992591, 3863.87641983],
        vKms: [-4.209106476, 5.159719888, 2.74485298],
      },
      {
        tsinceMin: 1440.0,
        rKm: [-938.55923943, -6268.18748831, -4294.02924751],
        vKms: [7.536105209, -0.427127707, 0.989878079],
      },
    ];

    for (const ref of refCases) {
      const actual = propagateSgp4TemeMinutes(tle, ref.tsinceMin);
      const refRMeters: [number, number, number] = [
        ref.rKm[0] * 1000,
        ref.rKm[1] * 1000,
        ref.rKm[2] * 1000,
      ];
      const errMeters = distance(actual.r, refRMeters);
      expect(errMeters).toBeLessThan(10); // Phase 1.5 §6.1 strict < 10 m TEME tolerance
    }
  });

  it('rejects malformed TLE checksums, catalog mismatches, and flags stale TLE > 14 days', () => {
    // Corrupt last checksum digit of line 1
    const badCheck = parseTleText(
      'ISS\n1 25544U 98067A   24330.51412037  .00016717  00000-0  29980-3 0  9999\n2 25544  51.6400 247.4627 0006703 130.5360 325.0288 15.49815350483750'
    );
    expect(badCheck.ok).toBe(false);
    if (!badCheck.ok) expect(badCheck.error.code).toBe('TLE_CHECKSUM_LINE1');

    // Catalog number mismatch (both checksums valid!)
    const badCat = parseTleText(
      '1 25544U 98067A   24330.51412037  .00016717  00000-0  29980-3 0  9998\n2 25545  51.6400 247.4627 0006703 130.5360 325.0288 15.49815350483751'
    );
    expect(badCat.ok).toBe(false);
    if (!badCat.ok) expect(badCat.error.code).toBe('TLE_CATALOG_MISMATCH');

    expect(isTleStale(0, 15 * 86_400)).toBe(true);
    expect(isTleStale(0, 5 * 86_400)).toBe(false);
  });

  it('matches analytical J2 secular nodal drift (Sun-Synchronous +0.9856 deg/day & LEO) within < 0.5%', () => {
    // 1. Sun-Synchronous Orbit: 700 km circular, i = 98.19 deg -> Omega_dot ~= +0.9856 deg/day
    const ssoInit = elementsToStateVector(
      {
        semiMajorAxis: EARTH.radius + 700_000,
        eccentricity: 0.0001,
        inclination: 98.19 * DEG_TO_RAD,
        raan: 40 * DEG_TO_RAD,
        argPeriapsis: 0,
        trueAnomaly: 0,
      },
      EARTH.mu,
      0,
      'earth'
    );
    const ssoCoe0 = stateVectorToElements(ssoInit, EARTH.mu);
    const analyticalSso = computeAnalyticalJ2Rates(ssoCoe0, EARTH)!;
    expect(analyticalSso.raanDotDegPerDay).toBeGreaterThan(0.97);
    expect(analyticalSso.raanDotDegPerDay).toBeLessThan(1.0);

    // Propagate 10 full orbits via Dormand-Prince RK45 under J2
    const duration10 = 10 * ssoCoe0.periodSec!;
    const after10 = propagateJ2State(ssoInit, duration10, EARTH);
    const ssoCoe10 = stateVectorToElements(after10, EARTH.mu);

    const simDeltaRaanRad = ssoCoe10.raan - ssoCoe0.raan;
    const expectedDeltaRaanRad = analyticalSso.raanDotRadPerSec * duration10;
    const relErr = Math.abs(simDeltaRaanRad - expectedDeltaRaanRad) / Math.abs(expectedDeltaRaanRad);
    expect(relErr).toBeLessThan(0.005); // Phase 1.5 §6.1 strict < 0.5% agreement!

    // 2. Molniya critical inclination (63.435 deg) -> analytical apsidal drift ~= 0
    const molniya = elementsToStateVector(
      {
        semiMajorAxis: 26_554_000,
        eccentricity: 0.722,
        inclination: 63.4349488 * DEG_TO_RAD,
        raan: 0,
        argPeriapsis: 270 * DEG_TO_RAD,
        trueAnomaly: 0,
      },
      EARTH.mu,
      0,
      'earth'
    );
    const molRates = computeAnalyticalJ2Rates(stateVectorToElements(molniya, EARTH.mu), EARTH)!;
    expect(Math.abs(molRates.argpDotDegPerDay)).toBeLessThan(0.01);

    // 3. Prograde inclined LEO (45 deg) precesses WESTWARD (negative raanDot)
    const leo45 = elementsToStateVector(
      {
        semiMajorAxis: EARTH.radius + 600_000,
        eccentricity: 0.05,
        inclination: 45 * DEG_TO_RAD,
        raan: 120 * DEG_TO_RAD,
        argPeriapsis: 30 * DEG_TO_RAD,
        trueAnomaly: 0,
      },
      EARTH.mu,
      0,
      'earth'
    );
    const leo0 = stateVectorToElements(leo45, EARTH.mu);
    const leoAnalytical = computeAnalyticalJ2Rates(leo0, EARTH)!;
    expect(leoAnalytical.raanDotDegPerDay).toBeLessThan(-4);

    const leoAfter = propagateJ2State(leo45, 10 * leo0.periodSec!, EARTH);
    const leo10 = stateVectorToElements(leoAfter, EARTH.mu);
    const simDriftDeg = (leo10.raan - leo0.raan) * RAD_TO_DEG;
    const expDriftDeg = (leoAnalytical.raanDotRadPerSec * 10 * leo0.periodSec!) * RAD_TO_DEG;
    expect(Math.abs(simDriftDeg - expDriftDeg) / Math.abs(expDriftDeg)).toBeLessThan(0.005);
  });

  it('respects RK45 step budget cap cleanly without hanging', () => {
    const init = elementsToStateVector(
      { semiMajorAxis: EARTH.radius + 500_000, eccentricity: 0.01, inclination: 0.5, raan: 0, argPeriapsis: 0, trueAnomaly: 0 },
      EARTH.mu,
      0,
      'earth'
    );
    const seg = sampleJ2Trajectory(init, EARTH, 100 * 86_400, { maxSteps: 150 });
    expect(seg.truncatedReason).toBe('step_budget');
    expect(seg.samples.length).toBeGreaterThanOrEqual(14);
  });
});
