import React from 'react';
import {
  Moon,
  Sun,
  Undo2,
  Redo2,
  RotateCcw,
  Presentation,
  Orbit,
  Globe,
  Info,
} from 'lucide-react';
import { useTrajectoryStore } from '../../state/store';

export const TopBar: React.FC = () => {
  const title = useTrajectoryStore((s) => s.doc.meta.title);
  const theme = useTrajectoryStore((s) => s.viewport.theme);
  const presentationMode = useTrajectoryStore((s) => s.viewport.presentationMode);
  const groundTrackOpen = useTrajectoryStore((s) => s.viewport.groundTrackOpen);
  const canUndo = useTrajectoryStore((s) => s.undoStack.length > 0);
  const canRedo = useTrajectoryStore((s) => s.redoStack.length > 0);
  const undo = useTrajectoryStore((s) => s.undo);
  const redo = useTrajectoryStore((s) => s.redo);
  const toggleTheme = useTrajectoryStore((s) => s.toggleTheme);
  const togglePresentationMode = useTrajectoryStore((s) => s.togglePresentationMode);
  const toggleGroundTrack = useTrajectoryStore((s) => s.toggleGroundTrack);
  const dispatch = useTrajectoryStore((s) => s.dispatch);

  return (
    <header
      className="flex h-12 shrink-0 items-center justify-between border-b px-3"
      style={{
        background: 'var(--surface-panel)',
        borderColor: 'var(--border-subtle)',
      }}
    >
      {/* Left: Brand & Scenario Title */}
      <div className="flex items-center gap-3">
        <div className="flex items-center gap-2 font-semibold tracking-tight">
          <Orbit className="h-5 w-5" style={{ color: 'var(--accent-primary)' }} />
          <span className="text-sm font-bold">TrajectoryStudio</span>
        </div>
        <span
          className="hidden h-4 w-px sm:inline-block"
          style={{ background: 'var(--border-strong)' }}
        />
        <span
          className="hidden truncate text-xs font-medium sm:inline-block"
          style={{ color: 'var(--text-secondary)' }}
        >
          {title}
        </span>
      </div>

      {/* Right: Actions */}
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={toggleGroundTrack}
          aria-pressed={groundTrackOpen}
          title="Toggle Synchronized 2D Ground Track Map (G)"
          className="inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium transition-colors"
          style={{
            borderColor: groundTrackOpen ? 'var(--accent-primary)' : 'var(--border-subtle)',
            background: groundTrackOpen
              ? 'color-mix(in srgb, var(--accent-primary) 18%, transparent)'
              : 'var(--surface-elevated)',
            color: groundTrackOpen ? 'var(--accent-primary)' : 'var(--text-primary)',
          }}
        >
          <Globe className="h-3.5 w-3.5" />
          <span className="hidden md:inline">Ground Track</span>
        </button>

        <button
          type="button"
          onClick={undo}
          disabled={!canUndo}
          title="Undo (Ctrl+Z)"
          aria-label="Undo"
          className="inline-flex h-8 w-8 items-center justify-center rounded-md border text-xs transition-colors disabled:opacity-40"
          style={{
            borderColor: 'var(--border-subtle)',
            background: 'var(--surface-elevated)',
            color: 'var(--text-primary)',
          }}
        >
          <Undo2 className="h-4 w-4" />
        </button>

        <button
          type="button"
          onClick={redo}
          disabled={!canRedo}
          title="Redo (Ctrl+Y)"
          aria-label="Redo"
          className="inline-flex h-8 w-8 items-center justify-center rounded-md border text-xs transition-colors disabled:opacity-40"
          style={{
            borderColor: 'var(--border-subtle)',
            background: 'var(--surface-elevated)',
            color: 'var(--text-primary)',
          }}
        >
          <Redo2 className="h-4 w-4" />
        </button>

        <button
          type="button"
          onClick={() => dispatch({ type: 'RESET_SCENARIO' })}
          title="Reset Scenario to Initial State"
          className="inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium transition-colors"
          style={{
            borderColor: 'var(--border-subtle)',
            background: 'var(--surface-elevated)',
            color: 'var(--text-primary)',
          }}
        >
          <RotateCcw className="h-3.5 w-3.5" />
          <span className="hidden md:inline">Reset</span>
        </button>

        <button
          type="button"
          onClick={togglePresentationMode}
          aria-pressed={presentationMode}
          title="Presentation / Classroom Mode (P)"
          className="inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium transition-colors"
          style={{
            borderColor: presentationMode ? 'var(--accent-primary)' : 'var(--border-subtle)',
            background: presentationMode
              ? 'color-mix(in srgb, var(--accent-primary) 18%, transparent)'
              : 'var(--surface-elevated)',
            color: presentationMode ? 'var(--accent-primary)' : 'var(--text-primary)',
          }}
        >
          <Presentation className="h-3.5 w-3.5" />
          <span className="hidden md:inline">Present</span>
        </button>

        <button
          type="button"
          onClick={toggleTheme}
          aria-label={theme === 'dark' ? 'Switch to Light Diagram Mode' : 'Switch to Dark Space Mode'}
          title={
            theme === 'dark'
              ? 'Switch to Print-Friendly Light Diagram Mode'
              : 'Switch to Dark Space Mode'
          }
          className="inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium transition-colors"
          style={{
            borderColor: 'var(--border-subtle)',
            background: 'var(--surface-elevated)',
            color: 'var(--text-primary)',
          }}
        >
          {theme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
          <span className="hidden sm:inline">{theme === 'dark' ? 'Light' : 'Dark'}</span>
        </button>

        <span
          title="Educational Simulation Only — Not for operational mission design or navigation"
          className="hidden h-8 items-center gap-1 rounded-md px-2 text-[11px] xl:inline-flex"
          style={{ color: 'var(--text-muted)' }}
        >
          <Info className="h-3.5 w-3.5" />
          <span>Educational Sim</span>
        </span>
      </div>
    </header>
  );
};
