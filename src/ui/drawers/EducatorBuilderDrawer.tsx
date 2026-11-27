import React, { useState } from 'react';
import { X, Wrench, Pin, Trash2, Save, FolderOpen, Share2 } from 'lucide-react';
import { useTrajectoryStore } from '../../state/store';
import { computeCurrentState } from '../../state/selectors';
import {
  deleteSavedScenario,
  listSavedScenarios,
  saveNamedScenario,
  type SavedScenarioEntry,
} from '../../scenarios/storage';
import type { LockKey } from '../../state/types';

const LOCK_OPTIONS: { key: LockKey; label: string }[] = [
  { key: 'coe.all', label: 'Lock All 6 Orbital Elements (Force Maneuvers)' },
  { key: 'coe.a', label: 'Lock Semi-Major Axis (a / rₚ)' },
  { key: 'coe.e', label: 'Lock Eccentricity (e)' },
  { key: 'coe.i', label: 'Lock Inclination (i)' },
  { key: 'coe.raan', label: 'Lock RAAN (Ω)' },
  { key: 'coe.argp', label: 'Lock Arg. of Periapsis (ω)' },
  { key: 'coe.nu', label: 'Lock True Anomaly (ν)' },
  { key: 'maneuvers.all', label: 'Lock All Maneuver Nodes' },
  { key: 'maneuvers.add', label: 'Lock Adding New Nodes' },
  { key: 'time.warp', label: 'Lock Time-Warp Multiplier' },
];

export const EducatorBuilderDrawer: React.FC = () => {
  const activeDrawer = useTrajectoryStore((s) => s.viewport.activeDrawer);
  const doc = useTrajectoryStore((s) => s.doc);
  const simTimeSec = useTrajectoryStore((s) => s.viewport.simTimeSec);
  const setActiveDrawer = useTrajectoryStore((s) => s.setActiveDrawer);
  const dispatch = useTrajectoryStore((s) => s.dispatch);

  const [savedList, setSavedList] = useState<SavedScenarioEntry[]>(() => listSavedScenarios());
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [movingTarget, setMovingTarget] = useState<boolean>(
    Boolean(doc.targetGhost?.renderMovingTarget)
  );

  if (activeDrawer !== 'educator') return null;

  const toggleLock = (key: LockKey) => {
    const exists = doc.meta.locks.includes(key);
    const next = exists
      ? doc.meta.locks.filter((k) => k !== key)
      : [...doc.meta.locks, key];
    dispatch({ type: 'UPDATE_SCENARIO_META', locks: next });
  };

  const pinCurrentAsTarget = () => {
    const st = computeCurrentState(doc, simTimeSec);
    dispatch({
      type: 'UPDATE_SCENARIO_META',
      targetGhost: {
        id: `target-${Date.now()}`,
        label: movingTarget ? 'Target Spacecraft' : 'Target Orbit',
        state: st,
        physicsModelId: doc.physicsModelId,
        renderMovingTarget: movingTarget,
      },
    });
  };

  const handleSaveLocal = () => {
    const res = saveNamedScenario({
      ...doc,
      meta: { ...doc.meta, id: `custom-${Date.now()}` },
    });
    if (res.ok) {
      setSavedList(listSavedScenarios());
      setSaveMessage('Saved to browser library!');
    } else if (res.quotaExceeded) {
      setSaveMessage('Browser storage full — export JSON instead.');
    } else {
      setSaveMessage('Storage unavailable in this browser context.');
    }
    setTimeout(() => setSaveMessage(null), 3000);
  };

  return (
    <div
      role="dialog"
      aria-label="Educator scenario builder"
      data-testid="educator-drawer"
      className="fixed inset-y-12 left-0 z-40 flex w-96 max-w-full flex-col border-r shadow-2xl backdrop-blur"
      style={{
        background: 'var(--surface-panel)',
        borderColor: 'var(--border-strong)',
      }}
    >
      <div
        className="flex items-center justify-between border-b px-4 py-3"
        style={{ borderColor: 'var(--border-subtle)' }}
      >
        <div className="flex items-center gap-2">
          <Wrench className="h-4 w-4" style={{ color: 'var(--accent-primary)' }} />
          <div>
            <h2 className="text-sm font-bold">Educator Scenario Builder</h2>
            <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
              Author custom problems, lock controls & share links
            </p>
          </div>
        </div>
        <button
          type="button"
          aria-label="Close educator builder"
          onClick={() => setActiveDrawer('none')}
          className="rounded p-1 opacity-75 hover:opacity-100"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto p-4 text-xs">
        {/* Scenario Title & Instructions */}
        <section className="space-y-2">
          <label className="block">
            <span className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
              Scenario Title
            </span>
            <input
              type="text"
              maxLength={120}
              data-testid="educator-title-input"
              value={doc.meta.title}
              onChange={(e) => dispatch({ type: 'UPDATE_SCENARIO_META', title: e.target.value })}
              className="mt-1 w-full rounded-md border px-2.5 py-1.5 text-xs focus:outline-none"
              style={{
                background: 'var(--bg-canvas)',
                borderColor: 'var(--border-strong)',
                color: 'var(--text-primary)',
              }}
            />
          </label>

          <label className="block">
            <span className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
              Student Instructions (Plain Text)
            </span>
            <textarea
              rows={3}
              maxLength={2000}
              data-testid="educator-instructions-input"
              placeholder="e.g., Use a single Prograde burn at Apoapsis to circularize this orbit..."
              value={doc.meta.instructions ?? ''}
              onChange={(e) =>
                dispatch({ type: 'UPDATE_SCENARIO_META', instructions: e.target.value })
              }
              className="mt-1 w-full rounded-md border px-2.5 py-1.5 text-xs focus:outline-none"
              style={{
                background: 'var(--bg-canvas)',
                borderColor: 'var(--border-strong)',
                color: 'var(--text-primary)',
              }}
            />
          </label>
        </section>

        {/* Target Ghost / Moving Rendezvous Target */}
        <section
          className="rounded-lg border p-3"
          style={{
            borderColor: 'var(--border-subtle)',
            background: 'var(--surface-elevated)',
          }}
        >
          <div className="mb-2 font-semibold">Target Goal Orbit</div>
          <label className="mb-2 flex cursor-pointer items-center gap-2 text-[11px]">
            <input
              type="checkbox"
              checked={movingTarget}
              onChange={(e) => setMovingTarget(e.target.checked)}
              className="h-3.5 w-3.5 accent-violet-400"
            />
            <span style={{ color: 'var(--text-secondary)' }}>
              Animate moving target spacecraft (Phasing / Rendezvous)
            </span>
          </label>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={pinCurrentAsTarget}
              className="inline-flex flex-1 items-center justify-center gap-1 rounded-md border py-1.5 text-[11px] font-semibold"
              style={{
                borderColor: 'var(--accent-normal)',
                background: 'var(--bg-canvas)',
                color: 'var(--accent-normal)',
              }}
            >
              <Pin className="h-3.5 w-3.5" />
              Set Current as Target
            </button>
            {doc.targetGhost && (
              <button
                type="button"
                onClick={() => dispatch({ type: 'UPDATE_SCENARIO_META', targetGhost: null })}
                className="inline-flex items-center gap-1 rounded-md border px-2.5 py-1.5 text-[11px]"
                style={{
                  borderColor: 'var(--accent-danger)',
                  color: 'var(--accent-danger)',
                }}
              >
                <Trash2 className="h-3.5 w-3.5" /> Clear
              </button>
            )}
          </div>
          {doc.targetGhost && (
            <p className="mt-1.5 text-[11px]" style={{ color: 'var(--accent-normal)' }}>
              Active target: {doc.targetGhost.label}
              {doc.targetGhost.renderMovingTarget ? ' (Moving Spacecraft)' : ''}
            </p>
          )}
        </section>

        {/* Granular Control Locks */}
        <section
          className="rounded-lg border p-3"
          style={{
            borderColor: 'var(--border-subtle)',
            background: 'var(--surface-elevated)',
          }}
        >
          <div className="mb-2 font-semibold">Control Locks (Enforced in Dispatcher)</div>
          <div className="space-y-1.5">
            {LOCK_OPTIONS.map((opt) => (
              <label key={opt.key} className="flex cursor-pointer items-center gap-2 text-[11px]">
                <input
                  type="checkbox"
                  data-testid={`lock-${opt.key}`}
                  checked={doc.meta.locks.includes(opt.key)}
                  onChange={() => toggleLock(opt.key)}
                  className="h-3.5 w-3.5 accent-amber-400"
                />
                <span style={{ color: 'var(--text-secondary)' }}>{opt.label}</span>
              </label>
            ))}
          </div>
        </section>

        {/* Save / Share Actions */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleSaveLocal}
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-md border py-2 text-xs font-semibold"
            style={{
              borderColor: 'var(--border-strong)',
              background: 'var(--surface-elevated)',
            }}
          >
            <Save className="h-3.5 w-3.5" /> Save Locally
          </button>
          <button
            type="button"
            onClick={() => setActiveDrawer('share')}
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-md py-2 text-xs font-semibold"
            style={{
              background: 'var(--accent-primary)',
              color: '#070b14',
            }}
          >
            <Share2 className="h-3.5 w-3.5" /> Share Link
          </button>
        </div>

        {saveMessage && (
          <p className="text-center text-[11px] font-medium" style={{ color: 'var(--accent-prograde)' }}>
            {saveMessage}
          </p>
        )}

        {/* Saved Local Scenarios */}
        {savedList.length > 0 && (
          <section className="space-y-1.5">
            <div className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
              Saved Browser Scenarios ({savedList.length})
            </div>
            {savedList.map((entry) => (
              <div
                key={entry.id}
                className="flex items-center justify-between rounded-md border px-2.5 py-1.5"
                style={{
                  borderColor: 'var(--border-subtle)',
                  background: 'var(--surface-elevated)',
                }}
              >
                <span className="truncate font-medium">{entry.doc.meta.title}</span>
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    title="Load scenario"
                    onClick={() => {
                      dispatch({ type: 'LOAD_DOCUMENT', doc: entry.doc, resetTime: true });
                      setActiveDrawer('none');
                    }}
                    className="rounded p-1"
                    style={{ color: 'var(--accent-primary)' }}
                  >
                    <FolderOpen className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    title="Delete scenario"
                    onClick={() => {
                      deleteSavedScenario(entry.id);
                      setSavedList(listSavedScenarios());
                    }}
                    className="rounded p-1"
                    style={{ color: 'var(--accent-danger)' }}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </section>
        )}
      </div>
    </div>
  );
};
