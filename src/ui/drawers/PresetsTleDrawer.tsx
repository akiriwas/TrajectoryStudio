import React, { useState } from 'react';
import { X, Satellite, Cpu, Sparkles, ArrowRightLeft, AlertTriangle, Globe2, Wind } from 'lucide-react';
import { useTrajectoryStore } from '../../state/store';
import { REAL_WORLD_PRESETS, SAMPLE_ISS_TLE, type RealWorldPreset } from '../../scenarios/presets';
import { KEPLERIAN_CAPABILITIES } from '../../physics/propagators/keplerian';
import { J2_CAPABILITIES } from '../../physics/propagators/j2';
import { SGP4_CAPABILITIES } from '../../physics/propagators/sgp4Adapter';
import { PATCHED_CONICS_CAPABILITIES } from '../../physics/propagators/patchedConics';
import {
  NBODY_RK45_CAPABILITIES,
  NBODY_YOSHIDA_CAPABILITIES,
} from '../../physics/propagators/cr3bpNbody';
import type { BodySystemId, PhysicsModelId } from '../../physics/types';

export const PresetsTleDrawer: React.FC = () => {
  const activeDrawer = useTrajectoryStore((s) => s.viewport.activeDrawer);
  const doc = useTrajectoryStore((s) => s.doc);
  const setActiveDrawer = useTrajectoryStore((s) => s.setActiveDrawer);
  const dispatch = useTrajectoryStore((s) => s.dispatch);
  const setGroundTrackOpen = useTrajectoryStore((s) => s.setGroundTrackOpen);
  const openRelativeMotionPlot = useTrajectoryStore((s) => s.openRelativeMotionPlot);
  const setTimeWarp = useTrajectoryStore((s) => s.setTimeWarp);
  const setFocusBody = useTrajectoryStore((s) => s.setFocusBody);

  const [tleInput, setTleInput] = useState(
    `${SAMPLE_ISS_TLE.name}\n${SAMPLE_ISS_TLE.line1}\n${SAMPLE_ISS_TLE.line2}`
  );
  const [tleMessage, setTleMessage] = useState<string | null>(null);

  if (activeDrawer !== 'presets') return null;

  const loadPreset = (preset: RealWorldPreset) => {
    const nextDoc = preset.createDocument();
    dispatch({ type: 'LOAD_DOCUMENT', doc: nextDoc, resetTime: true });
    if (preset.recommendedRelativePlot) {
      openRelativeMotionPlot();
    } else if (preset.recommendedGroundTrack !== undefined) {
      setGroundTrackOpen(preset.recommendedGroundTrack);
    }
    if (preset.recommendedTimeWarp !== undefined) {
      setTimeWarp(preset.recommendedTimeWarp);
    }
    if (preset.recommendedFocusBody !== undefined) {
      setFocusBody(preset.recommendedFocusBody);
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

  const switchSystem = (bodySystemId: BodySystemId) => {
    dispatch({ type: 'SWITCH_BODY_SYSTEM', bodySystemId });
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
        {/* 0. Multi-Body System Selector (M4b) */}
        <section
          className="space-y-2 rounded-lg border p-3"
          style={{
            borderColor: 'var(--border-subtle)',
            background: 'var(--surface-elevated)',
          }}
        >
          <div className="flex items-center gap-1.5 font-bold">
            <Globe2 className="h-3.5 w-3.5" style={{ color: 'var(--accent-prograde)' }} />
            <span>Celestial Body System</span>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {(
              [
                { id: 'earth_only', label: 'Earth Only', sub: 'Equatorial BCI' },
                { id: 'earth_moon', label: 'Earth–Moon', sub: 'Lunar SOI' },
                { id: 'earth_moon_cr3bp', label: 'CR3BP (L₁–L₅)', sub: 'Circular Co-Rotating' },
                { id: 'solar_system', label: 'Solar System', sub: 'Ecliptic J2000' },
              ] as const
            ).map((sys) => {
              const active = doc.bodySystemId === sys.id;
              return (
                <button
                  key={sys.id}
                  type="button"
                  data-testid={`system-${sys.id}`}
                  onClick={() => switchSystem(sys.id)}
                  className="rounded-md border px-2 py-2 text-left transition-colors"
                  style={{
                    borderColor: active ? 'var(--accent-prograde)' : 'var(--border-strong)',
                    background: active
                      ? 'color-mix(in srgb, var(--accent-prograde) 16%, var(--bg-canvas))'
                      : 'var(--bg-canvas)',
                  }}
                >
                  <div className="font-semibold">{sys.label}</div>
                  <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                    {sys.sub}
                  </div>
                </button>
              );
            })}
          </div>
        </section>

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

          <div className="grid grid-cols-3 gap-1.5">
            <button
              type="button"
              data-testid="engine-keplerian"
              onClick={() => switchModel('keplerian')}
              className="rounded-md border px-2 py-2 text-left transition-colors"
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
              <div className="font-semibold">Kepler</div>
              <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                2-Body Exact
              </div>
            </button>

            <button
              type="button"
              data-testid="engine-patched_conics"
              onClick={() => switchModel('patched_conics')}
              className="rounded-md border px-2 py-2 text-left transition-colors"
              style={{
                borderColor:
                  doc.physicsModelId === 'patched_conics'
                    ? 'var(--accent-prograde)'
                    : 'var(--border-strong)',
                background:
                  doc.physicsModelId === 'patched_conics'
                    ? 'color-mix(in srgb, var(--accent-prograde) 16%, var(--bg-canvas))'
                    : 'var(--bg-canvas)',
              }}
            >
              <div className="font-semibold">Patched</div>
              <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                Multi-Body SOI
              </div>
            </button>

            <button
              type="button"
              data-testid="engine-j2_rk45"
              onClick={() => switchModel('j2_rk45')}
              className="rounded-md border px-2 py-2 text-left transition-colors"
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
              <div className="font-semibold">J₂ RK45</div>
              <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                Oblateness
              </div>
            </button>

            <button
              type="button"
              data-testid="engine-nbody_rk45"
              onClick={() => switchModel('nbody_rk45')}
              className="rounded-md border px-2 py-2 text-left transition-colors"
              style={{
                borderColor:
                  doc.physicsModelId === 'nbody_rk45'
                    ? 'var(--accent-prograde)'
                    : 'var(--border-strong)',
                background:
                  doc.physicsModelId === 'nbody_rk45'
                    ? 'color-mix(in srgb, var(--accent-prograde) 16%, var(--bg-canvas))'
                    : 'var(--bg-canvas)',
              }}
            >
              <div className="font-semibold">CR3BP RK45</div>
              <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                3-Body / N-Body
              </div>
            </button>

            <button
              type="button"
              data-testid="engine-nbody_yoshida"
              onClick={() => switchModel('nbody_yoshida')}
              className="col-span-2 rounded-md border px-2 py-2 text-left transition-colors"
              style={{
                borderColor:
                  doc.physicsModelId === 'nbody_yoshida'
                    ? 'var(--accent-normal)'
                    : 'var(--border-strong)',
                background:
                  doc.physicsModelId === 'nbody_yoshida'
                    ? 'color-mix(in srgb, var(--accent-normal) 16%, var(--bg-canvas))'
                    : 'var(--bg-canvas)',
              }}
            >
              <div className="font-semibold">Yoshida 4th-Order Symplectic</div>
              <div className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                Zero Secular Energy / C_J Drift
              </div>
            </button>
          </div>

          <p className="text-[11px] leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
            {doc.physicsModelId === 'sgp4'
              ? SGP4_CAPABILITIES.validitySummary
              : doc.physicsModelId === 'j2_rk45'
                ? J2_CAPABILITIES.validitySummary
                : doc.physicsModelId === 'patched_conics'
                  ? PATCHED_CONICS_CAPABILITIES.validitySummary
                  : doc.physicsModelId === 'nbody_rk45'
                    ? NBODY_RK45_CAPABILITIES.validitySummary
                    : doc.physicsModelId === 'nbody_yoshida'
                      ? NBODY_YOSHIDA_CAPABILITIES.validitySummary
                      : KEPLERIAN_CAPABILITIES.validitySummary}
          </p>

          {doc.bodySystemId === 'earth_only' && !isSgp4 && (
            <div
              className="space-y-2 rounded-md border p-2.5"
              style={{
                borderColor: doc.dragConfig?.enabled ? 'var(--accent-danger)' : 'var(--border-subtle)',
                background: 'var(--bg-canvas)',
              }}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 font-semibold">
                  <Wind
                    className="h-3.5 w-3.5"
                    style={{ color: doc.dragConfig?.enabled ? 'var(--accent-danger)' : 'var(--text-muted)' }}
                  />
                  <span>Atmospheric Drag (LEO Decay)</span>
                </div>
                <button
                  type="button"
                  data-testid="toggle-drag-btn"
                  aria-pressed={Boolean(doc.dragConfig?.enabled)}
                  onClick={() =>
                    dispatch({
                      type: 'SET_DRAG_CONFIG',
                      dragConfig: {
                        enabled: !doc.dragConfig?.enabled,
                        cdAreaOverMass: doc.dragConfig?.cdAreaOverMass ?? 0.022,
                      },
                    })
                  }
                  className="rounded px-2 py-0.5 font-mono text-[10px] font-bold"
                  style={{
                    background: doc.dragConfig?.enabled
                      ? 'var(--accent-danger)'
                      : 'var(--surface-elevated)',
                    color: doc.dragConfig?.enabled ? '#ffffff' : 'var(--text-secondary)',
                  }}
                >
                  {doc.dragConfig?.enabled ? 'ON (J₂+Drag)' : 'OFF'}
                </button>
              </div>
              {doc.dragConfig?.enabled && (
                <label className="block space-y-1 text-[11px]">
                  <div className="flex justify-between">
                    <span style={{ color: 'var(--text-muted)' }}>Ballistic Factor (C_D·A/m)</span>
                    <span className="font-mono font-semibold" style={{ color: 'var(--text-primary)' }}>
                      {doc.dragConfig.cdAreaOverMass.toFixed(3)} m²/kg
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.005}
                    max={0.2}
                    step={0.005}
                    data-testid="drag-ballistic-slider"
                    value={doc.dragConfig.cdAreaOverMass}
                    onChange={(e) =>
                      dispatch({
                        type: 'SET_DRAG_CONFIG',
                        dragConfig: {
                          enabled: true,
                          cdAreaOverMass: Number(e.target.value),
                        },
                      })
                    }
                    className="w-full accent-rose-500"
                  />
                </label>
              )}
            </div>
          )}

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
