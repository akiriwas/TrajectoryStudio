import { describe, expect, it } from 'vitest';
import {
  computeDragDiagnostics,
  earthAtmosphericDensity,
} from '../propagators/atmosphere';
import { sampleJ2Trajectory } from '../propagators/j2';
import {
  computeCr3bpDiagnostics,
  createArtemisNrhoState,
  sampleCr3bpNBodyTrajectory,
} from '../propagators/cr3bpNbody';
import {
  buildApolloTeiReturnMission,
  buildArtemis1DroMission,
  buildArtemis2FreeReturnMission,
} from '../ephemeris/encounters';
import { evaluatePatchedConicsChain } from '../propagators/patchedConics';
import { CELESTIAL_BODIES } from '../constants/bodies';
import { stateVectorToElements } from '../kepler/coe';

const EARTH = CELESTIAL_BODIES.earth;

describe('Sprint 2 V&V: Atmospheric Drag LEO Decay, Artemis 9:2 Southern NRHO & Apollo TEI Return', () => {
  it('models US Standard Atmosphere 1976 density and demonstrates rapid 230 km VLEO orbital decay vs stable 700 km LEO', () => {
    // Vallado Table 8-4 check
    expect(earthAtmosphericDensity(200_000)).toBeCloseTo(2.789e-10, 12);
    expect(earthAtmosphericDensity(400_000)).toBeCloseTo(3.725e-12, 14);
    expect(earthAtmosphericDensity(700_000)).toBeCloseTo(3.614e-14, 16);
    expect(earthAtmosphericDensity(1_500_000)).toBe(0);

    const dragCfg = { enabled: true, cdAreaOverMass: 0.06 };

    // 1. 220 km VLEO decays rapidly and re-enters Earth's dense atmosphere (< 80 km) within 3 days!
    const rLow = EARTH.radius + 220_000;
    const lowState = {
      epochSec: 0,
      bodyId: 'earth' as const,
      r: [rLow, 0, 0] as const,
      v: [0, Math.sqrt(EARTH.mu / rLow), 0] as const,
    };
    const lowSeg = sampleJ2Trajectory(lowState, EARTH, 3 * 86_400, {
      maxSteps: 30_000,
      maxSamples: 600,
      dragConfig: dragCfg,
    });
    expect(lowSeg.truncatedReason).toBe('impact');
    const lowDiag = computeDragDiagnostics(lowState, EARTH, dragCfg, lowSeg)!;
    expect(lowDiag.willReenterInSegment).toBe(true);
    expect(lowDiag.approxDecayKmPerDay).toBeGreaterThan(20);

    // 2. 700 km LEO experiences negligible drag decay over 3 days
    const rHigh = EARTH.radius + 700_000;
    const highState = {
      epochSec: 0,
      bodyId: 'earth' as const,
      r: [rHigh, 0, 0] as const,
      v: [0, Math.sqrt(EARTH.mu / rHigh), 0] as const,
    };
    const highSeg = sampleJ2Trajectory(highState, EARTH, 3 * 86_400, {
      maxSteps: 15_000,
      maxSamples: 400,
      dragConfig: dragCfg,
    });
    expect(highSeg.truncatedReason).not.toBe('impact');
    const highDiag = computeDragDiagnostics(highState, EARTH, dragCfg, highSeg)!;
    expect(highDiag.approxDecayKmPerDay).toBeLessThan(0.05);
  });

  it('validates NASA Artemis / Lunar Gateway 9:2 Southern NRHO over 3 full revolutions (20 days) with Jacobi C_J drift < 1e-6', () => {
    const nrhoInit = createArtemisNrhoState(0);
    const seg = sampleCr3bpNBodyTrajectory(
      nrhoInit,
      'earth_moon_cr3bp',
      'nbody_rk45',
      20 * 86_400,
      { maxSteps: 50_000, maxSamples: 800, rtol: 1e-10, atol: 1e-7 }
    );
    expect(seg.truncatedReason).not.toBe('impact');
    const diag = computeCr3bpDiagnostics(nrhoInit, seg);
    expect(diag.jacobiDriftRel).toBeLessThan(1e-6);
    // Deep Southern apolune (-Z ~ -70,000 km)
    expect(nrhoInit.r[2]).toBeLessThan(-65_000_000);
  });

  it('validates Apollo TEI mission: trapped in 111 km circular LLO without burn, escapes Moon SOI back to Earth with TEI Prograde burn', () => {
    const tei = buildApolloTeiReturnMission();

    // 1. Unburned: stays cleanly in circular 111 km Low Lunar Orbit inside Moon's SOI!
    const trapped = evaluatePatchedConicsChain(tei.initialState, [], 'earth_moon', {
      horizonSec: 5 * 86_400,
    });
    expect(trapped.segments.length).toBe(1);
    expect(trapped.segments[0]!.bodyId).toBe('moon');
    const lloCoe = stateVectorToElements(tei.initialState, CELESTIAL_BODIES.moon.mu);
    expect(lloCoe.eccentricity).toBeLessThan(0.01);

    // 2. Firing TEI Prograde burn on lunar far side escapes Moon SOI and drops Earth perigee < 4,000 km!
    const homeward = evaluatePatchedConicsChain(
      tei.initialState,
      [
        {
          id: 'tei-burn',
          burnEpochSec: tei.teiEpochSec,
          dvVnb: [tei.teiProgradeDvMps, 0, 0],
          label: 'TEI Burn',
        },
      ],
      'earth_moon',
      { horizonSec: 6 * 86_400 }
    );
    const earthReturnSeg = homeward.segments.find((s) => s.bodyId === 'earth');
    expect(earthReturnSeg).toBeDefined();
    const retPerigeeAltKm =
      (earthReturnSeg!.elements.periapsisRadius - EARTH.radius) / 1000;
    expect(retPerigeeAltKm).toBeLessThan(4_000);
  });

  it('validates Artemis I (130 km OPF + 54,000 km DRO capture) and Artemis II (7,500 km crewed free-return)', () => {
    // 1. Artemis I: 130 km OPF-1 + 54,000 km DRI captures into circular retrograde lunar orbit inside Moon SOI
    const a1 = buildArtemis1DroMission();
    const chainA1 = evaluatePatchedConicsChain(
      a1.initialState,
      [
        { id: 'opf', burnEpochSec: a1.opfEpochSec, dvVnb: [a1.opfRetrogradeDvMps, 0, 0], label: 'OPF-1' },
        { id: 'dri', burnEpochSec: a1.driEpochSec, dvVnb: [a1.driProgradeDvMps, 0, 0], label: 'DRI' },
      ],
      'earth_moon'
    );
    const droSeg = chainA1.segments[chainA1.segments.length - 1]!;
    expect(droSeg.bodyId).toBe('moon');
    expect(droSeg.elements.eccentricity).toBeLessThan(0.03);
    const droPeAltKm = (droSeg.elements.periapsisRadius - CELESTIAL_BODIES.moon.radius) / 1000;
    expect(droPeAltKm).toBeGreaterThan(52_000);
    expect(droPeAltKm).toBeLessThan(56_000);
    expect(droSeg.elements.apoapsisRadius!).toBeLessThan(CELESTIAL_BODIES.moon.soiRadius);

    // 2. Artemis II: unpowered 7,500 km far-side lunar flyby returning directly to Earth re-entry!
    const a2 = buildArtemis2FreeReturnMission();
    const chainA2 = evaluatePatchedConicsChain(a2.initialState, [], 'earth_moon');
    const moonFlyby = chainA2.flybys.find((f) => f.bodyId === 'moon');
    expect(moonFlyby).toBeDefined();
    expect(Math.abs(moonFlyby!.periapsisAltKm - 7500)).toBeLessThan(15);
    expect(moonFlyby!.turningAngleDeg).toBeGreaterThan(45);
    const returnSeg = chainA2.segments[chainA2.segments.length - 1]!;
    expect(returnSeg.bodyId).toBe('earth');
    const returnPeAltKm = (returnSeg.elements.periapsisRadius - EARTH.radius) / 1000;
    expect(returnPeAltKm).toBeLessThan(200);
  });
});
