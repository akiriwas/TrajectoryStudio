import { describe, expect, it } from 'vitest';
import { createDefaultDocument, createTrajectoryStore } from '../store';
import { computeDerivedView } from '../selectors';
import { DEG_TO_RAD } from '../../physics/constants/bodies';

describe('Canonical Simulation Store, Transactions, Locks & Ledger Invariant', () => {
  it('treats a continuous drag transaction (20 preview updates) as exactly 1 Undo entry', () => {
    const store = createTrajectoryStore();
    const initialR = store.getState().doc.initialState.r;

    store.getState().beginTransaction('Edit eccentricity', 'e');
    expect(store.getState().viewport.editingBaselineGhost).not.toBeNull();

    for (let k = 1; k <= 20; k++) {
      store.getState().dispatch({ type: 'EDIT_COE', field: 'e', value: 0.3 + k * 0.02 });
    }
    store.getState().commitTransaction();

    expect(store.getState().undoStack.length).toBe(1);
    expect(store.getState().viewport.editingBaselineGhost).toBeNull();

    // Single Undo restores original pre-drag state completely
    store.getState().undo();
    expect(store.getState().doc.initialState.r).toEqual(initialR);
    expect(store.getState().redoStack.length).toBe(1);

    // Redo re-applies final dragged state
    store.getState().redo();
    expect(store.getState().doc.initialState.r).not.toEqual(initialR);
  });

  it('auto-pauses playback during an active edit transaction and resumes cleanly on commit', () => {
    const store = createTrajectoryStore();
    store.getState().setPlaying(true);
    expect(store.getState().viewport.isPlaying).toBe(true);

    store.getState().beginTransaction('Drag inclination', 'i');
    expect(store.getState().viewport.isPlaying).toBe(false);

    // Clock ticks must NOT advance simTimeSec while dragging
    const tBefore = store.getState().viewport.simTimeSec;
    store.getState().advanceClock(0.05);
    expect(store.getState().viewport.simTimeSec).toBe(tBefore);

    store.getState().dispatch({ type: 'EDIT_COE', field: 'i', value: 45 * DEG_TO_RAD });
    store.getState().commitTransaction();

    // Resumes automatically since it was playing before drag and orbit is non-impacting
    expect(store.getState().viewport.isPlaying).toBe(true);
  });

  it('enforces the Ledger Chronology Invariant (burnEpochSec >= initialState.epochSec) atomically on COE edit', () => {
    const base = createDefaultDocument();
    const withNodes = {
      ...base,
      maneuverLedger: [
        { id: 'n-past', burnEpochSec: 500, dvVnb: [100, 0, 0] as const },
        { id: 'n-future', burnEpochSec: 2500, dvVnb: [200, 0, 0] as const },
      ],
    };
    const store = createTrajectoryStore(withNodes);
    store.getState().setSimTime(1200);

    // Edit COE at simTimeSec = 1200 -> initialState.epochSec becomes 1200, past node (500) pruned atomically!
    store.getState().dispatch({ type: 'EDIT_COE', field: 'i', value: 50 * DEG_TO_RAD });

    const ledgerAfter = store.getState().doc.maneuverLedger;
    expect(ledgerAfter.map((n) => n.id)).toEqual(['n-future']);
    expect(store.getState().doc.initialState.epochSec).toBe(1200);

    // Undo restores both the previous orbit AND the past node!
    store.getState().undo();
    expect(store.getState().doc.maneuverLedger.map((n) => n.id)).toEqual(['n-past', 'n-future']);
    expect(store.getState().doc.initialState.epochSec).toBe(0);
  });

  it('enforces scenario locks inside the Command Dispatcher', () => {
    const store = createTrajectoryStore();
    store.getState().dispatch({ type: 'SET_LOCKS', locks: ['coe.i'] });

    const beforeState = store.getState().doc.initialState;
    const ok = store.getState().dispatch({ type: 'EDIT_COE', field: 'i', value: 60 * DEG_TO_RAD });

    expect(ok).toBe(false);
    expect(store.getState().doc.initialState).toEqual(beforeState);
    expect(store.getState().viewport.errors.some((e) => e.code === 'CONTROL_LOCKED')).toBe(true);

    // Unlocked field still works
    const okE = store.getState().dispatch({ type: 'EDIT_COE', field: 'e', value: 0.45 });
    expect(okE).toBe(true);
  });

  it('keeps derived view 100% synchronized with simulation state and ghost snapshots', () => {
    const store = createTrajectoryStore();
    store.getState().dispatch({ type: 'PIN_GHOST', label: 'Baseline' });
    store.getState().dispatch({ type: 'EDIT_COE', field: 'i', value: 63.4 * DEG_TO_RAD });

    const s = store.getState();
    const view = computeDerivedView(s.doc, s.viewport.simTimeSec, s.viewport.editingBaselineGhost);

    expect(view.elements.inclination / DEG_TO_RAD).toBeCloseTo(63.4, 4);
    expect(view.pinnedGhostSegments.length).toBe(1);
    expect(view.pinnedGhostSegments[0]!.segment.elements.inclination / DEG_TO_RAD).toBeCloseTo(28.5, 4);
  });

  it('manages UI Tour stepping and on-demand Show Me spotlight tab switching cleanly', () => {
    const store = createTrajectoryStore();
    expect(store.getState().viewport.uiTourStepIndex).toBeNull();
    expect(store.getState().viewport.activeUiSpotlight).toBeNull();

    store.getState().startUiTour();
    expect(store.getState().viewport.uiTourStepIndex).toBe(0);
    store.getState().nextUiTourStep();
    expect(store.getState().viewport.uiTourStepIndex).toBe(1);
    store.getState().prevUiTourStep();
    expect(store.getState().viewport.uiTourStepIndex).toBe(0);
    store.getState().endUiTour();
    expect(store.getState().viewport.uiTourStepIndex).toBeNull();

    // Triggering a spotlight requiring Maneuvers + V-Bar/R-Bar opens them cleanly
    store.getState().triggerUiSpotlight({
      testId: 'add-node-apoapsis',
      label: '+ Ap Burn Button',
      requireLeftTab: 'maneuvers',
      openBottomTab: 'relative_motion',
    });
    const vp = store.getState().viewport;
    expect(vp.leftDockTab).toBe('maneuvers');
    expect(vp.groundTrackOpen).toBe(true);
    expect(vp.bottomDrawerTab).toBe('relative_motion');
    expect(vp.activeUiSpotlight?.testId).toBe('add-node-apoapsis');

    store.getState().clearUiSpotlight();
    expect(store.getState().viewport.activeUiSpotlight).toBeNull();
  });
});
