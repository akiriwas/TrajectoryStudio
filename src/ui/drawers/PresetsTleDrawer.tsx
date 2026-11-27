import React, { useState } from 'react';
import { X, Satellite, Cpu, Sparkles, ArrowRightLeft, AlertTriangle } from 'lucide-react';
import { useTrajectoryStore } from '../../state/store';
import { REAL_WORLD_PRESETS, SAMPLE_ISS_TLE, type RealWorldPreset } from '../../scenarios/presets';
import { KEPLERIAN_CAPABILITIES } from '../../physics/propagators/keplerian';
import { J2_CAPABILITIES } from '../../physics/propagators/j2';
import { SGP4_CAPABILITIES } from '../../physics/propagators/sgp4Adapter';
import type { PhysicsModelId } from '../../physics/types';

export const PresetsTleDrawer: React.FC = () => {
  const activeDrawer = useTrajectoryStore((s) => s.viewport.activeDrawer);
  const doc = useTrajectoryStore((s) => s.doc);
  const setActiveDrawer = useTrajectoryStore((s) => s.setActiveDrawer);
  const dispatch = useTrajectoryStore((s) => s.dispatch);
  const setGroundTrackOpen = useTrajectoryStore((s) => s.setGroundTrackOpen);

  const [tleInput, setTleInput] = useState(
    `${SAMPLE_ISS_TLE.name}\n${SAMPLE_ISS_TLE.line1}\n${SAMPLE_ISS_TLE.line2}`
  );
  const [tleMessage, setTleMessage] = useState<string | null>(null);

  if (activeDrawer !== 'presets') return null;

  const loadPreset = (preset: RealWorldPreset) => {
    const nextDoc = preset.createDocument();
    dispatch({ type: 'LOAD_DOCUMENT', doc: nextDoc, resetTime: true });
    if (preset.recommendedGroundTrack !== undefined) {
      setGroundTrackOpen(preset.recommendedGroundTrack);
    }
    setActiveDrawer('none');
  };

  const handleImportTle = () => {
    setTleMessage(null);
    const ok = dispatch({ type: 'IMPORT_TLE', tleText: tleInput });
    if (ok) {
      setGroundTrackOpen(true);
      setActiveDrawer('none');
    } else {
      setTleMessage('Check TLE format and modulo-10 checksums (see error banner).');
    }
  };

  const switchModel = (modelId: PhysicsModelId) => {
    dispatch({ type: 'SWITCH_PHYSICS_MODEL', modelId });
  };

  const isSgp4 = doc.physicsModelId === 'sgp4';

  return (
    <div
      role="dialog"
      aria-label="Advanced presets, TLE importer, and physics engine"
      data-testid="presets-drawer"
      className="fixed inset-y-12 left-0 z-40 flex w-[420px] max-w-full flex-col border-r shadow-2xl backdrop-blur"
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
          <Satellite className="h-4 w-4" style={{ color: 'var(--accent-primary)' }} />
          <div>
            <h2 className="text-sm font-bold">Advanced: Physics, Presets & TLE</h2>
            <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
              Real-world orbits, Vallado SGP4 & J₂ RK45 Web Worker
            </p>
          </div>
        </div>
        <button
          type="button"
          aria-label="Close advanced presets drawer"
          onClick={() => setActiveDrawer('none')}
          className="rounded p-1 opacity-75 hover:opacity-100"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto p-4 text-xs">
        {/* 1. Physics Engine Selector */}
        <section
          className="space-y-2 rounded-lg border p-3"
          style={{
            borderColor: 'var(--border-subtle)',
            background: 'var(--surface-elevated)',
          }}
        >
          <div className="flex items-center gap-1.5 font-bold">
            <Cpu className="h-3.5 w-3.5" style={{ color: 'var(--accent-primary)' }} />
            <span>Physics Propagation Engine</span>
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              data-testid="engine-keplerian"
              onClick={() => switchModel('keplerian')}
              className="rounded-md border px-2.5 py-2 text-left transition-colors"
              style={{
                borderColor:
                  doc.physicsModelId === 'keplerian'
                    ? 'var(--accent-primary)'
                    : 'var(--border-strong)',
                background:
                  doc.physicsModelId === 'keplerian'
                    ? 'color-mix(in srgb, var(--accent-primary) 16%, var(--bg-canvas))'
                    : 'var(--bg-canvas)',
              }}
            >
              <div className="font-semibold">Two-Body Kepler</div>
              <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                Analytical · Instant
              </div>
            </button>

            <button
              type="button"
              data-testid="engine-j2_rk45"
              onClick={() => switchModel('j2_rk45')}
              className="rounded-md border px-2.5 py-2 text-left transition-colors"
              style={{
                borderColor:
                  doc.physicsModelId === 'j2_rk45'
                    ? 'var(--accent-warning)'
                    : 'var(--border-strong)',
                background:
                  doc.physicsModelId === 'j2_rk45'
                    ? 'color-mix(in srgb, var(--accent-warning) 16%, var(--bg-canvas))'
                    : 'var(--bg-canvas)',
              }}
            >
              <div className="font-semibold">J₂ Oblateness (RK45)</div>
              <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                Web Worker · Precession
              </div>
            </button>
          </div>

          <p className="text-[11px] leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
            {doc.physicsModelId === 'sgp4'
              ? SGP4_CAPABILITIES.validitySummary
              : doc.physicsModelId === 'j2_rk45'
                ? J2_CAPABILITIES.validitySummary
                : KEPLERIAN_CAPABILITIES.validitySummary}
          </p>

          {isSgp4 && (
            <button
              type="button"
              data-testid="convert-sgp4-btn"
              onClick={() => {
                dispatch({ type: 'CONVERT_SGP4_TO_SANDBOX', targetModel: 'keplerian' });
                setActiveDrawer('none');
              }}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-md py-1.5 font-semibold"
              style={{
                background: 'var(--accent-primary)',
                color: '#070b14',
              }}
            >
              <ArrowRightLeft className="h-3.5 w-3.5" />
              Convert Snapshot to Editable Sandbox Orbit
            </button>
          )}
        </section>

        {/* 2. Real-World Satellite & Mission Presets */}
        <section className="space-y-2">
          <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
            <Sparkles className="h-3.5 w-3.5" />
            <span>Real-World Orbit Library ({REAL_WORLD_PRESETS.length})</span>
          </div>

          <div className="space-y-2">
            {REAL_WORLD_PRESETS.map((preset) => (
              <div
                key={preset.id}
                className="rounded-lg border p-2.5"
                style={{
                  borderColor: 'var(--border-subtle)',
                  background: 'var(--surface-elevated)',
                }}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-1.5">
                      <span className="font-bold">{preset.name}</span>
                      <span
                        className="rounded px-1.5 py-0.2 font-mono text-[10px]"
                        style={{
                          background: 'var(--bg-canvas)',
                          color: 'var(--accent-primary)',
                        }}
                      >
                        {preset.category}
                      </span>
                    </div>
                    <div className="mt-0.5 font-mono text-[10px]" style={{ color: 'var(--text-muted)' }}>
                      {preset.tagline}
                    </div>
                  </div>
                  <button
                    type="button"
                    data-testid={`load-${preset.id}`}
                    onClick={() => loadPreset(preset)}
                    className="shrink-0 rounded-md border px-2.5 py-1 text-[11px] font-semibold"
                    style={{
                      borderColor: 'var(--accent-primary)',
                      background: 'var(--bg-canvas)',
                      color: 'var(--accent-primary)',
                    }}
                  >
                    Load
                  </button>
                </div>
                <p className="mt-1.5 text-[11px] leading-snug" style={{ color: 'var(--text-secondary)' }}>
                  {preset.educationNote}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* 3. Custom NORAD TLE Importer (SGP4) */}
        <section
          className="space-y-2 rounded-lg border p-3"
          style={{
            borderColor: 'var(--border-subtle)',
            background: 'var(--surface-elevated)',
          }}
        >
          <div className="font-bold">Import NORAD TLE (Vallado SGP4)</div>
          <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
            Paste any 2-line or 3-line TLE (e.g., from CelesTrak). Checksums are strictly validated.
          </p>
          <textarea
            rows={4}
            data-testid="tle-import-textarea"
            value={tleInput}
            onChange={(e) => setTleInput(e.target.value)}
            className="w-full rounded-md border p-2 font-mono text-[10px] leading-relaxed focus:outline-none"
            style={{
              background: 'var(--bg-canvas)',
              borderColor: 'var(--border-strong)',
              color: 'var(--text-primary)',
            }}
          />
          {tleMessage && (
            <p className="text-[11px]" style={{ color: 'var(--accent-danger)' }}>
              {tleMessage}
            </p>
          )}
          <div className="flex items-start gap-1.5 text-[10px]" style={{ color: 'var(--text-muted)' }}>
            <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" style={{ color: 'var(--accent-warning)' }} />
            <span>
              Educational SGP4 visualization only — not for operational pass prediction or collision avoidance.
            </span>
          </div>
          <button
            type="button"
            data-testid="import-tle-btn"
            onClick={handleImportTle}
            className="w-full rounded-md py-1.5 font-semibold"
            style={{
              background: 'var(--accent-primary)',
              color: '#070b14',
            }}
          >
            Validate & Propagate TLE (SGP4)
          </button>
        </section>
      </div>
    </div>
  );
};
