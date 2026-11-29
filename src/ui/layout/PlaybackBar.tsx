import React from 'react';
import { Play, Pause, RotateCcw, FastForward, Rewind } from 'lucide-react';
import { useTrajectoryStore } from '../../state/store';
import { j2000SecToUtcIso } from '../../physics/validation/tleParser';

const BASE_WARP_STEPS = [-5000, -1000, -200, -50, -10, 1, 10, 50, 200, 1000, 5000, 20000];
const MULTI_BODY_WARP_STEPS = [
  -500_000, -50_000, -10_000, -1000, -200, -50, 1, 50, 200, 1000, 10_000, 20_000, 100_000, 500_000,
  1_000_000,
];

function formatWarp(warp: number): string {
  const abs = Math.abs(warp);
  const sign = warp < 0 ? '-' : '';
  if (abs >= 1_000_000) return `${sign}${(abs / 1_000_000).toFixed(abs % 1_000_000 === 0 ? 0 : 1)}M×`;
  if (abs >= 10_000) return `${sign}${Math.round(abs / 1000)}k×`;
  return `${warp}×`;
}

function formatMet(elapsedSec: number): string {
  const sign = elapsedSec < 0 ? '-' : '+';
  const abs = Math.abs(elapsedSec);
  const days = Math.floor(abs / 86400);
  const hrs = Math.floor((abs % 86400) / 3600);
  const mins = Math.floor((abs % 3600) / 60);
  const secs = Math.floor(abs % 60);
  const dayStr = days > 0 ? `${days}d ` : '';
  return `T${sign} ${dayStr}${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export const PlaybackBar: React.FC = () => {
  const scenarioEpochSec = useTrajectoryStore((s) => s.doc.scenarioEpochSec);
  const physicsModelId = useTrajectoryStore((s) => s.doc.physicsModelId);
  const bodySystemId = useTrajectoryStore((s) => s.doc.bodySystemId);
  const simTimeSec = useTrajectoryStore((s) => s.viewport.simTimeSec);
  const isPlaying = useTrajectoryStore((s) => s.viewport.isPlaying);
  const timeWarp = useTrajectoryStore((s) => s.viewport.timeWarp);
  const togglePlay = useTrajectoryStore((s) => s.togglePlay);
  const resetTime = useTrajectoryStore((s) => s.resetTime);
  const setTimeWarp = useTrajectoryStore((s) => s.setTimeWarp);

  const warpSteps = bodySystemId === 'earth_only' ? BASE_WARP_STEPS : MULTI_BODY_WARP_STEPS;

  const stepWarp = (dir: -1 | 1) => {
    const idx = warpSteps.findIndex((w) => w >= timeWarp);
    const cur = idx === -1 ? warpSteps.length - 1 : idx;
    const next = Math.max(0, Math.min(warpSteps.length - 1, cur + dir));
    setTimeWarp(warpSteps[next]!);
  };

  return (
    <div
      data-testid="playback-bar"
      className="pointer-events-auto absolute bottom-3 left-1/2 z-20 flex -translate-x-1/2 items-center gap-2 rounded-xl border px-3 py-1.5 shadow-lg backdrop-blur"
      style={{
        background: 'var(--surface-panel)',
        borderColor: 'var(--border-subtle)',
      }}
    >
      <button
        type="button"
        onClick={resetTime}
        title="Reset Time to Initial Epoch"
        aria-label="Reset Time"
        className="inline-flex h-7 w-7 items-center justify-center rounded-md border"
        style={{
          borderColor: 'var(--border-subtle)',
          background: 'var(--surface-elevated)',
        }}
      >
        <RotateCcw className="h-3.5 w-3.5" />
      </button>

      <button
        type="button"
        onClick={() => stepWarp(-1)}
        title="Slower / Reverse Time Warp (,)"
        aria-label="Decrease Time Warp"
        className="inline-flex h-7 w-7 items-center justify-center rounded-md border"
        style={{
          borderColor: 'var(--border-subtle)',
          background: 'var(--surface-elevated)',
        }}
      >
        <Rewind className="h-3.5 w-3.5" />
      </button>

      <button
        type="button"
        onClick={togglePlay}
        title="Play / Pause (Space)"
        aria-label={isPlaying ? 'Pause Simulation' : 'Play Simulation'}
        className="inline-flex h-8 w-8 items-center justify-center rounded-full font-semibold"
        style={{
          background: 'var(--accent-primary)',
          color: '#070b14',
        }}
      >
        {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4 translate-x-0.5" />}
      </button>

      <button
        type="button"
        onClick={() => stepWarp(1)}
        title="Faster Time Warp (.)"
        aria-label="Increase Time Warp"
        className="inline-flex h-7 w-7 items-center justify-center rounded-md border"
        style={{
          borderColor: 'var(--border-subtle)',
          background: 'var(--surface-elevated)',
        }}
      >
        <FastForward className="h-3.5 w-3.5" />
      </button>

      <div
        className="tabular-nums rounded px-2 py-0.5 font-mono text-xs font-semibold"
        style={{
          background: 'var(--surface-elevated)',
          color: timeWarp < 0 ? 'var(--accent-warning)' : 'var(--accent-primary)',
        }}
      >
        {formatWarp(timeWarp)}
      </div>

      <span className="h-4 w-px" style={{ background: 'var(--border-strong)' }} />

      <div
        data-testid="met-clock"
        className="tabular-nums min-w-[116px] text-right font-mono text-xs"
        style={{ color: 'var(--text-primary)' }}
      >
        {physicsModelId === 'sgp4'
          ? `${j2000SecToUtcIso(simTimeSec).slice(0, 19).replace('T', ' ')} UTC`
          : formatMet(simTimeSec - scenarioEpochSec)}
      </div>
    </div>
  );
};
