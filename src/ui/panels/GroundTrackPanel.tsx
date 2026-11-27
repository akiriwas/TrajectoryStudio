import React, { useEffect, useMemo, useRef } from 'react';
import { Globe, X } from 'lucide-react';
import { useTrajectoryStore } from '../../state/store';
import { computeCurrentState, computeDerivedView } from '../../state/selectors';
import { getBody } from '../../physics/constants/bodies';
import { computeGroundTrackSeries } from '../../physics/groundtrack/projection';
import { renderGroundTrackCanvas } from '../../renderer/groundtrack/GroundTrackRenderer';

const ORBIT_SPAN_OPTIONS = [1, 1.5, 2, 3];

export const GroundTrackPanel: React.FC<{ heightPx: number }> = ({ heightPx }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const doc = useTrajectoryStore((s) => s.doc);
  const simTimeSec = useTrajectoryStore((s) => s.viewport.simTimeSec);
  const numericalCache = useTrajectoryStore((s) => s.viewport.numericalSegmentCache);
  const theme = useTrajectoryStore((s) => s.viewport.theme);
  const futureOrbits = useTrajectoryStore((s) => s.viewport.groundTrackFutureOrbits);
  const cameraFrame = useTrajectoryStore((s) => s.viewport.cameraFrame);
  const activeStationId = useTrajectoryStore((s) => s.viewport.activeStationId);
  const setGroundTrackOpen = useTrajectoryStore((s) => s.setGroundTrackOpen);
  const setGroundTrackFutureOrbits = useTrajectoryStore((s) => s.setGroundTrackFutureOrbits);

  const currentInstantState = useMemo(
    () => computeCurrentState(doc, simTimeSec, numericalCache),
    [doc, simTimeSec, numericalCache]
  );
  const stationMarker = useMemo(() => {
    if (!activeStationId || doc.bodySystemId === 'solar_system') return null;
    const view = computeDerivedView(doc, simTimeSec, null, numericalCache, activeStationId);
    const look = view.stationTracking?.activeLook;
    if (!look) return null;
    return {
      shortName: look.station.shortName,
      latDeg: look.station.latDeg,
      lonDeg: look.station.lonDeg,
      inView: look.inView,
      footprintRadiusDeg: Math.max(8, Math.min(45, (view.elements.currentRadius - getBody('earth').radius) / 250_000 + 12)),
    };
  }, [activeStationId, doc, simTimeSec, numericalCache]);
  const body = getBody(currentInstantState.bodyId);
  const isDisabledForBody = body.id === 'sun' || cameraFrame === 'corotating';

  const activeTrack = useMemo(() => {
    if (isDisabledForBody) return null;
    // For SGP4 / J2 / Patched Conics, use instantaneous osculating seed at simTimeSec in active SOI body
    const seedState =
      doc.physicsModelId === 'sgp4' ||
      doc.physicsModelId === 'j2_rk45' ||
      doc.physicsModelId === 'patched_conics'
        ? currentInstantState
        : doc.initialState;
    const ledger = doc.physicsModelId === 'keplerian' ? doc.maneuverLedger : [];
    return computeGroundTrackSeries(seedState, ledger, simTimeSec, body, {
      futureOrbits,
      pastFraction: 0.3,
      samplesPerOrbit: 140,
    });
  }, [doc, simTimeSec, currentInstantState, body, futureOrbits, isDisabledForBody]);

  const ghostTracks = useMemo(() => {
    if (isDisabledForBody) return [];
    return doc.pinnedGhosts
      .filter((g) => g.state.bodyId === body.id)
      .map((g) =>
        computeGroundTrackSeries(g.state, [], simTimeSec, body, {
          futureOrbits,
          pastFraction: 0,
          samplesPerOrbit: 100,
        })
      );
  }, [doc.pinnedGhosts, simTimeSec, body, futureOrbits, isDisabledForBody]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !activeTrack) return;
    renderGroundTrackCanvas(canvas, {
      theme,
      body,
      activeTrack,
      ghostTracks,
      hasManeuvers: doc.maneuverLedger.length > 0,
      stationMarker,
    });
  }, [theme, body, activeTrack, ghostTracks, doc.maneuverLedger.length, stationMarker]);

  // Redraw cleanly on container resize
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !activeTrack) return;
    const ro = new ResizeObserver(() => {
      renderGroundTrackCanvas(canvas, {
        theme,
        body,
        activeTrack,
        ghostTracks,
        hasManeuvers: doc.maneuverLedger.length > 0,
        stationMarker,
      });
    });
    ro.observe(canvas);
    return () => ro.disconnect();
  }, [theme, body, activeTrack, ghostTracks, doc.maneuverLedger.length, stationMarker]);

  return (
    <section
      data-testid="ground-track-panel"
      aria-label="Synchronized 2D ground track map"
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
          <Globe className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--accent-primary)' }} />
          <span className="font-semibold">{body.name} Ground Track</span>
          {activeTrack && (
            <span className="tabular-nums font-mono text-[11px]" style={{ color: 'var(--text-secondary)' }}>
              {activeTrack.current.latDeg >= 0 ? `${activeTrack.current.latDeg.toFixed(1)}°N` : `${(-activeTrack.current.latDeg).toFixed(1)}°S`},{' '}
              {activeTrack.current.lonDeg >= 0 ? `${activeTrack.current.lonDeg.toFixed(1)}°E` : `${(-activeTrack.current.lonDeg).toFixed(1)}°W`} ·{' '}
              ±{activeTrack.footprintRadiusDeg.toFixed(1)}°
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {!isDisabledForBody && (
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
        {isDisabledForBody ? (
          <div className="flex h-full items-center justify-center text-xs" style={{ color: 'var(--text-muted)' }}>
            2D Ground Track is unavailable in Sun-centered or Co-Rotating CR3BP views.
          </div>
        ) : (
          <canvas
            ref={canvasRef}
            data-testid="ground-track-canvas"
            className="block h-full w-full"
          />
        )}
      </div>
    </section>
  );
};
