import { describe, expect, it } from 'vitest';
import { CELESTIAL_BODIES, DEG_TO_RAD } from '../constants/bodies';
import {
  clampTrueAnomalyForConic,
  editSingleOrbitalElement,
  elementsToStateVector,
  stateVectorToElements,
} from '../kepler/coe';
import { propagateUniversal, timeSincePeriapsis } from '../kepler/universal';
import { sampleKeplerTrajectory } from '../kepler/sampler';
import { detectKeplerEvents } from '../events/detector';
import { bciToBcf, bcfToGeocentricLatLonAlt } from '../frames/transforms';
import { distance, norm } from '../math/vec3';
import { assertFiniteState, PhysicsIntegrityError } from '../validation/sanitize';
import type { StateVector } from '../types';

const EARTH = CELESTIAL_BODIES.earth;
const MU_EARTH_CURTIS = 3.986e14; // Curtis textbook rounded mu = 398,600 km^3/s^2

describe('Physics V&V Benchmark Suite (Curtis & Analytical Solutions)', () => {
  it('matches Curtis Example 4.3: State Vector -> Classical Orbital Elements', () => {
    // Curtis, Orbital Mechanics for Engineering Students, Example 4.3:
    // r = [-6045, -3490, 2500] km, v = [-3.457, 6.618, 2.533] km/s
    const state: StateVector = {
      epochSec: 0,
      bodyId: 'earth',
      r: [-6_045_000, -3_490_000, 2_500_000],
      v: [-3_457, 6_618, 2_533],
    };
    const coe = stateVectorToElements(state, MU_EARTH_CURTIS);

    // Textbook reference values:
    // h = 58,311 km^2/s, i = 153.2 deg, RAAN = 255.3 deg, e = 0.1712, argp = 20.07 deg, nu = 28.45 deg, a = 8788 km
    expect(coe.specificAngMom / 1e6).toBeCloseTo(58311.7, 0);
    expect(coe.inclination / DEG_TO_RAD).toBeCloseTo(153.25, 1);
    expect(coe.raan / DEG_TO_RAD).toBeCloseTo(255.28, 1);
    expect(coe.eccentricity).toBeCloseTo(0.17121, 4);
    expect(coe.argPeriapsis / DEG_TO_RAD).toBeCloseTo(20.07, 1);
    expect(coe.trueAnomaly / DEG_TO_RAD).toBeCloseTo(28.45, 1);
    expect(coe.semiMajorAxis / 1e3).toBeCloseTo(8788.1, 0);
  });

  it('matches Curtis Example 4.7: Classical Orbital Elements -> State Vector', () => {
    // Curtis Example 4.7:
    // h = 80,000 km^2/s, e = 1.4, i = 30 deg, RAAN = 40 deg, argp = 60 deg, nu = 30 deg
    // p = h^2 / mu = (8e10)^2 / 3.986e14 = 16,056,196.6884 m => rp = p / (1 + e)
    const h = 80_000e6; // m^2/s
    const e = 1.4;
    const p = (h * h) / MU_EARTH_CURTIS;
    const rp = p / (1 + e);

    const state = elementsToStateVector(
      {
        periapsisRadius: rp,
        eccentricity: e,
        inclination: 30 * DEG_TO_RAD,
        raan: 40 * DEG_TO_RAD,
        argPeriapsis: 60 * DEG_TO_RAD,
        trueAnomaly: 30 * DEG_TO_RAD,
      },
      MU_EARTH_CURTIS,
      0,
      'earth'
    );

    // Textbook reference (km & km/s):
    // r = [-4039.9, 4814.56, 3628.62] km
    // v = [-10.386, -4.77192, 1.74388] km/s
    expect(state.r[0] / 1e3).toBeCloseTo(-4039.9, 0);
    expect(state.r[1] / 1e3).toBeCloseTo(4814.56, 0);
    expect(state.r[2] / 1e3).toBeCloseTo(3628.62, 0);
    expect(state.v[0] / 1e3).toBeCloseTo(-10.386, 2);
    expect(state.v[1] / 1e3).toBeCloseTo(-4.7719, 2);
    expect(state.v[2] / 1e3).toBeCloseTo(1.7439, 2);

    // Hyperbolic semi-major axis MUST be strictly negative
    const back = stateVectorToElements(state, MU_EARTH_CURTIS);
    expect(back.conicType).toBe('hyperbolic');
    expect(back.semiMajorAxis).toBeLessThan(0);
    expect(back.vInfinity).toBeGreaterThan(0);
  });

  it('passes COE <-> RV round-trip (< 1e-6 m, < 1e-9 m/s) across 100 diverse & degenerate orbits', () => {
    const cases = [
      // Circular equatorial prograde
      { rp: 7_000_000, e: 0, i: 0, raan: 0.4, argp: 0.7, nu: 1.2 },
      // Circular equatorial retrograde
      { rp: 7_500_000, e: 0, i: Math.PI, raan: 1.1, argp: 0.2, nu: 2.5 },
      // Near-circular inclined
      { rp: 8_000_000, e: 1e-8, i: 51.6 * DEG_TO_RAD, raan: 1.5, argp: 2.1, nu: 0.8 },
      // Equatorial eccentric
      { rp: 7_000_000, e: 0.45, i: 0, raan: 0.5, argp: 1.7, nu: 4.1 },
      // Polar Molniya-like
      { rp: 7_200_000, e: 0.72, i: 63.4 * DEG_TO_RAD, raan: 2.3, argp: 4.71, nu: 2.1 },
      // Exact parabolic (e = 1)
      { rp: 7_500_000, e: 1.0, i: 42 * DEG_TO_RAD, raan: 0.9, argp: 1.3, nu: 0.9 },
      // Hyperbolic escape (e = 2.5)
      { rp: 7_000_000, e: 2.5, i: 120 * DEG_TO_RAD, raan: 5.1, argp: 0.4, nu: -0.8 },
    ];

    // Add deterministic pseudo-random cases up to 100 total
    let seed = 42;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 0xffffffff;
    };
    while (cases.length < 100) {
      const e = rand() < 0.75 ? rand() * 0.92 : 1.05 + rand() * 2.5;
      const maxNu = e < 1 ? 2 * Math.PI : Math.acos(-1 / e) * 0.8;
      const nu = e < 1 ? rand() * 2 * Math.PI : (rand() * 2 - 1) * maxNu;
      cases.push({
        rp: 6_600_000 + rand() * 35_000_000,
        e,
        i: rand() * Math.PI,
        raan: rand() * 2 * Math.PI,
        argp: rand() * 2 * Math.PI,
        nu,
      });
    }

    for (const c of cases) {
      const st = elementsToStateVector(
        {
          periapsisRadius: c.rp,
          eccentricity: c.e,
          inclination: c.i,
          raan: c.raan,
          argPeriapsis: c.argp,
          trueAnomaly: c.nu,
        },
        EARTH.mu,
        0,
        'earth'
      );
      const coe = stateVectorToElements(st, EARTH.mu, { raan: c.raan, argPeriapsis: c.argp });
      const back = elementsToStateVector(
        {
          periapsisRadius: coe.periapsisRadius,
          eccentricity: coe.eccentricity,
          inclination: coe.inclination,
          raan: coe.raan,
          argPeriapsis: coe.argPeriapsis,
          trueAnomaly: coe.trueAnomaly,
        },
        EARTH.mu,
        0,
        'earth'
      );

      expect(distance(st.r, back.r)).toBeLessThan(1e-6);
      expect(distance(st.v, back.v)).toBeLessThan(1e-9);
    }
  });

  it('matches Curtis Example 3.7: Universal Variable Kepler Propagation', () => {
    // Curtis Example 3.7:
    // r0 = [7000, -12124, 0] km, v0 = [2.6679, 4.6210, 0] km/s, dt = 3600 s
    // Reference: r = [-3297.77, 7413.40, 0] km, v = [-8.29760, -0.96404, 0] km/s
    const initial: StateVector = {
      epochSec: 0,
      bodyId: 'earth',
      r: [7_000_000, -12_124_000, 0],
      v: [2_667.9, 4_621.0, 0],
    };

    const next = propagateUniversal(initial, 3600, MU_EARTH_CURTIS);

    expect(next.r[0] / 1e3).toBeCloseTo(-3297.77, 1);
    expect(next.r[1] / 1e3).toBeCloseTo(7413.4, 1);
    expect(next.r[2]).toBeCloseTo(0, 6);
    expect(next.v[0] / 1e3).toBeCloseTo(-8.2976, 3);
    expect(next.v[1] / 1e3).toBeCloseTo(-0.96404, 3);

    // Exact backward propagation returns to initial state
    const back = propagateUniversal(next, -3600, MU_EARTH_CURTIS);
    expect(distance(back.r, initial.r)).toBeLessThan(1e-5);
    expect(distance(back.v, initial.v)).toBeLessThan(1e-8);
  });

  it('conserves energy & angular momentum (< 1e-11 rel error) over 100 orbits', () => {
    const initial = elementsToStateVector(
      {
        semiMajorAxis: 15_000_000,
        eccentricity: 0.42,
        inclination: 35 * DEG_TO_RAD,
        raan: 1.0,
        argPeriapsis: 2.0,
        trueAnomaly: 0.5,
      },
      EARTH.mu,
      0,
      'earth'
    );
    const coe0 = stateVectorToElements(initial, EARTH.mu);
    const period = coe0.periodSec!;

    const after100 = propagateUniversal(initial, 100 * period + 1234.5, EARTH.mu);
    const coe1 = stateVectorToElements(after100, EARTH.mu);

    expect(Math.abs(coe1.specificEnergy - coe0.specificEnergy) / Math.abs(coe0.specificEnergy)).toBeLessThan(1e-11);
    expect(Math.abs(coe1.specificAngMom - coe0.specificAngMom) / coe0.specificAngMom).toBeLessThan(1e-11);

    // Exact 100 full periods returns to initial state
    const exact100 = propagateUniversal(initial, 100 * period, EARTH.mu);
    expect(distance(exact100.r, initial.r)).toBeLessThan(1e-4);
    expect(distance(exact100.v, initial.v)).toBeLessThan(1e-7);
  });

  it('handles parabolic & near-parabolic continuity (e = 0.999999, 1.0, 1.000001) without NaN', () => {
    const rp = 7_500_000;
    const eccentricities = [0.999999, 1.0, 1.000001];
    const results: StateVector[] = [];

    for (const e of eccentricities) {
      const init = elementsToStateVector(
        { periapsisRadius: rp, eccentricity: e, inclination: 0.3, raan: 0.2, argPeriapsis: 0.5, trueAnomaly: 0 },
        EARTH.mu,
        0,
        'earth'
      );
      const prop = propagateUniversal(init, 1800, EARTH.mu);
      results.push(prop);

      // Verify Barker's analytical equation at e = 1.0
      if (e === 1.0) {
        const coe = stateVectorToElements(prop, EARTH.mu);
        const tBarker = timeSincePeriapsis(1.0, coe.semiLatusRectum, coe.trueAnomaly, EARTH.mu);
        expect(Math.abs(tBarker - 1800)).toBeLessThan(1e-4);
      }

      // Sampler must produce strictly finite vertices inside Hyperbolic Render Horizon
      const seg = sampleKeplerTrajectory(init, EARTH);
      for (let i = 0; i < seg.samples.length; i++) {
        expect(Number.isFinite(seg.samples[i])).toBe(true);
      }
    }

    // Smooth continuity across e = 1
    expect(distance(results[0]!.r, results[1]!.r)).toBeLessThan(500);
    expect(distance(results[1]!.r, results[2]!.r)).toBeLessThan(500);
  });

  it('safely clamps nu when dragging e -> 1.5 while spacecraft sits at apoapsis (nu = 180 deg)', () => {
    const atApoapsis = elementsToStateVector(
      {
        semiMajorAxis: 12_000_000,
        eccentricity: 0.4,
        inclination: 20 * DEG_TO_RAD,
        raan: 0.5,
        argPeriapsis: 0.5,
        trueAnomaly: Math.PI, // Apoapsis!
      },
      EARTH.mu,
      0,
      'earth'
    );

    const edited = editSingleOrbitalElement(
      atApoapsis,
      { raan: 0.5, argPeriapsis: 0.5 },
      'e',
      1.5,
      EARTH.mu,
      EARTH.radius,
      EARTH.soiRadius
    );

    expect(edited.nuWasClamped).toBe(true);
    const coe = stateVectorToElements(edited.state, EARTH.mu);
    expect(coe.conicType).toBe('hyperbolic');
    expect(coe.semiMajorAxis).toBeLessThan(0);
    expect(norm(edited.state.r)).toBeGreaterThan(EARTH.radius);
    expect(Math.abs(coe.trueAnomaly)).toBeLessThan(Math.acos(-1 / 1.5));

    // Direct clamp utility check
    const clamped = clampTrueAnomalyForConic(Math.PI, 1.5, 7_200_000, 1e9);
    expect(clamped.wasClamped).toBe(true);
  });

  it('detects sub-orbital impact and analytical GEO stationary longitude (< 1e-4 deg over 24h)', () => {
    // Impact orbit: rp = 5,000 km < R_earth
    const subOrbital = elementsToStateVector(
      {
        periapsisRadius: 5_000_000,
        eccentricity: 0.5,
        inclination: 0.2,
        raan: 0,
        argPeriapsis: 0,
        trueAnomaly: Math.PI, // starting at apoapsis (15,000 km)
      },
      EARTH.mu,
      0,
      'earth'
    );
    const coeSub = stateVectorToElements(subOrbital, EARTH.mu);
    const events = detectKeplerEvents(subOrbital, coeSub, EARTH);
    const impact = events.find((ev) => ev.kind === 'impact');
    expect(impact).toBeDefined();
    expect(Math.abs(norm(impact!.r) - EARTH.radius)).toBeLessThan(1e-3);

    // Geostationary orbit: a = (mu / omega^2)^(1/3), e = 0, i = 0
    const aGeo = Math.cbrt(EARTH.mu / (EARTH.rotationRate * EARTH.rotationRate));
    const geo0 = elementsToStateVector(
      { semiMajorAxis: aGeo, eccentricity: 0, inclination: 0, raan: 0, argPeriapsis: 0, trueAnomaly: 0 },
      EARTH.mu,
      0,
      'earth'
    );
    const ll0 = bcfToGeocentricLatLonAlt(bciToBcf(geo0.r, EARTH, 0), EARTH);
    const geo24h = propagateUniversal(geo0, 86_400, EARTH.mu);
    const ll24 = bcfToGeocentricLatLonAlt(bciToBcf(geo24h.r, EARTH, 86_400), EARTH);

    expect(Math.abs(ll24.lonRad - ll0.lonRad) / DEG_TO_RAD).toBeLessThan(1e-4);
    expect(Math.abs(ll24.latRad) / DEG_TO_RAD).toBeLessThan(1e-6);
  });

  it('keeps RAAN and Argument of Periapsis stably at 0 (never flickering to 360 deg) during propagation', () => {
    const init = elementsToStateVector(
      {
        semiMajorAxis: 14_000_000,
        eccentricity: 0.4,
        inclination: 15 * DEG_TO_RAD,
        raan: 0,
        argPeriapsis: 0,
        trueAnomaly: 0.4,
      },
      EARTH.mu,
      0,
      'earth'
    );
    const period = stateVectorToElements(init, EARTH.mu).periodSec!;
    for (let k = 0; k < 200; k++) {
      const st = propagateUniversal(init, (k / 200) * period, EARTH.mu);
      const coe = stateVectorToElements(st, EARTH.mu);
      expect(coe.raan).toBeLessThan(1e-6);
      expect(coe.argPeriapsis).toBeLessThan(1e-6);
    }
  });

  it('rejects NaN, Infinity, and invalid (a > 0, e > 1) via PhysicsIntegrityError', () => {
    expect(() =>
      assertFiniteState({ epochSec: 0, bodyId: 'earth', r: [Number.NaN, 0, 0], v: [0, 7500, 0] })
    ).toThrow(PhysicsIntegrityError);

    expect(() =>
      elementsToStateVector(
        { semiMajorAxis: 10_000_000, eccentricity: 1.5, inclination: 0, raan: 0, argPeriapsis: 0, trueAnomaly: 0 },
        EARTH.mu,
        0,
        'earth'
      )
    ).toThrow(PhysicsIntegrityError);
  });
});
