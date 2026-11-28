import { describe, expect, it } from 'vitest';
import { CELESTIAL_BODIES } from '../constants/bodies';
import { propagateUniversal } from '../kepler/universal';
import {
  buildCoEllipticApproachMission,
  buildFootballFlyAroundMission,
  computeLvlhRelativeState,
  sampleRelativeTrajectory,
} from '../rendezvous/lvlh';
import { propagateCwState, solveCwTwoBurnIntercept } from '../rendezvous/clohessyWiltshire';

const EARTH = CELESTIAL_BODIES.earth;

describe('RPO Sprint 2 V&V: Exact Nonlinear LVLH Frame & Clohessy–Wiltshire (Hill) Equations', () => {
  it('validates 2:1 Safety Ellipse ("Football") Fly-Around: exact 10 km V-Bar x 5 km R-Bar, zero secular drift, and < 1% agreement with CW', () => {
    const { chaserInitial, targetInitial } = buildFootballFlyAroundMission();
    const series = sampleRelativeTrajectory({
      chaserInitial,
      chaserLedger: [],
      targetId: 'tgt',
      targetLabel: 'Station (420 km)',
      targetInitial,
      simTimeSec: 0,
      lookaheadOrbits: 1,
      bodySystemId: 'earth_only',
      physicsModelId: 'keplerian',
    });

    expect(series).not.toBeNull();
    const n = series!.meanMotionRadPerSec;
    const period = (2 * Math.PI) / n;

    let maxR = 0;
    let maxV = 0;
    for (const pt of series!.futurePoints) {
      maxR = Math.max(maxR, Math.abs(pt.rBarMeters));
      maxV = Math.max(maxV, Math.abs(pt.vBarMeters));
    }

    // Exact 2:1 aspect ratio: 5 km R-Bar amplitude, 10 km V-Bar amplitude!
    expect(maxR).toBeCloseTo(5_000, -2);
    expect(maxV).toBeCloseTo(10_000, -2);
    expect(maxV / maxR).toBeCloseTo(2.0, 2);

    // Zero secular drift after 1 full orbit: returns right back to starting LVLH position (< 5 m)!
    const cEnd = propagateUniversal(chaserInitial, period, EARTH.mu);
    const tEnd = propagateUniversal(targetInitial, period, EARTH.mu);
    const relEnd = computeLvlhRelativeState(cEnd, tEnd);
    expect(Math.abs(relEnd.rBarMeters - series!.current.rBarMeters)).toBeLessThan(5);
    expect(Math.abs(relEnd.vBarMeters - series!.current.vBarMeters)).toBeLessThan(5);

    // Cross-check exact nonlinear LVLH vs. analytical Clohessy–Wiltshire at T/4!
    const quarterT = period * 0.25;
    const relQuarter = computeLvlhRelativeState(
      propagateUniversal(chaserInitial, quarterT, EARTH.mu),
      propagateUniversal(targetInitial, quarterT, EARTH.mu)
    );
    const cwQuarter = propagateCwState(
      [series!.current.rBarMeters, series!.current.vBarMeters, series!.current.cBarMeters],
      [series!.current.rDotMps, series!.current.vDotMps, series!.current.cDotMps],
      n,
      quarterT
    );
    const posErr = Math.hypot(
      relQuarter.rBarMeters - cwQuarter.rRic[0],
      relQuarter.vBarMeters - cwQuarter.rRic[1]
    );
    expect(posErr / 10_000).toBeLessThan(0.01); // < 1% nonlinear vs linear CW discrepancy!
  });

  it('validates Co-Elliptic Approach: constant R-Bar = -15 km rail with analytical CW along-track drift rate -1.5*n*x0', () => {
    const { chaserInitial, targetInitial } = buildCoEllipticApproachMission();
    const rel0 = computeLvlhRelativeState(chaserInitial, targetInitial);
    // Exact nonlinear Cartesian R-Bar includes ~90 m Earth orbital curvature at 35 km downrange
    expect(Math.abs(rel0.rBarMeters - -15_000)).toBeLessThan(150);
    expect(rel0.vBarMeters).toBeCloseTo(-35_000, -3);

    const n = Math.sqrt(EARTH.mu / ((EARTH.radius + 420_000) ** 3));
    const dt = 1200; // 20 minutes
    const relLater = computeLvlhRelativeState(
      propagateUniversal(chaserInitial, dt, EARTH.mu),
      propagateUniversal(targetInitial, dt, EARTH.mu)
    );
    // Altitude offset stays rock-steady at ~-15 km
    expect(Math.abs(relLater.rBarMeters - rel0.rBarMeters)).toBeLessThan(100);
    // Along-track advancement matches CW drift dy/dt = -1.5 * n * x0 (~ +25.4 m/s -> +30.5 km in 20 min!)
    const expectedDvBar = -1.5 * n * -15_000 * dt;
    const actualDvBar = relLater.vBarMeters - rel0.vBarMeters;
    expect(Math.abs(actualDvBar - expectedDvBar) / expectedDvBar).toBeLessThan(0.015);
  });

  it('validates analytical CW Two-Burn Intercept solver drives chaser to (0, 0, 0) stationary docking', () => {
    const n = Math.sqrt(EARTH.mu / ((EARTH.radius + 420_000) ** 3));
    const r0 = [-2_000, -8_000, 500] as const;
    const v0 = [0, 3.0, -0.2] as const;
    const transferTime = 1_800; // 30 minutes

    const sol = solveCwTwoBurnIntercept(r0, v0, n, transferTime);
    expect(sol).not.toBeNull();
    expect(sol!.totalDvMps).toBeGreaterThan(0);

    const vDepart = [
      v0[0] + sol!.dv1Ric[0],
      v0[1] + sol!.dv1Ric[1],
      v0[2] + sol!.dv1Ric[2],
    ] as const;
    const arrival = propagateCwState(r0, vDepart, n, transferTime);

    // Arrives at exact target origin (< 1e-6 m)
    expect(Math.hypot(arrival.rRic[0], arrival.rRic[1], arrival.rRic[2])).toBeLessThan(1e-6);
    // Applying braking burn dv2 nulls arrival velocity (< 1e-9 m/s)
    const vFinal = Math.hypot(
      arrival.vRic[0] + sol!.dv2Ric[0],
      arrival.vRic[1] + sol!.dv2Ric[1],
      arrival.vRic[2] + sol!.dv2Ric[2]
    );
    expect(vFinal).toBeLessThan(1e-9);
  });
});
