import { describe, expect, it } from 'vitest';
import { buildCoEllipticApproachMission, buildFootballFlyAroundMission } from '../rendezvous/lvlh';
import { computeCwTwoBurnVnbPlan } from '../rendezvous/clohessyWiltshire';
import { computeRendezvousAnalysis } from '../rendezvous/analysis';
import type { ManeuverNode } from '../types';

describe('RPO Sprint 3 V&V: Clohessy–Wiltshire Two-Burn VNB Targeting on Nonlinear Keplerian Orbits', () => {
  it('computes executable 2-burn VNB intercept from 2:1 Football Fly-Around (5 km) docking to < 150 m and < 0.2 m/s', () => {
    const { chaserInitial, targetInitial } = buildFootballFlyAroundMission();
    const plan = computeCwTwoBurnVnbPlan(chaserInitial, targetInitial, 1800); // 30-min transfer
    expect(plan).not.toBeNull();
    expect(plan!.totalDvMps).toBeGreaterThan(1);
    expect(plan!.totalDvMps).toBeLessThan(20);

    const ledger: ManeuverNode[] = [
      { id: 'cw-1', burnEpochSec: plan!.burn1EpochSec, dvVnb: plan!.burn1DvVnb, label: 'CW Depart' },
      { id: 'cw-2', burnEpochSec: plan!.burn2EpochSec, dvVnb: plan!.burn2DvVnb, label: 'CW Brake' },
    ];

    const rpo = computeRendezvousAnalysis({
      chaserInitial,
      chaserLedger: ledger,
      targetId: 'tgt',
      targetLabel: 'Target Station',
      targetInitial,
      simTimeSec: plan!.burn2EpochSec + 10,
      lookaheadOrbits: 1,
      bodySystemId: 'earth_only',
      physicsModelId: 'keplerian',
    });

    expect(rpo).not.toBeNull();
    expect(rpo!.currentRangeMeters).toBeLessThan(150);
    expect(rpo!.currentRelativeSpeedMps).toBeLessThan(0.2);
  });

  it('demonstrates faster transfer times require strictly higher CW delta-v than half-orbit transfers on Co-Elliptic approach', () => {
    const { chaserInitial, targetInitial } = buildCoEllipticApproachMission();
    const fast = computeCwTwoBurnVnbPlan(chaserInitial, targetInitial, 900); // 15 min
    const halfOrbit = computeCwTwoBurnVnbPlan(chaserInitial, targetInitial, 2700); // 45 min
    expect(fast).not.toBeNull();
    expect(halfOrbit).not.toBeNull();
    expect(fast!.totalDvMps).toBeGreaterThan(halfOrbit!.totalDvMps);
  });
});
