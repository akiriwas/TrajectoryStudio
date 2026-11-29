import React, { useMemo, useState } from 'react';
import {
  Flame,
  Trash2,
  ChevronLeft,
  ChevronRight,
  CheckCircle2,
  AlertTriangle,
  Lock,
  Crosshair,
  Plus,
} from 'lucide-react';
import { useTrajectoryStore } from '../../state/store';
import { computeDerivedView } from '../../state/selectors';
import { ManeuverGlyph } from '../components/ManeuverGlyph';
import { NumericSlider } from '../components/NumericSlider';
import type { BurnAxisKey, QuickNodeMarker } from '../../state/types';

function formatRelTime(sec: number): string {
  const sign = sec < 0 ? '-' : '+';
  const abs = Math.abs(sec);
  const h = Math.floor(abs / 3600);
  const m = Math.floor((abs % 3600) / 60);
  const s = Math.floor(abs % 60);
  return `T${sign}${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

const QUICK_MARKERS: { marker: QuickNodeMarker; label: string }[] = [
  { marker: 'periapsis', label: '+ Pe' },
  { marker: 'apoapsis', label: '+ Ap' },
  { marker: 'asc_node', label: '+ AN' },
  { marker: 'desc_node', label: '+ DN' },
  { marker: 'now', label: '+ Now' },
];

export const ManeuverPanel: React.FC = () => {
  const doc = useTrajectoryStore((s) => s.doc);
  const simTimeSec = useTrajectoryStore((s) => s.viewport.simTimeSec);
  const selectedNodeId = useTrajectoryStore((s) => s.viewport.selectedNodeId);
  const baselineGhost = useTrajectoryStore((s) => s.viewport.editingBaselineGhost);
  const numericalCache = useTrajectoryStore((s) => s.viewport.numericalSegmentCache);
  const activeStationId = useTrajectoryStore((s) => s.viewport.activeStationId);
  const activeTargetId = useTrajectoryStore((s) => s.viewport.activeTargetId);
  const rendezvousLookaheadOrbits = useTrajectoryStore((s) => s.viewport.rendezvousLookaheadOrbits);
  const dispatch = useTrajectoryStore((s) => s.dispatch);
  const selectNode = useTrajectoryStore((s) => s.selectNode);
  const beginTransaction = useTrajectoryStore((s) => s.beginTransaction);
  const commitTransaction = useTrajectoryStore((s) => s.commitTransaction);
  const setActiveBurnAxis = useTrajectoryStore((s) => s.setActiveBurnAxis);
  const setSimTime = useTrajectoryStore((s) => s.setSimTime);

  const [spawnLabel, setSpawnLabel] = useState('Target Station');
  const [spawnAltKm, setSpawnAltKm] = useState(420);
  const [spawnPhaseDeg, setSpawnPhaseDeg] = useState(20);

  const view = useMemo(
    () =>
      computeDerivedView(
        doc,
        simTimeSec,
        baselineGhost,
        numericalCache,
        activeStationId,
        activeTargetId,
        rendezvousLookaheadOrbits
      ),
    [
      doc,
      simTimeSec,
      baselineGhost,
      numericalCache,
      activeStationId,
      activeTargetId,
      rendezvousLookaheadOrbits,
    ]
  );

  const locks = doc.meta.locks;
  const addLocked = locks.includes('maneuvers.all') || locks.includes('maneuvers.add');
  const editLocked = locks.includes('maneuvers.all') || locks.includes('maneuvers.edit');
  const deleteLocked = locks.includes('maneuvers.all') || locks.includes('maneuvers.delete');

  const selectedEval =
    view.evaluatedNodes.find((en) => en.node.id === selectedNodeId) ??
    view.evaluatedNodes[0] ??
    null;

  const updateAxis = (nodeId: string, currentDv: readonly [number, number, number], idx: 0 | 1 | 2, val: number) => {
    const next: [number, number, number] = [currentDv[0], currentDv[1], currentDv[2]];
    next[idx] = val;
    dispatch({ type: 'UPDATE_MANEUVER_NODE', id: nodeId, dvVnb: next });
  };

  const makeAxisHover = (axis: BurnAxisKey) => (hovered: boolean) => {
    setActiveBurnAxis(hovered ? axis : null);
  };

  const segBefore = selectedEval ? view.segments[selectedEval.segmentBeforeIndex] : null;
  const timeWindowSec = segBefore?.elements.periodSec ?? 7200;
  const minNodeTime = Math.max(doc.initialState.epochSec, simTimeSec);
  const maxNodeTime = Math.max(
    minNodeTime + timeWindowSec * 2,
    (selectedEval?.node.burnEpochSec ?? minNodeTime) + timeWindowSec
  );

  return (
    <div className="flex flex-1 flex-col overflow-y-auto p-3 space-y-3">
      {/* Quick-Add Toolbar */}
      <div
        className="rounded-lg border p-2.5"
        style={{
          borderColor: 'var(--border-subtle)',
          background: 'var(--surface-elevated)',
        }}
      >
        <div className="mb-1.5 flex items-center justify-between">
          <span className="text-xs font-semibold">Add Burn Node</span>
          {addLocked && <Lock className="h-3 w-3" style={{ color: 'var(--text-muted)' }} />}
        </div>
        <div className="grid grid-cols-5 gap-1">
          {QUICK_MARKERS.map((q) => (
            <button
              key={q.marker}
              type="button"
              disabled={addLocked}
              data-testid={`add-node-${q.marker}`}
              onClick={() => dispatch({ type: 'ADD_MANEUVER_AT_MARKER', marker: q.marker })}
              className="rounded border py-1 font-mono text-[11px] font-semibold transition-colors disabled:opacity-40"
              style={{
                borderColor: 'var(--border-strong)',
                background: 'var(--bg-canvas)',
                color: 'var(--text-primary)',
              }}
            >
              {q.label}
            </button>
          ))}
        </div>
        <p className="mt-1.5 text-[11px]" style={{ color: 'var(--text-muted)' }}>
          Tip: Click anywhere on the 3D orbit to drop a burn node, then drag its 6 VNB handles (hold{' '}
          <kbd className="rounded border px-1 font-mono text-[10px]">Shift</kbd> for fine control).
        </p>
      </div>

      {/* Total Mission Delta-V + Bake */}
      {view.evaluatedNodes.length > 0 && (
        <div
          className="flex items-center justify-between rounded-lg border px-3 py-2"
          style={{
            borderColor: 'var(--accent-warning)',
            background: 'color-mix(in srgb, var(--accent-warning) 10%, transparent)',
          }}
        >
          <div>
            <div className="text-[10px] font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
              Total Planned Δv
            </div>
            <div
              data-testid="total-dv-readout"
              className="tabular-nums font-mono text-sm font-bold"
              style={{ color: 'var(--accent-warning)' }}
            >
              {view.totalDvMps >= 1000
                ? `${(view.totalDvMps / 1000).toFixed(3)} km/s`
                : `${view.totalDvMps.toFixed(1)} m/s`}
            </div>
          </div>

          <button
            type="button"
            disabled={editLocked}
            onClick={() => dispatch({ type: 'BAKE_EXECUTED_BURNS' })}
            title="Collapse burns into a new baseline orbit (Undoable)"
            className="inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-semibold disabled:opacity-40"
            style={{
              borderColor: 'var(--accent-warning)',
              background: 'var(--bg-canvas)',
              color: 'var(--accent-warning)',
            }}
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            Bake Burn
          </button>
        </div>
      )}

      {/* Chronological Ledger Node List */}
      {view.evaluatedNodes.length === 0 ? (
        <div
          className="rounded-lg border border-dashed p-4 text-center text-xs"
          style={{
            borderColor: 'var(--border-strong)',
            color: 'var(--text-muted)',
          }}
        >
          <Flame className="mx-auto mb-1.5 h-5 w-5 opacity-60" />
          No maneuver nodes planned yet. Use <strong>+ Pe / + Ap</strong> above or click directly on
          the orbit in 3D space.
        </div>
      ) : (
        <div className="space-y-1.5">
          {view.evaluatedNodes.map((evNode, idx) => {
            const isSelected = selectedEval?.node.id === evNode.node.id;
            const isExecuted = evNode.node.burnEpochSec <= simTimeSec && evNode.status === 'active';
            const isUnreachable = evNode.status === 'unreachable_after_impact';
            return (
              <div
                key={evNode.node.id}
                onClick={() => selectNode(evNode.node.id)}
                className="flex cursor-pointer items-center justify-between rounded-lg border px-2.5 py-2 text-xs transition-colors"
                style={{
                  borderColor: isUnreachable
                    ? 'var(--accent-danger)'
                    : isSelected
                      ? 'var(--accent-warning)'
                      : 'var(--border-subtle)',
                  background: isSelected
                    ? 'color-mix(in srgb, var(--accent-warning) 12%, var(--surface-elevated))'
                    : 'var(--surface-elevated)',
                }}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 font-semibold">
                    <span className="truncate">{evNode.node.label ?? `Burn #${idx + 1}`}</span>
                    {isUnreachable && (
                      <span
                        className="inline-flex items-center gap-0.5 rounded px-1 py-0.5 text-[10px]"
                        style={{ color: 'var(--accent-danger)' }}
                        title="Upstream trajectory impacts planet before this burn"
                      >
                        <AlertTriangle className="h-3 w-3" /> Unreachable
                      </span>
                    )}
                    {isExecuted && (
                      <span
                        className="rounded px-1 py-0.5 text-[10px]"
                        style={{
                          background: 'color-mix(in srgb, var(--accent-prograde) 18%, transparent)',
                          color: 'var(--accent-prograde)',
                        }}
                      >
                        Executed
                      </span>
                    )}
                  </div>
                  <div className="tabular-nums font-mono text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    {formatRelTime(evNode.node.burnEpochSec - doc.scenarioEpochSec)} ·{' '}
                    {evNode.dvMagnitude.toFixed(1)} m/s
                  </div>
                </div>

                <button
                  type="button"
                  disabled={deleteLocked}
                  aria-label={`Delete ${evNode.node.label ?? 'burn node'}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    dispatch({ type: 'DELETE_MANEUVER_NODE', id: evNode.node.id });
                  }}
                  className="rounded p-1 opacity-70 hover:opacity-100 disabled:opacity-30"
                  style={{ color: 'var(--accent-danger)' }}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* Selected Node Precision VNB Sliders & Timing */}
      {selectedEval && (
        <div className="space-y-2 pt-1">
          <div className="flex items-center justify-between">
            <h3 className="text-[11px] font-bold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
              Burn Vector (VNB Frame)
            </h3>
            <button
              type="button"
              onClick={() => setSimTime(selectedEval.node.burnEpochSec)}
              className="text-[11px] font-medium underline"
              style={{ color: 'var(--accent-primary)' }}
            >
              Jump to Burn
            </button>
          </div>

          {/* Prograde / Retrograde */}
          <div className="relative">
            <div className="mb-1 flex items-center gap-1.5 text-[11px] font-medium" style={{ color: 'var(--accent-prograde)' }}>
              <ManeuverGlyph axis={selectedEval.node.dvVnb[0] >= 0 ? 'prograde' : 'retrograde'} className="h-3.5 w-3.5" />
              <span>Prograde (+) / Retrograde (−)</span>
            </div>
            <NumericSlider
              id="mn-prograde"
              symbol="v̂"
              label="Prograde"
              unit="m/s"
              value={selectedEval.node.dvVnb[0]}
              min={-5000}
              max={5000}
              step={5}
              decimals={1}
              accentColor="var(--accent-prograde)"
              locked={editLocked}
              onHoverChange={makeAxisHover(selectedEval.node.dvVnb[0] >= 0 ? 'prograde' : 'retrograde')}
              onDragStart={() => beginTransaction('Edit Prograde Δv', undefined, 'prograde')}
              onDragEnd={() => commitTransaction()}
              onChange={(val) => updateAxis(selectedEval.node.id, selectedEval.node.dvVnb, 0, val)}
            />
          </div>

          {/* Normal / Anti-Normal */}
          <div className="relative">
            <div className="mb-1 flex items-center gap-1.5 text-[11px] font-medium" style={{ color: 'var(--accent-normal)' }}>
              <ManeuverGlyph axis={selectedEval.node.dvVnb[1] >= 0 ? 'normal' : 'antinormal'} className="h-3.5 w-3.5" />
              <span>Normal (+) / Anti-Normal (−)</span>
            </div>
            <NumericSlider
              id="mn-normal"
              symbol="n̂"
              label="Normal"
              unit="m/s"
              value={selectedEval.node.dvVnb[1]}
              min={-5000}
              max={5000}
              step={5}
              decimals={1}
              accentColor="var(--accent-normal)"
              locked={editLocked}
              onHoverChange={makeAxisHover(selectedEval.node.dvVnb[1] >= 0 ? 'normal' : 'antinormal')}
              onDragStart={() => beginTransaction('Edit Normal Δv', undefined, 'normal')}
              onDragEnd={() => commitTransaction()}
              onChange={(val) => updateAxis(selectedEval.node.id, selectedEval.node.dvVnb, 1, val)}
            />
          </div>

          {/* Radial Out / Radial In */}
          <div className="relative">
            <div className="mb-1 flex items-center gap-1.5 text-[11px] font-medium" style={{ color: 'var(--accent-primary)' }}>
              <ManeuverGlyph axis={selectedEval.node.dvVnb[2] >= 0 ? 'radial_out' : 'radial_in'} className="h-3.5 w-3.5" />
              <span>Radial Out (+) / Radial In (−)</span>
            </div>
            <NumericSlider
              id="mn-radial"
              symbol="b̂"
              label="Radial Out"
              unit="m/s"
              value={selectedEval.node.dvVnb[2]}
              min={-5000}
              max={5000}
              step={5}
              decimals={1}
              accentColor="var(--accent-primary)"
              locked={editLocked}
              onHoverChange={makeAxisHover(selectedEval.node.dvVnb[2] >= 0 ? 'radial_out' : 'radial_in')}
              onDragStart={() => beginTransaction('Edit Radial Δv', undefined, 'radial_out')}
              onDragEnd={() => commitTransaction()}
              onChange={(val) => updateAxis(selectedEval.node.id, selectedEval.node.dvVnb, 2, val)}
            />
          </div>

          {/* Burn Timing + ±1 Orbit Stepping */}
          <div
            className="rounded-lg border p-2.5"
            style={{
              borderColor: 'var(--border-subtle)',
              background: 'var(--surface-elevated)',
            }}
          >
            <div className="mb-1.5 flex items-center justify-between text-xs">
              <span className="font-medium">Burn Epoch</span>
              <span className="tabular-nums font-mono text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                {formatRelTime(selectedEval.node.burnEpochSec - doc.scenarioEpochSec)}
              </span>
            </div>

            <input
              aria-label="Burn timing epoch"
              type="range"
              className="ts-slider"
              disabled={editLocked}
              min={minNodeTime}
              max={maxNodeTime}
              step={Math.max(1, Math.round(timeWindowSec / 360))}
              value={selectedEval.node.burnEpochSec}
              onPointerDown={() => beginTransaction('Slide maneuver time')}
              onPointerUp={() => commitTransaction()}
              onChange={(e) =>
                dispatch({
                  type: 'UPDATE_MANEUVER_NODE',
                  id: selectedEval.node.id,
                  burnEpochSec: Number(e.target.value),
                })
              }
            />

            <div className="mt-2 flex items-center gap-1.5">
              <button
                type="button"
                disabled={editLocked}
                onClick={() =>
                  dispatch({ type: 'STEP_MANEUVER_ORBIT', id: selectedEval.node.id, deltaOrbits: -1 })
                }
                className="inline-flex flex-1 items-center justify-center gap-1 rounded border py-1 text-[11px] font-medium disabled:opacity-40"
                style={{
                  borderColor: 'var(--border-strong)',
                  background: 'var(--bg-canvas)',
                }}
              >
                <ChevronLeft className="h-3.5 w-3.5" /> −1 Orbit
              </button>
              <button
                type="button"
                disabled={editLocked}
                onClick={() =>
                  dispatch({ type: 'STEP_MANEUVER_ORBIT', id: selectedEval.node.id, deltaOrbits: 1 })
                }
                className="inline-flex flex-1 items-center justify-center gap-1 rounded border py-1 text-[11px] font-medium disabled:opacity-40"
                style={{
                  borderColor: 'var(--border-strong)',
                  background: 'var(--bg-canvas)',
                }}
              >
                +1 Orbit <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Rendezvous Target Spawner (Sandbox LEO / Lunar Orbit) */}
      {(doc.physicsModelId === 'keplerian' || doc.physicsModelId === 'patched_conics') &&
        !doc.meta.activeLessonId && (
          <div
            className="space-y-2 rounded-lg border p-2.5 text-xs"
            style={{
              borderColor: 'var(--border-subtle)',
              background: 'var(--surface-elevated)',
            }}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 font-semibold">
                <Crosshair className="h-3.5 w-3.5" style={{ color: 'var(--accent-normal)' }} />
                <span>Rendezvous Targets</span>
              </div>
              {(doc.rendezvousTargets?.length ?? 0) > 0 && (
                <button
                  type="button"
                  onClick={() => dispatch({ type: 'CLEAR_RENDEZVOUS_TARGETS' })}
                  className="text-[10px] hover:underline"
                  style={{ color: 'var(--accent-danger)' }}
                >
                  Clear All
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 gap-1.5 text-[11px]">
              <label className="col-span-2 block">
                <span className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                  Target Name
                </span>
                <input
                  type="text"
                  value={spawnLabel}
                  onChange={(e) => setSpawnLabel(e.target.value)}
                  className="mt-0.5 w-full rounded border px-2 py-1 text-xs"
                  style={{
                    borderColor: 'var(--border-strong)',
                    background: 'var(--bg-canvas)',
                    color: 'var(--text-primary)',
                  }}
                />
              </label>
              <label className="block">
                <span className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                  Alt (km)
                </span>
                <input
                  type="number"
                  min={50}
                  max={50000}
                  step={10}
                  value={spawnAltKm}
                  onChange={(e) => setSpawnAltKm(Number(e.target.value))}
                  className="mt-0.5 w-full rounded border px-2 py-1 font-mono text-xs"
                  style={{
                    borderColor: 'var(--border-strong)',
                    background: 'var(--bg-canvas)',
                    color: 'var(--text-primary)',
                  }}
                />
              </label>
              <label className="block">
                <span className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                  Phase (+Ahead °)
                </span>
                <input
                  type="number"
                  min={-180}
                  max={180}
                  step={5}
                  value={spawnPhaseDeg}
                  onChange={(e) => setSpawnPhaseDeg(Number(e.target.value))}
                  className="mt-0.5 w-full rounded border px-2 py-1 font-mono text-xs"
                  style={{
                    borderColor: 'var(--border-strong)',
                    background: 'var(--bg-canvas)',
                    color: 'var(--text-primary)',
                  }}
                />
              </label>
            </div>

            <button
              type="button"
              data-testid="spawn-rpo-target-btn"
              onClick={() =>
                dispatch({
                  type: 'ADD_RENDEZVOUS_TARGET',
                  label: `${spawnLabel} (${spawnAltKm} km)`,
                  altitudeKm: spawnAltKm,
                  phaseOffsetDeg: spawnPhaseDeg,
                })
              }
              className="inline-flex w-full items-center justify-center gap-1 rounded-md border py-1.5 text-[11px] font-semibold"
              style={{
                borderColor: 'var(--accent-normal)',
                background: 'color-mix(in srgb, var(--accent-normal) 14%, var(--bg-canvas))',
                color: 'var(--accent-normal)',
              }}
            >
              <Plus className="h-3.5 w-3.5" />
              Spawn Co-Planar Target
            </button>
          </div>
        )}
    </div>
  );
};
