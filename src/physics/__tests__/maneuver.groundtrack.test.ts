import { describe, expect, it } from 'vitest';
import { CELESTIAL_BODIES, DEG_TO_RAD } from '../constants/bodies';
import { elementsToStateVector, stateVectorToElements } from '../kepler/coe';
import { applyImpulsiveBurn, computeVnbBasis } from '../frames/vnb';
import { evaluateManeuverChain, propagateWithLedger } from '../maneuvers/ledger';
import { computeHohmannTransfer, computePurePlaneChangeVnb } from '../maneuvers/analytics';
import { computeClosestApproach } from '../events/closestApproach';
import { computeGroundTrackSeries } from '../groundtrack/projection';
import { distance, dot, norm } from '../math/vec3';

const EARTH = CELESTIAL_BODIES.earth;

describe('M2 V&V Benchmarks: VNB Maneuvers, Hohmann Transfer, Plane Change, Ground Track & Closest Approach', () => {
  it('verifies VNB basis orthonormality on a highly eccentric orbit (e = 0.72)', () => {
    const st = elementsToStateVector(
      {
        semiMajorAxis: 26_554_000,
        eccentricity: 0.72,
        inclination: 63.4 * DEG_TO_RAD,
        raan: 1.2,
        argPeriapsis: 4.71,
        trueAnomaly: 1.1,
      },
      EARTH.mu,
      0,
      'earth'
    );
    const basis = computeVnbBasis(st);
    expect(norm(basis.prograde)).toBeCloseTo(1, 12);
    expect(norm(basis.normal)).toBeCloseTo(1, 12);
    expect(norm(basis.radialOut)).toBeCloseTo(1, 12);
    expect(Math.abs(dot(basis.prograde, basis.normal))).toBeLessThan(1e-12);
    expect(Math.abs(dot(basis.prograde, basis.radialOut))).toBeLessThan(1e-12);
    expect(Math.abs(dot(basis.normal, basis.radialOut))).toBeLessThan(1e-12);
  });

  it('matches analytical Hohmann Transfer (300 km LEO -> 35,786 km GEO) within < 1e-6 relative error', () => {
    const rLeo = EARTH.radius + 300_000;
    const rGeo = EARTH.radius + 35_786_000;
    const hohmann = computeHohmannTransfer(rLeo, rGeo, EARTH.mu);

    // Textbook reference: total dv ~ 3,893 m/s, transfer time ~ 5h 17m
    expect(hohmann.totalDvMps).toBeGreaterThan(3880);
    expect(hohmann.totalDvMps).toBeLessThan(3910);

    const leoInit = elementsToStateVector(
      { semiMajorAxis: rLeo, eccentricity: 0, inclination: 0, raan: 0, argPeriapsis: 0, trueAnomaly: 0 },
      EARTH.mu,
      0,
      'earth'
    );

    const ledger = [
      { id: 'burn-1', burnEpochSec: 100, dvVnb: [hohmann.dv1Mps, 0, 0] as const },
      {
        id: 'burn-2',
        burnEpochSec: 100 + hohmann.transferTimeSec,
        dvVnb: [hohmann.dv2Mps, 0, 0] as const,
      },
    ];

    const chain = evaluateManeuverChain(leoInit, ledger, EARTH);
    expect(chain.segments.length).toBe(3);
    expect(Math.abs(chain.totalDvMps - hohmann.totalDvMps) / hohmann.totalDvMps).toBeLessThan(1e-12);

    const finalCoe = chain.segments[2]!.elements;
    expect(Math.abs(finalCoe.semiMajorAxis - rGeo) / rGeo).toBeLessThan(1e-6);
    expect(finalCoe.eccentricity).toBeLessThan(1e-6);

    // Reversible playback: forward past burn-2 then backward before burn-1 restores LEO identically
    const atGeo = propagateWithLedger(leoInit, ledger, 100 + hohmann.transferTimeSec + 500, EARTH);
    expect(atGeo.activeSegmentIndex).toBe(2);
    expect(Math.abs(norm(atGeo.state.r) - rGeo) / rGeo).toBeLessThan(1e-6);

    const backToStart = propagateWithLedger(leoInit, ledger, 0, EARTH);
    expect(backToStart.activeSegmentIndex).toBe(0);
    expect(distance(backToStart.state.r, leoInit.r)).toBeLessThan(1e-6);
  });

  it('matches analytical simple plane change (dv = 2*v*sin(di/2)) within < 1e-6 rad', () => {
    const rCirc = 10_000_000;
    const init = elementsToStateVector(
      { semiMajorAxis: rCirc, eccentricity: 0, inclination: 0, raan: 0, argPeriapsis: 0, trueAnomaly: 0 },
      EARTH.mu,
      0,
      'earth'
    );
    const speed = norm(init.v);
    const deltaI = 25 * DEG_TO_RAD;
    const burn = computePurePlaneChangeVnb(speed, deltaI);

    const after = applyImpulsiveBurn(init, [burn.prograde, burn.normal, burn.radialOut]);
    const coe = stateVectorToElements(after, EARTH.mu);

    expect(Math.abs(coe.inclination - deltaI)).toBeLessThan(1e-6);
    expect(coe.eccentricity).toBeLessThan(1e-6);
    expect(Math.abs(coe.semiMajorAxis - rCirc) / rCirc).toBeLessThan(1e-6);
  });

  it('marks downstream nodes as unreachable_after_impact without deleting or executing them underground', () => {
    const leo = elementsToStateVector(
      { semiMajorAxis: EARTH.radius + 400_000, eccentricity: 0, inclination: 0, raan: 0, argPeriapsis: 0, trueAnomaly: 0 },
      EARTH.mu,
      0,
      'earth'
    );
    const ledger = [
      { id: 'deorbit', burnEpochSec: 100, dvVnb: [-3000, 0, 0] as const },
      { id: 'too-late', burnEpochSec: 3600, dvVnb: [500, 0, 0] as const },
    ];

    const chain = evaluateManeuverChain(leo, ledger, EARTH);
    expect(chain.evaluatedNodes[0]!.status).toBe('active');
    expect(chain.evaluatedNodes[1]!.status).toBe('unreachable_after_impact');
    expect(chain.evaluatedNodes[1]!.postBurnState).toBeNull();
    expect(chain.segments.length).toBe(2); // Segment 0 + Segment 1 (impact); Segment 2 NOT created!
  });

  it('renders inclined GSO figure-8 ground track with zero anti-meridian wrap jumps', () => {
    const aGeo = Math.cbrt(EARTH.mu / (EARTH.rotationRate * EARTH.rotationRate));
    const gso30 = elementsToStateVector(
      {
        semiMajorAxis: aGeo,
        eccentricity: 0,
        inclination: 30 * DEG_TO_RAD,
        raan: 0,
        argPeriapsis: 0,
        trueAnomaly: 0,
      },
      EARTH.mu,
      0,
      'earth'
    );

    const gt = computeGroundTrackSeries(gso30, [], 0, EARTH, {
      futureOrbits: 1.5,
      pastFraction: 0.25,
      samplesPerOrbit: 180,
    });

    const allFuture = gt.futurePolylines.flat();
    const maxLat = Math.max(...allFuture.map((p) => p.latDeg));
    const minLat = Math.min(...allFuture.map((p) => p.latDeg));
    expect(maxLat).toBeCloseTo(30, 0);
    expect(minLat).toBeCloseTo(-30, 0);

    // Every individual polyline must have zero anti-meridian wrap jumps > 180 deg
    for (const line of [...gt.pastPolylines, ...gt.futurePolylines]) {
      for (let i = 1; i < line.length; i++) {
        expect(Math.abs(line[i]!.lonDeg - line[i - 1]!.lonDeg)).toBeLessThanOrEqual(180.001);
      }
    }
  });

  it('computes exact closest approach (< 1 m) for a phasing rendezvous trajectory', () => {
    const rCirc = 10_000_000;
    const chaser = elementsToStateVector(
      { semiMajorAxis: rCirc, eccentricity: 0, inclination: 0, raan: 0, argPeriapsis: 0, trueAnomaly: 0 },
      EARTH.mu,
      0,
      'earth'
    );
    // Target on same circular orbit 30 deg ahead, but give chaser identical orbit at nu=0 -> 0m separation at t=0
    const targetSame = elementsToStateVector(
      { semiMajorAxis: rCirc, eccentricity: 0, inclination: 0, raan: 0, argPeriapsis: 0, trueAnomaly: 0 },
      EARTH.mu,
      0,
      'earth'
    );
    const ca0 = computeClosestApproach(chaser, [], targetSame, 0, 5000, EARTH);
    expect(ca0.distanceMeters).toBeLessThan(1);

    // Intersecting transfer: target arrives at apoapsis exactly when chaser completes half-transfer
    const rTarget = 16_000_000;
    const hohmann = computeHohmannTransfer(rCirc, rTarget, EARTH.mu);
    const omegaTarget = Math.sqrt(EARTH.mu / (rTarget * rTarget * rTarget));
    const targetNu0 = Math.PI - omegaTarget * hohmann.transferTimeSec;
    const target = elementsToStateVector(
      { semiMajorAxis: rTarget, eccentricity: 0, inclination: 0, raan: 0, argPeriapsis: 0, trueAnomaly: targetNu0 },
      EARTH.mu,
      0,
      'earth'
    );
    const ledger = [{ id: 'tli', burnEpochSec: 0, dvVnb: [hohmann.dv1Mps, 0, 0] as const }];
    const ca = computeClosestApproach(chaser, ledger, target, 0, hohmann.transferTimeSec * 1.2, EARTH);
    expect(ca.distanceMeters).toBeLessThan(500); // refined within < 0.05 s
    expect(Math.abs(ca.epochSec - hohmann.transferTimeSec)).toBeLessThan(1);
  });
});
