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
  GraduationCap,
  Wrench,
  Share2,
  Satellite,
  Sparkles,
  Info,
  Compass,
} from 'lucide-react';
import { useTrajectoryStore } from '../../state/store';

export const TopBar: React.FC = () => {
  const title = useTrajectoryStore((s) => s.doc.meta.title);
  const mode = useTrajectoryStore((s) => s.doc.meta.mode);
  const physicsModelId = useTrajectoryStore((s) => s.doc.physicsModelId);
  const theme = useTrajectoryStore((s) => s.viewport.theme);
  const presentationMode = useTrajectoryStore((s) => s.viewport.presentationMode);
  const groundTrackOpen = useTrajectoryStore((s) => s.viewport.groundTrackOpen);
  const activeDrawer = useTrajectoryStore((s) => s.viewport.activeDrawer);
  const uiTourActive = useTrajectoryStore((s) => s.viewport.uiTourStepIndex !== null);
  const canUndo = useTrajectoryStore((s) => s.undoStack.length > 0);
  const canRedo = useTrajectoryStore((s) => s.redoStack.length > 0);
  const undo = useTrajectoryStore((s) => s.undo);
  const redo = useTrajectoryStore((s) => s.redo);
  const toggleTheme = useTrajectoryStore((s) => s.toggleTheme);
  const togglePresentationMode = useTrajectoryStore((s) => s.togglePresentationMode);
  const toggleGroundTrack = useTrajectoryStore((s) => s.toggleGroundTrack);
  const setActiveDrawer = useTrajectoryStore((s) => s.setActiveDrawer);
  const startUiTour = useTrajectoryStore((s) => s.startUiTour);
  const dispatch = useTrajectoryStore((s) => s.dispatch);

  const toggleDrawer = (drawer: 'lessons' | 'educator' | 'presets' | 'share' | 'about') => {
    setActiveDrawer(activeDrawer === drawer ? 'none' : drawer);
  };

  const isAdvanced = mode === 'advanced';

  const handleToggleMode = () => {
    const nextMode = isAdvanced ? 'basic' : 'advanced';
    dispatch({ type: 'SET_MODE', mode: nextMode });
    if (nextMode === 'basic' && activeDrawer === 'presets') {
      setActiveDrawer('none');
    }
  };

  return (
    <header
      className="flex h-12 shrink-0 items-center justify-between gap-2 border-b px-3"
      style={{
        background: 'var(--surface-panel)',
        borderColor: 'var(--border-subtle)',
      }}
    >
      {/* Left: Brand & Scenario Title */}
      <div className="flex min-w-0 items-center gap-3">
        <button
          type="button"
          onClick={() => toggleDrawer('about')}
          title="About TrajectoryStudio"
          className="flex shrink-0 items-center gap-2 rounded-md px-1 py-0.5 font-semibold tracking-tight transition-opacity hover:opacity-85"
        >
          <Orbit className="h-5 w-5" style={{ color: 'var(--accent-primary)' }} />
          <span className="text-sm font-bold">TrajectoryStudio</span>
        </button>
        <span
          className="hidden h-4 w-px shrink-0 sm:inline-block"
          style={{ background: 'var(--border-strong)' }}
        />
        <span
          data-testid="scenario-title"
          className="hidden truncate text-xs font-medium sm:inline-block"
          style={{ color: 'var(--text-secondary)' }}
        >
          {title}
        </span>
      </div>

      {/* Right: Actions */}
      <div className="flex shrink-0 items-center gap-1.5">
        {/* Progressive Disclosure Gate: Basic <-> Advanced Mode (FR-10) */}
        <button
          type="button"
          onClick={handleToggleMode}
          aria-pressed={isAdvanced}
          data-testid="toggle-advanced-mode"
          title="Toggle Basic vs. Advanced Mode (unlocks Real-World Presets, TLE/SGP4 & J₂ RK45)"
          className="inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-xs font-semibold transition-colors"
          style={{
            borderColor: isAdvanced ? 'var(--accent-warning)' : 'var(--border-subtle)',
            background: isAdvanced
              ? 'color-mix(in srgb, var(--accent-warning) 16%, transparent)'
              : 'var(--surface-elevated)',
            color: isAdvanced ? 'var(--accent-warning)' : 'var(--text-secondary)',
          }}
        >
          <Sparkles className="h-3.5 w-3.5" />
          <span>{isAdvanced ? 'Advanced' : 'Basic'}</span>
          {isAdvanced && physicsModelId !== 'keplerian' && (
            <span
              className="rounded px-1 py-0.2 font-mono text-[10px]"
              style={{
                background: 'var(--bg-canvas)',
                color: 'var(--accent-warning)',
              }}
            >
              {physicsModelId === 'sgp4'
                ? 'SGP4'
                : physicsModelId === 'patched_conics'
                  ? 'Patched'
                  : physicsModelId === 'nbody_rk45'
                    ? 'CR3BP'
                    : physicsModelId === 'nbody_yoshida'
                      ? 'Yoshida'
                      : 'J₂'}
            </span>
          )}
        </button>

        {isAdvanced && (
          <button
            type="button"
            onClick={() => toggleDrawer('presets')}
            aria-pressed={activeDrawer === 'presets'}
            data-testid="btn-presets"
            title="Real-World Orbit Presets, TLE / SGP4 Importer & Physics Engine"
            className="inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium transition-colors"
            style={{
              borderColor:
                activeDrawer === 'presets' ? 'var(--accent-warning)' : 'var(--border-subtle)',
              background:
                activeDrawer === 'presets'
                  ? 'color-mix(in srgb, var(--accent-warning) 18%, transparent)'
                  : 'var(--surface-elevated)',
              color: activeDrawer === 'presets' ? 'var(--accent-warning)' : 'var(--text-primary)',
            }}
          >
            <Satellite className="h-3.5 w-3.5" />
            <span className="hidden lg:inline">Presets / TLE</span>
          </button>
        )}

        <button
          type="button"
          onClick={startUiTour}
          aria-pressed={uiTourActive}
          data-testid="btn-ui-tour"
          title="Take a 60-second interactive UI Tour of TrajectoryStudio"
          className="inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-xs font-semibold transition-colors"
          style={{
            borderColor: 'var(--accent-primary)',
            background: uiTourActive
              ? 'var(--accent-primary)'
              : 'color-mix(in srgb, var(--accent-primary) 16%, var(--surface-elevated))',
            color: uiTourActive ? '#070b14' : 'var(--accent-primary)',
          }}
        >
          <Compass className="h-3.5 w-3.5" />
          <span>UI Tour</span>
        </button>

        <button
          type="button"
          onClick={() => toggleDrawer('lessons')}
          aria-pressed={activeDrawer === 'lessons'}
          data-testid="btn-lessons"
          title="Guided Orbital Mechanics Lessons"
          className="inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium transition-colors"
          style={{
            borderColor: activeDrawer === 'lessons' ? 'var(--accent-primary)' : 'var(--border-subtle)',
            background:
              activeDrawer === 'lessons'
                ? 'color-mix(in srgb, var(--accent-primary) 18%, transparent)'
                : 'var(--surface-elevated)',
            color: activeDrawer === 'lessons' ? 'var(--accent-primary)' : 'var(--text-primary)',
          }}
        >
          <GraduationCap className="h-3.5 w-3.5" />
          <span className="hidden lg:inline">Lessons</span>
        </button>

        <button
          type="button"
          onClick={() => toggleDrawer('educator')}
          aria-pressed={activeDrawer === 'educator'}
          data-testid="btn-educator"
          title="Educator Scenario Builder & Control Locks"
          className="inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium transition-colors"
          style={{
            borderColor: activeDrawer === 'educator' ? 'var(--accent-primary)' : 'var(--border-subtle)',
            background:
              activeDrawer === 'educator'
                ? 'color-mix(in srgb, var(--accent-primary) 18%, transparent)'
                : 'var(--surface-elevated)',
            color: activeDrawer === 'educator' ? 'var(--accent-primary)' : 'var(--text-primary)',
          }}
        >
          <Wrench className="h-3.5 w-3.5" />
          <span className="hidden xl:inline">Author</span>
        </button>

        <button
          type="button"
          onClick={() => toggleDrawer('share')}
          aria-pressed={activeDrawer === 'share'}
          data-testid="btn-share"
          title="Share URL or Export/Import .trajectory.json"
          className="inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium transition-colors"
          style={{
            borderColor: activeDrawer === 'share' ? 'var(--accent-primary)' : 'var(--border-subtle)',
            background:
              activeDrawer === 'share'
                ? 'color-mix(in srgb, var(--accent-primary) 18%, transparent)'
                : 'var(--surface-elevated)',
            color: activeDrawer === 'share' ? 'var(--accent-primary)' : 'var(--text-primary)',
          }}
        >
          <Share2 className="h-3.5 w-3.5" />
          <span className="hidden lg:inline">Share</span>
        </button>

        <span className="hidden h-4 w-px sm:inline-block" style={{ background: 'var(--border-strong)' }} />

        <button
          type="button"
          onClick={toggleGroundTrack}
          aria-pressed={groundTrackOpen}
          data-testid="btn-ground-track"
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
          <span className="hidden xl:inline">Ground Track</span>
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
          className="inline-flex h-8 items-center gap-1.5 rounded-md border px-2 text-xs font-medium transition-colors"
          style={{
            borderColor: 'var(--border-subtle)',
            background: 'var(--surface-elevated)',
            color: 'var(--text-primary)',
          }}
        >
          <RotateCcw className="h-3.5 w-3.5" />
          <span className="hidden xl:inline">Reset</span>
        </button>

        <button
          type="button"
          onClick={togglePresentationMode}
          aria-pressed={presentationMode}
          title="Presentation / Classroom Mode (P)"
          className="inline-flex h-8 items-center gap-1.5 rounded-md border px-2 text-xs font-medium transition-colors"
          style={{
            borderColor: presentationMode ? 'var(--accent-primary)' : 'var(--border-subtle)',
            background: presentationMode
              ? 'color-mix(in srgb, var(--accent-primary) 18%, transparent)'
              : 'var(--surface-elevated)',
            color: presentationMode ? 'var(--accent-primary)' : 'var(--text-primary)',
          }}
        >
          <Presentation className="h-3.5 w-3.5" />
          <span className="hidden xl:inline">Present</span>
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
          className="inline-flex h-8 items-center gap-1.5 rounded-md border px-2 text-xs font-medium transition-colors"
          style={{
            borderColor: 'var(--border-subtle)',
            background: 'var(--surface-elevated)',
            color: 'var(--text-primary)',
          }}
        >
          {theme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
          <span className="hidden md:inline">{theme === 'dark' ? 'Light' : 'Dark'}</span>
        </button>

        <button
          type="button"
          onClick={() => toggleDrawer('about')}
          aria-pressed={activeDrawer === 'about'}
          aria-label="About TrajectoryStudio"
          data-testid="btn-about"
          title="About TrajectoryStudio & Author Credits"
          className="inline-flex h-8 w-8 items-center justify-center rounded-md border text-xs transition-colors"
          style={{
            borderColor: activeDrawer === 'about' ? 'var(--accent-primary)' : 'var(--border-subtle)',
            background:
              activeDrawer === 'about'
                ? 'color-mix(in srgb, var(--accent-primary) 18%, transparent)'
                : 'var(--surface-elevated)',
            color: activeDrawer === 'about' ? 'var(--accent-primary)' : 'var(--text-primary)',
          }}
        >
          <Info className="h-4 w-4" />
        </button>
      </div>
    </header>
  );
};
