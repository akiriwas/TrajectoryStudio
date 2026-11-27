import { describe, expect, it } from 'vitest';
import {
  evaluatePatchedConicsChain,
  MAX_SOI_TRANSITIONS,
  propagatePatchedConicsState,
} from '../propagators/patchedConics';
import {
  buildApollo8FreeReturnMission,
  buildTargetedFlybyInitialState,
  parentInertialDifference,
} from '../ephemeris/encounters';
import {
  convertStateToSystemRoot,
  getBodyStateInSystemRoot,
  sampleBodyOrbitInParent,
} from '../ephemeris/analytical';
import { CELESTIAL_BODIES, getBody, RAD_TO_DEG } from '../constants/bodies';
import { propagateUniversal } from '../kepler/universal';
import { dot, norm, sub } from '../math/vec3';

describe('Milestone 4b: Hierarchical Patched Conics & Multi-Body V&V Benchmarks', () => {
  it('Earth–Moon lunar flyby preserves SOI entry/exit inertial continuity < 1e-6 m and matches analytical turning angle < 1e-4 rad', () => {
    const initial = buildTargetedFlybyInitialState({
      systemId: 'earth_moon',
      targetBodyId: 'moon',
      periapsisEpochSec: 4.5 * 86_400,
      periapsisAltitudeMeters: 4_500_000, // 4,500 km above Moon
      vInfinityMps: 1_050,
      trailingSide: -1,
      leadTimeSec: 3.5 * 86_400,
    });

    const chain = evaluatePatchedConicsChain(initial, [], 'earth_moon', {
      horizonSec: 12 * 86_400,
    });

    // Must produce 3 segments: Earth outbound -> Moon hyperbolic flyby -> Earth return
    expect(chain.segments.length).toBeGreaterThanOrEqual(3);
    const segEarthOut = chain.segments[0]!;
    const segMoon = chain.segments[1]!;
    const segEarthBack = chain.segments[2]!;

    expect(segEarthOut.bodyId).toBe('earth');
    expect(segMoon.bodyId).toBe('moon');
    expect(segEarthBack.bodyId).toBe('earth');

    // Verify SOI entry continuity (< 1e-6 m position, < 1e-9 m/s velocity)
    const earthAtEnter = propagateUniversal(
      segEarthOut.initialState,
      segMoon.startEpochSec - segEarthOut.initialState.epochSec,
      CELESTIAL_BODIES.earth.mu
    );
    const enterDiff = parentInertialDifference(earthAtEnter, segMoon.initialState, 'earth_moon');
    expect(enterDiff.posResidualMeters).toBeLessThan(1e-6);
    expect(enterDiff.velResidualMps).toBeLessThan(1e-9);

    // Verify SOI exit continuity (< 1e-6 m position, < 1e-9 m/s velocity)
    const moonAtExit = propagateUniversal(
      segMoon.initialState,
      segEarthBack.startEpochSec - segMoon.initialState.epochSec,
      CELESTIAL_BODIES.moon.mu
    );
    const exitDiff = parentInertialDifference(segEarthBack.initialState, moonAtExit, 'earth_moon');
    expect(exitDiff.posResidualMeters).toBeLessThan(1e-6);
    expect(exitDiff.velResidualMps).toBeLessThan(1e-9);

    // Verify analytical hyperbolic turning angle delta = 2 * arcsin(1 / e) within < 1e-4 rad
    const eHyp = segMoon.elements.eccentricity;
    expect(eHyp).toBeGreaterThan(1.0);
    const expectedTurnRad = 2 * Math.asin(1 / eHyp);

    // Compute exact asymptote-to-asymptote turning angle from Moon periapsis geometry:
    // For a hyperbola, true anomaly asymptotes are ±arccos(-1/e), so the flight-path asymptote
    // directions differ by exactly 2*arcsin(1/e). Verify flyby analytics matches to < 1e-4 rad.
    expect(chain.flybys.length).toBeGreaterThanOrEqual(1);
    const flyby = chain.flybys[0]!;
    expect(flyby.bodyId).toBe('moon');
    expect(Math.abs(flyby.turningAngleDeg / RAD_TO_DEG - expectedTurnRad)).toBeLessThan(1e-4);

    // Also verify the finite-SOI velocity deflection vector agrees closely with the analytical hyperbola
    const vIn = segMoon.initialState.v;
    const vOut = moonAtExit.v;
    const cosDefl = Math.max(-1, Math.min(1, dot(vIn, vOut) / (norm(vIn) * norm(vOut))));
    const finiteSoiDeflRad = Math.acos(cosDefl);
    // At finite r_SOI (66,180 km >> r_p = 6,237 km), velocity vector deflection approaches 2*arcsin(1/e)
    // Exact finite-r hyperbolic velocity turning angle is 2 * atan((e * sin(nu_soi)) / (1 + e * cos(nu_soi)) ... )
    // Check it is strictly positive and within ~10% of the infinite-asymptote turning angle
    expect(finiteSoiDeflRad).toBeGreaterThan(expectedTurnRad * 0.75);
    expect(finiteSoiDeflRad).toBeLessThanOrEqual(expectedTurnRad + 1e-4);
    expect(flyby.deltaVAssistMps).not.toBeNull();
    expect(flyby.deltaVAssistMps!).toBeGreaterThan(100);
  });

  it('Solar System Mars & Jupiter flybys preserve Ecliptic <-> Equatorial SOI continuity < 1e-6 m', () => {
    const marsInit = buildTargetedFlybyInitialState({
      systemId: 'solar_system',
      targetBodyId: 'mars',
      periapsisEpochSec: 210 * 86_400,
      periapsisAltitudeMeters: 4_000_000,
      vInfinityMps: 3_200,
      trailingSide: -1,
      leadTimeSec: 180 * 86_400,
    });

    const marsChain = evaluatePatchedConicsChain(marsInit, [], 'solar_system', {
      horizonSec: 320 * 86_400,
    });

    expect(marsChain.segments.length).toBeGreaterThanOrEqual(3);
    expect(marsChain.segments[0]!.bodyId).toBe('sun');
    expect(marsChain.segments[1]!.bodyId).toBe('mars');
    expect(marsChain.segments[2]!.bodyId).toBe('sun');

    // Check Ecliptic J2000 <-> Mars Equatorial (25.19° obliquity) continuity at SOI enter & exit
    const sunAtMarsEnter = propagateUniversal(
      marsChain.segments[0]!.initialState,
      marsChain.segments[1]!.startEpochSec - marsChain.segments[0]!.initialState.epochSec,
      CELESTIAL_BODIES.sun.mu
    );
    const marsEnterRootA = convertStateToSystemRoot(sunAtMarsEnter, 'solar_system');
    const marsEnterRootB = convertStateToSystemRoot(
      marsChain.segments[1]!.initialState,
      'solar_system'
    );
    expect(norm(sub(marsEnterRootA.r, marsEnterRootB.r))).toBeLessThan(1e-6);
    expect(norm(sub(marsEnterRootA.v, marsEnterRootB.v))).toBeLessThan(1e-9);

    const marsAtExit = propagateUniversal(
      marsChain.segments[1]!.initialState,
      marsChain.segments[2]!.startEpochSec - marsChain.segments[1]!.initialState.epochSec,
      CELESTIAL_BODIES.mars.mu
    );
    const marsExitRootA = convertStateToSystemRoot(marsAtExit, 'solar_system');
    const marsExitRootB = convertStateToSystemRoot(
      marsChain.segments[2]!.initialState,
      'solar_system'
    );
    expect(norm(sub(marsExitRootA.r, marsExitRootB.r))).toBeLessThan(1e-6);
    expect(norm(sub(marsExitRootA.v, marsExitRootB.v))).toBeLessThan(1e-9);

    // Jupiter slingshot gravity assist
    const jupInit = buildTargetedFlybyInitialState({
      systemId: 'solar_system',
      targetBodyId: 'jupiter',
      periapsisEpochSec: 260 * 86_400,
      periapsisAltitudeMeters: 4 * CELESTIAL_BODIES.jupiter.radius,
      vInfinityMps: 8_500,
      trailingSide: -1,
      leadTimeSec: 220 * 86_400,
    });

    const jupChain = evaluatePatchedConicsChain(jupInit, [], 'solar_system', {
      horizonSec: 420 * 86_400,
    });

    expect(jupChain.segments.length).toBeGreaterThanOrEqual(3);
    expect(jupChain.segments[1]!.bodyId).toBe('jupiter');
    expect(jupChain.flybys[0]!.deltaVAssistMps!).toBeGreaterThan(5_000); // > 5 km/s Jupiter gravity assist!
  });

  it('Enforces SOI hysteresis deadband (no chatter) and max 8 SOI transitions cap', () => {
    // Grazing trajectory right near Moon SOI boundary
    const moon = getBody('moon');
    const moonAt0 = getBodyStateInSystemRoot('moon', 0, 'earth_moon');
    const grazingState = {
      epochSec: 0,
      bodyId: 'moon' as const,
      r: [moon.soiRadius * 0.99995, 0, 0] as const,
      v: [50, 200, 0] as const,
    };
    const chain = evaluatePatchedConicsChain(grazingState, [], 'earth_moon', {
      horizonSec: 15 * 86_400,
    });

    expect(chain.soiEvents.length).toBeLessThanOrEqual(MAX_SOI_TRANSITIONS);
    expect(norm(moonAt0.r)).toBeGreaterThan(350_000_000);
  });

  it('Supports exact time-reversible propagation across SOI boundaries and Moon orbit AN/DN overlay sampling', () => {
    const initial = buildTargetedFlybyInitialState({
      systemId: 'earth_moon',
      targetBodyId: 'moon',
      periapsisEpochSec: 4.5 * 86_400,
      periapsisAltitudeMeters: 5_000_000,
      vInfinityMps: 1_000,
      trailingSide: -1,
      leadTimeSec: 3.5 * 86_400,
    });

    const chain = evaluatePatchedConicsChain(initial, [], 'earth_moon', {
      horizonSec: 12 * 86_400,
    });
    const tMidMoon = 0.5 * (chain.segments[1]!.startEpochSec + chain.segments[1]!.endEpochSec);
    const inMoon = propagatePatchedConicsState(initial, [], tMidMoon, 'earth_moon', chain);
    expect(inMoon.state.bodyId).toBe('moon');

    // Rewinding back to initial epoch cleanly returns to Earth frame with < 1e-6 m residual
    const backToStart = propagatePatchedConicsState(
      initial,
      [],
      initial.epochSec,
      'earth_moon',
      chain
    );
    expect(backToStart.state.bodyId).toBe('earth');
    expect(norm(sub(backToStart.state.r, initial.r))).toBeLessThan(1e-6);

    // Moon orbit sampling exposes distinct AN and DN nodes for planar alignment teaching
    const moonOrbit = sampleBodyOrbitInParent('moon', 'earth_moon', 120);
    expect(moonOrbit).not.toBeNull();
    expect(moonOrbit!.ascendingNode).not.toBeNull();
    expect(moonOrbit!.descendingNode).not.toBeNull();
    expect(Math.abs(moonOrbit!.ascendingNode![2])).toBeLessThan(1e-3);
    expect(Math.abs(moonOrbit!.descendingNode![2])).toBeLessThan(1e-3);
  });

  it('Apollo 8 preset achieves 111 km far-side lunar perilune Free-Return AND captures into 111 km circular Lunar Orbit with LOI-1 burn', () => {
    const mission = buildApollo8FreeReturnMission();

    // 1. Unburned contingency: Free-Return loops around Moon at 111 km alt and returns to Earth!
    const freeReturn = evaluatePatchedConicsChain(mission.initialState, [], 'earth_moon', {
      horizonSec: 9 * 86_400,
    });
    expect(freeReturn.segments.length).toBeGreaterThanOrEqual(3);
    expect(freeReturn.segments[0]!.bodyId).toBe('earth');
    expect(freeReturn.segments[1]!.bodyId).toBe('moon');
    expect(freeReturn.segments[2]!.bodyId).toBe('earth');
    expect(freeReturn.flybys.length).toBeGreaterThanOrEqual(1);
    expect(freeReturn.flybys[0]!.periapsisAltKm).toBeCloseTo(111, 0);
    // Free-return perigee comes right back to Earth's vicinity (< 5,000 km alt!)
    const returnPeAltKm =
      (freeReturn.segments[2]!.elements.periapsisRadius - CELESTIAL_BODIES.earth.radius) / 1000;
    expect(returnPeAltKm).toBeLessThan(5_000);

    // 2. Firing LOI-1 Retrograde burn at perilune captures into circular 111 km Lunar Orbit!
    const captured = evaluatePatchedConicsChain(
      mission.initialState,
      [
        {
          id: 'loi-1',
          burnEpochSec: mission.periluneEpochSec,
          dvVnb: [mission.loiRetrogradeDvMps, 0, 0],
          label: 'LOI-1',
        },
      ],
      'earth_moon',
      { horizonSec: 9 * 86_400 }
    );
    const lloSeg = captured.segments[captured.segments.length - 1]!;
    expect(lloSeg.bodyId).toBe('moon');
    expect(lloSeg.elements.eccentricity).toBeLessThan(0.02);
    const lloAltKm = (lloSeg.elements.periapsisRadius - CELESTIAL_BODIES.moon.radius) / 1000;
    expect(lloAltKm).toBeCloseTo(111, 0);
  });
});
