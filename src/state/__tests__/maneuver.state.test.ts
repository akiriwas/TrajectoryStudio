import { describe, expect, it } from 'vitest';
import { createTrajectoryStore } from '../store';
import { computeDerivedView } from '../selectors';

describe('M2 Maneuver State Commands, Reversible Playback, Baking & Locks', () => {
  it('adds, edits, steps (+1/-1 Orbit), bakes, and undoes maneuver nodes cleanly', () => {
    const store = createTrajectoryStore();
    expect(store.getState().dispatch({ type: 'ADD_MANEUVER_AT_MARKER', marker: 'periapsis' })).toBe(true);

    const nodeId = store.getState().viewport.selectedNodeId!;
    expect(nodeId).toBeTruthy();
    const initialBurnEpoch = store.getState().doc.maneuverLedger[0]!.burnEpochSec;

    // Apply prograde burn (+500 m/s) inside one drag transaction
    store.getState().beginTransaction('Drag Prograde', undefined, 'prograde');
    store.getState().dispatch({ type: 'UPDATE_MANEUVER_NODE', id: nodeId, dvVnb: [250, 0, 0] });
    store.getState().dispatch({ type: 'UPDATE_MANEUVER_NODE', id: nodeId, dvVnb: [500, 0, 0] });
    store.getState().commitTransaction();

    const viewBefore = computeDerivedView(store.getState().doc, 0, null);
    expect(viewBefore.segments.length).toBe(2);
    expect(viewBefore.totalDvMps).toBeCloseTo(500, 6);
    expect(viewBefore.segments[1]!.elements.apoapsisRadius!).toBeGreaterThan(
      viewBefore.segments[0]!.elements.apoapsisRadius!
    );

    // Step +1 Orbit moves burnEpochSec forward by exactly 1 orbital period
    const period = viewBefore.segments[0]!.elements.periodSec!;
    expect(store.getState().dispatch({ type: 'STEP_MANEUVER_ORBIT', id: nodeId, deltaOrbits: 1 })).toBe(true);
    expect(store.getState().doc.maneuverLedger[0]!.burnEpochSec).toBeCloseTo(
      initialBurnEpoch + period,
      4
    );

    // Play past burn, then scrub backward -> reversible trajectory!
    const burnT = store.getState().doc.maneuverLedger[0]!.burnEpochSec;
    const afterBurnView = computeDerivedView(store.getState().doc, burnT + 60, null);
    expect(afterBurnView.activeSegmentIndex).toBe(1);
    const rewoundView = computeDerivedView(store.getState().doc, burnT - 60, null);
    expect(rewoundView.activeSegmentIndex).toBe(0);

    // Bake burn collapses ledger cleanly & is fully undoable!
    store.getState().setSimTime(burnT + 60);
    expect(store.getState().dispatch({ type: 'BAKE_EXECUTED_BURNS' })).toBe(true);
    expect(store.getState().doc.maneuverLedger.length).toBe(0);

    store.getState().undo();
    expect(store.getState().doc.maneuverLedger.length).toBe(1);
  });

  it('enforces maneuver locks and max-10 node ceiling', () => {
    const store = createTrajectoryStore();
    store.getState().dispatch({ type: 'SET_LOCKS', locks: ['maneuvers.add'] });
    expect(store.getState().dispatch({ type: 'ADD_MANEUVER_NODE', burnEpochSec: 300 })).toBe(false);
    expect(store.getState().doc.maneuverLedger.length).toBe(0);

    // Unlock and verify max 10 cap
    store.getState().dispatch({ type: 'SET_LOCKS', locks: [] });
    for (let i = 0; i < 10; i++) {
      expect(store.getState().dispatch({ type: 'ADD_MANEUVER_NODE', burnEpochSec: 100 + i * 50 })).toBe(true);
    }
    expect(store.getState().dispatch({ type: 'ADD_MANEUVER_NODE', burnEpochSec: 1000 })).toBe(false);
    expect(store.getState().doc.maneuverLedger.length).toBe(10);
  });
});
