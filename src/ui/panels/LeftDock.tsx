import React, { useEffect, useRef } from 'react';
import { Sliders, Flame } from 'lucide-react';
import { useTrajectoryStore } from '../../state/store';
import { CoePanel } from './CoePanel';
import { ManeuverPanel } from './ManeuverPanel';

export const LeftDock: React.FC = () => {
  const tab = useTrajectoryStore((s) => s.viewport.leftDockTab);
  const setTab = useTrajectoryStore((s) => s.setLeftDockTab);
  const nodeCount = useTrajectoryStore((s) => s.doc.maneuverLedger.length);
  const selectedNodeId = useTrajectoryStore((s) => s.viewport.selectedNodeId);
  const prevNodeCountRef = useRef(nodeCount);

  // Auto-switch to Maneuvers tab when a user clicks the 3D orbit to create or select a node
  useEffect(() => {
    if (nodeCount > prevNodeCountRef.current || selectedNodeId) {
      setTab('maneuvers');
    }
    prevNodeCountRef.current = nodeCount;
  }, [nodeCount, selectedNodeId, setTab]);

  return (
    <aside
      data-testid="left-dock"
      className="flex h-full w-80 shrink-0 flex-col border-r"
      style={{
        background: 'var(--surface-panel)',
        borderColor: 'var(--border-subtle)',
      }}
    >
      {/* Left Dock Tabs */}
      <div
        role="tablist"
        aria-label="Orbit and maneuver controls"
        className="grid shrink-0 grid-cols-2 border-b"
        style={{ borderColor: 'var(--border-subtle)' }}
      >
        <button
          role="tab"
          type="button"
          data-testid="tab-coe"
          aria-selected={tab === 'coe'}
          onClick={() => setTab('coe')}
          className="flex items-center justify-center gap-1.5 border-b-2 py-2.5 text-xs font-semibold transition-colors"
          style={{
            borderColor: tab === 'coe' ? 'var(--accent-primary)' : 'transparent',
            color: tab === 'coe' ? 'var(--accent-primary)' : 'var(--text-muted)',
          }}
        >
          <Sliders className="h-3.5 w-3.5" />
          <span>6 Elements</span>
        </button>
        <button
          role="tab"
          type="button"
          data-testid="tab-maneuvers"
          aria-selected={tab === 'maneuvers'}
          onClick={() => setTab('maneuvers')}
          className="flex items-center justify-center gap-1.5 border-b-2 py-2.5 text-xs font-semibold transition-colors"
          style={{
            borderColor: tab === 'maneuvers' ? 'var(--accent-warning)' : 'transparent',
            color: tab === 'maneuvers' ? 'var(--accent-warning)' : 'var(--text-muted)',
          }}
        >
          <Flame className="h-3.5 w-3.5" />
          <span>Maneuvers</span>
          {nodeCount > 0 && (
            <span
              className="rounded-full px-1.5 py-0.2 font-mono text-[10px] font-bold"
              style={{
                background: 'color-mix(in srgb, var(--accent-warning) 20%, transparent)',
                color: 'var(--accent-warning)',
              }}
            >
              {nodeCount}
            </span>
          )}
        </button>
      </div>

      {tab === 'coe' ? <CoePanel /> : <ManeuverPanel />}
    </aside>
  );
};
