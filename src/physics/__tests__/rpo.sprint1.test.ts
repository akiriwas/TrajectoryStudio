import { describe, expect, it } from 'vitest';
import {
  buildApollo11LorMission,
  buildArtemis3DualLanderMission,
  buildIssRendezvousMission,
  computeRendezvousAnalysis,
} from '../rendezvous/analysis';
import { evaluatePatchedConicsChain } from '../propagators/patchedConics';
import type { ManeuverNode } from '../types';

describe('RPO Sprint 1 V&V: Multi-Target Phasing, Artemis III Dual-Lander, ISS & Apollo 11 LOR', () => {
  it('validates Artemis III Phase 1 Orion (555 km) -> Blue Origin Blue Moon (440 km) exact intercept & velocity match, with Starship (381 km) live', () => {
    const a3 = buildArtemis3DualLanderMission();
    const ledger: ManeuverNode[] = [
      {
        id: 'a3-p1-deboost',
        burnEpochSec: a3.phase1Burn1EpochSec,
        dvVnb: a3.phase1Burn1DvVnb,
        label: 'Phase 1 De-Boost → Blue Moon',
      },
      {
        id: 'a3-p1-brake',
        burnEpochSec: a3.phase1Burn2EpochSec,
        dvVnb: a3.phase1Burn2DvVnb,
        label: 'Phase 1 Braking @ 440 km',
      },
    ];

    // 1. After Phase 1 burns, Orion arrives right on Blue Moon Mk2 (< 100 m, v_rel < 0.1 m/s)!
    const blueMoonRpo = computeRendezvousAnalysis({
      chaserInitial: a3.orionInitial,
      chaserLedger: ledger,
      targetId: 'blue-moon',
      targetLabel: 'Blue Moon Mk2 (440 km)',
      targetInitial: a3.blueMoonInitial,
      simTimeSec: 0,
      lookaheadOrbits: 2,
      bodySystemId: 'earth_only',
      physicsModelId: 'keplerian',
    });
    expect(blueMoonRpo).not.toBeNull();
    expect(blueMoonRpo!.closestApproach.distanceMeters).toBeLessThan(100);
    expect(blueMoonRpo!.closestApproach.relativeSpeedMps).toBeLessThan(0.1);

    // 2. Simultaneously, Starship V3 HLS (381 km) is tracked cleanly for Phase 2!
    const starshipRpo = computeRendezvousAnalysis({
      chaserInitial: a3.orionInitial,
      chaserLedger: ledger,
      targetId: 'starship-hls',
      targetLabel: 'Starship V3 HLS (381 km)',
      targetInitial: a3.starshipInitial,
      simTimeSec: 0,
      lookaheadOrbits: 3,
      bodySystemId: 'earth_only',
      physicsModelId: 'keplerian',
    });
    expect(starshipRpo).not.toBeNull();
    expect(starshipRpo!.currentRangeMeters).toBeGreaterThan(50_000);
    expect(Math.abs(starshipRpo!.phaseAngleDeg)).toBeLessThanOrEqual(180);
  });

  it('validates Crew Dragon (395 km) catching up to ISS (420 km) over multi-orbit lookahead', () => {
    const iss = buildIssRendezvousMission();
    const rpo1 = computeRendezvousAnalysis({
      chaserInitial: iss.dragonInitial,
      chaserLedger: [],
      targetId: 'iss',
      targetLabel: 'ISS (420 km)',
      targetInitial: iss.issInitial,
      simTimeSec: 0,
      lookaheadOrbits: 1,
      bodySystemId: 'earth_only',
      physicsModelId: 'keplerian',
    });
    const rpo5 = computeRendezvousAnalysis({
      chaserInitial: iss.dragonInitial,
      chaserLedger: [],
      targetId: 'iss',
      targetLabel: 'ISS (420 km)',
      targetInitial: iss.issInitial,
      simTimeSec: 0,
      lookaheadOrbits: 5,
      bodySystemId: 'earth_only',
      physicsModelId: 'keplerian',
    });

    expect(rpo1).not.toBeNull();
    expect(rpo5).not.toBeNull();
    // Target ISS starts +18 deg ahead of Dragon
    expect(rpo1!.phaseAngleDeg).toBeCloseTo(18, 0);
    // Because Dragon is lower & faster, 5-orbit lookahead gets dramatically closer than 1-orbit!
    expect(rpo5!.closestApproach.distanceMeters).toBeLessThan(
      rpo1!.closestApproach.distanceMeters - 500_000
    );
  });

  it('validates Apollo 11 Lunar Orbit Rendezvous inside Moon SOI & exact Match-Velocity braking burn', () => {
    const lor = buildApollo11LorMission();
    const chain = evaluatePatchedConicsChain(lor.eagleInitial, [], 'earth_moon');

    // Unburned Eagle coasts from 15 km perilune straight to Columbia at 111 km apolune (< 250 m)
    const rpoPre = computeRendezvousAnalysis({
      chaserInitial: lor.eagleInitial,
      chaserLedger: [],
      targetId: 'apollo-csm',
      targetLabel: 'Apollo CSM Columbia (111 km)',
      targetInitial: lor.columbiaInitial,
      simTimeSec: 0,
      lookaheadOrbits: 2,
      bodySystemId: 'earth_moon',
      physicsModelId: 'patched_conics',
      patchedChain: chain,
    });
    expect(rpoPre).not.toBeNull();
    expect(rpoPre!.bodyId).toBe('moon');
    expect(rpoPre!.closestApproach.distanceMeters).toBeLessThan(250);
    expect(rpoPre!.brakingDvMagMps).toBeCloseTo(lor.circularizeDvMps, 0);

    // Applying the computed brakingDvVnb at CA reduces relative velocity to < 0.05 m/s!
    const brakeNode: ManeuverNode = {
      id: 'lor-brake',
      burnEpochSec: rpoPre!.closestApproach.epochSec,
      dvVnb: rpoPre!.brakingDvVnb,
      label: 'Docking Brake',
    };
    const chainDocked = evaluatePatchedConicsChain(lor.eagleInitial, [brakeNode], 'earth_moon');
    const rpoPost = computeRendezvousAnalysis({
      chaserInitial: lor.eagleInitial,
      chaserLedger: [brakeNode],
      targetId: 'apollo-csm',
      targetLabel: 'Apollo CSM Columbia (111 km)',
      targetInitial: lor.columbiaInitial,
      simTimeSec: rpoPre!.closestApproach.epochSec + 60,
      lookaheadOrbits: 1,
      bodySystemId: 'earth_moon',
      physicsModelId: 'patched_conics',
      patchedChain: chainDocked,
    });
    expect(rpoPost).not.toBeNull();
    expect(rpoPost!.currentRelativeSpeedMps).toBeLessThan(0.05);
  });
});
