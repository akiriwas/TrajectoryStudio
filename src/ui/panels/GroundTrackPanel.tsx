import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Globe, Crosshair, X, Shield, HelpCircle } from 'lucide-react';
import { useTrajectoryStore } from '../../state/store';
import {
  computeCurrentState,
  computeDerivedView,
  getMemoizedPatchedConicsChain,
} from '../../state/selectors';
import { getBody } from '../../physics/constants/bodies';
import { computeGroundTrackSeries } from '../../physics/groundtrack/projection';
import { sampleRelativeTrajectory } from '../../physics/rendezvous/lvlh';
import { renderGroundTrackCanvas } from '../../renderer/groundtrack/GroundTrackRenderer';
import { renderRelativeMotionCanvas } from '../../renderer/rendezvous/RelativeMotionRenderer';
import { getReferenceUrl } from '../../reference/referenceData';
import { measurePerf } from '../../diagnostics/perfLogger';

const ORBIT_SPAN_OPTIONS = [1, 1.5, 2, 3];
const SCALE_OPTIONS: readonly { label: string; km: number | null }[] = [
  { label: 'Auto', km: null },
  { label: '500k', km: 500 },
  { label: '50k', km: 50 },
  { label: '15k', km: 15 },
  { label: '5k', km: 5 },
  { label: '1k', km: 1 },
];

function fmtMeters(m: number): string {
  const abs = Math.abs(m);
  const sign = m >= 0 ? '+' : '−';
  if (abs < 1000) return `${sign}${Math.round(abs)} m`;
  return `${sign}${(abs / 1000).toFixed(2)} km`;
}

export const GroundTrackPanel: React.FC<{ heightPx: number }> = ({ heightPx }) => {
  const gtCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const rpoCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [manualHalfSpanKm, setManualHalfSpanKm] = useState<number | null>(null);
  const [showSafetyZones, setShowSafetyZones] = useState(true);

  const doc = useTrajectoryStore((s) => s.doc);
  const simTimeSec = useTrajectoryStore((s) => s.viewport.simTimeSec);
  const baselineGhost = useTrajectoryStore((s) => s.viewport.editingBaselineGhost);
  const numericalCache = useTrajectoryStore((s) => s.viewport.numericalSegmentCache);
  const theme = useTrajectoryStore((s) => s.viewport.theme);
  const futureOrbits = useTrajectoryStore((s) => s.viewport.groundTrackFutureOrbits);
  const cameraFrame = useTrajectoryStore((s) => s.viewport.cameraFrame);
  const activeStationId = useTrajectoryStore((s) => s.viewport.activeStationId);
  const activeTargetId = useTrajectoryStore((s) => s.viewport.activeTargetId);
  const rendezvousLookaheadOrbits = useTrajectoryStore((s) => s.viewport.rendezvousLookaheadOrbits);
  const bottomDrawerTab = useTrajectoryStore((s) => s.viewport.bottomDrawerTab);
  const setGroundTrackOpen = useTrajectoryStore((s) => s.setGroundTrackOpen);
  const setBottomDrawerTab = useTrajectoryStore((s) => s.setBottomDrawerTab);
  const setGroundTrackFutureOrbits = useTrajectoryStore((s) => s.setGroundTrackFutureOrbits);

  const currentInstantState = useMemo(
    () => computeCurrentState(doc, simTimeSec, numericalCache),
    [doc, simTimeSec, numericalCache]
  );

  const derivedView = useMemo(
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

  const stationMarker = useMemo(() => {
    if (!activeStationId || doc.bodySystemId === 'solar_system') return null;
    const look = derivedView.stationTracking?.activeLook;
    if (!look) return null;
    return {
      shortName: look.station.shortName,
      latDeg: look.station.latDeg,
      lonDeg: look.station.lonDeg,
      inView: look.inView,
      footprintRadiusDeg: Math.max(
        8,
        Math.min(45, (derivedView.elements.currentRadius - getBody('earth').radius) / 250_000 + 12)
      ),
    };
  }, [activeStationId, doc.bodySystemId, derivedView]);

  const body = getBody(currentInstantState.bodyId);
  const isDisabledForBody = body.id === 'sun' || cameraFrame === 'corotating';

  const activeTrack = useMemo(() => {
    if (bottomDrawerTab !== 'ground_track' || isDisabledForBody) return null;
    const seedState =
      doc.physicsModelId === 'sgp4' ||
      doc.physicsModelId === 'j2_rk45' ||
      doc.physicsModelId === 'patched_conics'
        ? currentInstantState
        : doc.initialState;
    const ledger = doc.physicsModelId === 'keplerian' ? doc.maneuverLedger : [];
    return measurePerf('panel.groundTrackCompute', () =>
      computeGroundTrackSeries(seedState, ledger, simTimeSec, body, {
        futureOrbits,
        pastFraction: 0.3,
        samplesPerOrbit: 140,
      })
    );
  }, [bottomDrawerTab, doc, simTimeSec, currentInstantState, body, futureOrbits, isDisabledForBody]);

  const ghostTracks = useMemo(() => {
    if (bottomDrawerTab !== 'ground_track' || isDisabledForBody) return [];
    return doc.pinnedGhosts
      .filter((g) => g.state.bodyId === body.id)
      .map((g) =>
        computeGroundTrackSeries(g.state, [], simTimeSec, body, {
          futureOrbits,
          pastFraction: 0,
          samplesPerOrbit: 100,
        })
      );
  }, [bottomDrawerTab, doc.pinnedGhosts, simTimeSec, body, futureOrbits, isDisabledForBody]);

  const activeTargetEntry =
    derivedView.rendezvousTargetsView.find((t) => t.isActive) ??
    derivedView.rendezvousTargetsView[0] ??
    null;

  const relativeSeries = useMemo(() => {
    if (bottomDrawerTab !== 'relative_motion' || !activeTargetEntry) return null;
    if (doc.physicsModelId !== 'keplerian' && doc.physicsModelId !== 'patched_conics') return null;
    const patchedChain =
      doc.physicsModelId === 'patched_conics' ? getMemoizedPatchedConicsChain(doc) : undefined;
    return measurePerf('panel.relativeMotionSample', () =>
      sampleRelativeTrajectory({
        chaserInitial: doc.initialState,
        chaserLedger: doc.maneuverLedger,
        targetId: activeTargetEntry.snapshot.id,
        targetLabel: activeTargetEntry.snapshot.label,
        targetInitial: activeTargetEntry.snapshot.state,
        simTimeSec,
        lookaheadOrbits: rendezvousLookaheadOrbits,
        bodySystemId: doc.bodySystemId,
        physicsModelId: doc.physicsModelId,
        patchedChain,
        closestApproachEpochSec: derivedView.rendezvous?.closestApproach.epochSec ?? null,
      })
    );
  }, [
    bottomDrawerTab,
    activeTargetEntry,
    doc,
    simTimeSec,
    rendezvousLookaheadOrbits,
    derivedView.rendezvous,
  ]);

  // Render 2D Ground Track Canvas
  useEffect(() => {
    const canvas = gtCanvasRef.current;
    if (bottomDrawerTab !== 'ground_track' || !canvas || !activeTrack) return;
    const draw = () =>
      renderGroundTrackCanvas(canvas, {
        theme,
        body,
        activeTrack,
        ghostTracks,
        hasManeuvers: doc.maneuverLedger.length > 0,
        stationMarker,
      });
    draw();
    const ro = new ResizeObserver(draw);
    ro.observe(canvas);
    return () => ro.disconnect();
  }, [bottomDrawerTab, theme, body, activeTrack, ghostTracks, doc.maneuverLedger.length, stationMarker]);

  // Render 2D Target LVLH (V-Bar / R-Bar) Relative Motion Canvas
  useEffect(() => {
    const canvas = rpoCanvasRef.current;
    if (bottomDrawerTab !== 'relative_motion' || !canvas || !relativeSeries) return;
    const draw = () =>
      renderRelativeMotionCanvas(canvas, {
        theme,
        series: relativeSeries,
        manualHalfSpanKm,
        showSafetyZones,
      });
    draw();
    const ro = new ResizeObserver(draw);
    ro.observe(canvas);
    return () => ro.disconnect();
  }, [bottomDrawerTab, theme, relativeSeries, manualHalfSpanKm, showSafetyZones]);

  const hasMovingTarget = derivedView.rendezvousTargetsView.length > 0;

  return (
    <section
      data-testid="ground-track-panel"
      aria-label="Synchronized 2D ground track and relative motion plot"
      className="flex shrink-0 flex-col border-t"
      style={{
        height: `${heightPx}px`,
        background: 'var(--surface-panel)',
        borderColor: 'var(--border-subtle)',
      }}
    >
      <div
        className="flex min-h-8 shrink-0 flex-wrap items-center justify-between gap-2 border-b px-3 py-1 text-xs"
        style={{ borderColor: 'var(--border-subtle)' }}
      >
        <div className="flex items-center gap-2 whitespace-nowrap">
          {/* Bottom Panel Mode Switcher: Ground Track | Rendezvous (V-Bar / R-Bar) */}
          <div
            className="inline-flex rounded-md border p-0.5 text-[11px]"
            style={{
              borderColor: 'var(--border-strong)',
              background: 'var(--bg-canvas)',
            }}
          >
            <button
              type="button"
              data-testid="bottom-tab-ground-track"
              onClick={() => setBottomDrawerTab('ground_track')}
              className="inline-flex items-center gap-1 rounded px-2 py-0.5 font-semibold transition-colors"
              style={{
                background:
                  bottomDrawerTab === 'ground_track'
                    ? 'color-mix(in srgb, var(--accent-primary) 20%, transparent)'
                    : 'transparent',
                color:
                  bottomDrawerTab === 'ground_track'
                    ? 'var(--accent-primary)'
                    : 'var(--text-muted)',
              }}
            >
              <Globe className="h-3 w-3" />
              <span>{body.name} Ground Track</span>
            </button>
            <button
              type="button"
              data-testid="bottom-tab-relative-motion"
              onClick={() => setBottomDrawerTab('relative_motion')}
              className="inline-flex items-center gap-1 rounded px-2 py-0.5 font-semibold transition-colors"
              style={{
                background:
                  bottomDrawerTab === 'relative_motion'
                    ? 'color-mix(in srgb, var(--accent-normal) 22%, transparent)'
                    : 'transparent',
                color:
                  bottomDrawerTab === 'relative_motion'
                    ? 'var(--accent-normal)'
                    : hasMovingTarget
                      ? 'var(--text-secondary)'
                      : 'var(--text-muted)',
              }}
            >
              <Crosshair className="h-3 w-3" />
              <span>V-Bar / R-Bar</span>
            </button>
          </div>

          {bottomDrawerTab === 'ground_track' && activeTrack && (
            <span className="tabular-nums font-mono text-[11px]" style={{ color: 'var(--text-secondary)' }}>
              {activeTrack.current.latDeg >= 0
                ? `${activeTrack.current.latDeg.toFixed(1)}°N`
                : `${(-activeTrack.current.latDeg).toFixed(1)}°S`}
              ,{' '}
              {activeTrack.current.lonDeg >= 0
                ? `${activeTrack.current.lonDeg.toFixed(1)}°E`
                : `${(-activeTrack.current.lonDeg).toFixed(1)}°W`}{' '}
              · ±{activeTrack.footprintRadiusDeg.toFixed(1)}°
            </span>
          )}

          {bottomDrawerTab === 'relative_motion' && relativeSeries && (
            <span
              data-testid="rpo-lvlh-readout"
              className="inline-flex items-center gap-1 tabular-nums font-mono text-[11px]"
              style={{ color: 'var(--text-secondary)' }}
            >
              <a
                href={getReferenceUrl('v-bar')}
                target="_blank"
                rel="noopener noreferrer"
                data-testid="rpo-ref-vbar"
                title="What is V-Bar? Click to open Reference Guide"
                className="underline decoration-dotted underline-offset-2 hover:opacity-80"
                style={{ color: 'var(--accent-prograde)' }}
              >
                V:
              </a>{' '}
              <strong style={{ color: 'var(--text-primary)' }}>{fmtMeters(relativeSeries.current.vBarMeters)}</strong> ·{' '}
              <a
                href={getReferenceUrl('r-bar')}
                target="_blank"
                rel="noopener noreferrer"
                data-testid="rpo-ref-rbar"
                title="What is R-Bar? Click to open Reference Guide"
                className="underline decoration-dotted underline-offset-2 hover:opacity-80"
                style={{ color: 'var(--accent-primary)' }}
              >
                R:
              </a>{' '}
              <strong style={{ color: 'var(--text-primary)' }}>{fmtMeters(relativeSeries.current.rBarMeters)}</strong> ·{' '}
              <a
                href={getReferenceUrl('c-bar')}
                target="_blank"
                rel="noopener noreferrer"
                data-testid="rpo-ref-cbar"
                title="What is C-Bar? Click to open Reference Guide"
                className="underline decoration-dotted underline-offset-2 hover:opacity-80"
                style={{ color: 'var(--accent-normal)' }}
              >
                C:
              </a>{' '}
              <strong
                style={{
                  color:
                    Math.abs(relativeSeries.current.cBarMeters) > 500
                      ? 'var(--accent-warning)'
                      : 'var(--text-primary)',
                }}
              >
                {fmtMeters(relativeSeries.current.cBarMeters)}
              </strong>
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {bottomDrawerTab === 'ground_track' && !isDisabledForBody && (
            <div className="flex items-center gap-1 text-[11px]">
              <span style={{ color: 'var(--text-muted)' }}>Orbits:</span>
              {ORBIT_SPAN_OPTIONS.map((span) => (
                <button
                  key={span}
                  type="button"
                  onClick={() => setGroundTrackFutureOrbits(span)}
                  className="rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold"
                  style={{
                    background:
                      futureOrbits === span
                        ? 'color-mix(in srgb, var(--accent-primary) 20%, transparent)'
                        : 'var(--surface-elevated)',
                    color: futureOrbits === span ? 'var(--accent-primary)' : 'var(--text-secondary)',
                  }}
                >
                  {span}×
                </button>
              ))}
            </div>
          )}

          {bottomDrawerTab === 'relative_motion' && relativeSeries && (
            <div className="flex items-center gap-1.5 text-[11px]">
              <button
                type="button"
                aria-pressed={showSafetyZones}
                onClick={() => setShowSafetyZones((v) => !v)}
                title="Toggle NASA Approach Ellipsoid (4×2 km) & Keep-Out Sphere (200 m)"
                className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold"
                style={{
                  background: showSafetyZones
                    ? 'color-mix(in srgb, var(--accent-primary) 20%, transparent)'
                    : 'var(--surface-elevated)',
                  color: showSafetyZones ? 'var(--accent-primary)' : 'var(--text-muted)',
                }}
              >
                <Shield className="h-3 w-3" />
                <span>AE/KOS</span>
              </button>
              <a
                href={getReferenceUrl('v-bar')}
                target="_blank"
                rel="noopener noreferrer"
                data-testid="rpo-ref-guide-link"
                title="Open V-Bar, R-Bar, C-Bar & Approach Ellipsoid Reference Guide"
                className="inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-semibold transition-colors hover:opacity-85"
                style={{
                  borderColor: 'var(--border-strong)',
                  background: 'var(--bg-canvas)',
                  color: 'var(--accent-primary)',
                }}
              >
                <HelpCircle className="h-3 w-3" />
                <span>V/R-Bar Guide</span>
              </a>
              <span style={{ color: 'var(--text-muted)' }}>Scale:</span>
              {SCALE_OPTIONS.map((opt) => (
                <button
                  key={opt.label}
                  type="button"
                  onClick={() => setManualHalfSpanKm(opt.km)}
                  className="rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold"
                  style={{
                    background:
                      manualHalfSpanKm === opt.km
                        ? 'color-mix(in srgb, var(--accent-normal) 22%, transparent)'
                        : 'var(--surface-elevated)',
                    color:
                      manualHalfSpanKm === opt.km ? 'var(--accent-normal)' : 'var(--text-secondary)',
                  }}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          )}

          <button
            type="button"
            aria-label="Close Ground Track"
            onClick={() => setGroundTrackOpen(false)}
            className="rounded p-0.5 opacity-75 hover:opacity-100"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div className="relative min-h-0 flex-1">
        {bottomDrawerTab === 'ground_track' ? (
          isDisabledForBody ? (
            <div className="flex h-full items-center justify-center text-xs" style={{ color: 'var(--text-muted)' }}>
              2D Ground Track is unavailable in Sun-centered or Co-Rotating CR3BP views.
            </div>
          ) : (
            <canvas
              ref={gtCanvasRef}
              data-testid="ground-track-canvas"
              className="block h-full w-full"
            />
          )
        ) : relativeSeries ? (
          <canvas
            ref={rpoCanvasRef}
            data-testid="relative-motion-canvas"
            className="block h-full w-full"
          />
        ) : (
          <div
            className="flex h-full flex-col items-center justify-center gap-1 px-4 text-center text-xs"
            style={{ color: 'var(--text-muted)' }}
          >
            <span>No active moving rendezvous target in this orbit.</span>
            <span className="text-[11px]">
              Load <strong>Artemis III</strong>, <strong>2:1 Football Fly-Around</strong>, or spawn a target in the <strong>Maneuvers</strong> tab!
            </span>
          </div>
        )}
      </div>
    </section>
  );
};
