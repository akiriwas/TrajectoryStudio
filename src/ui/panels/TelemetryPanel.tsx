import React, { useMemo, useState } from 'react';
import {
  Sparkles,
  AlertTriangle,
  Calculator,
  Activity,
  GitCompare,
  ExternalLink,
  BookOpen,
} from 'lucide-react';
import { useTrajectoryStore } from '../../state/store';
import { computeDerivedView } from '../../state/selectors';
import { getBody, CELESTIAL_BODIES, RAD_TO_DEG } from '../../physics/constants/bodies';
import type { BodyId } from '../../physics/types';
import { computeOrbitDeltas } from '../../physics/maneuvers/analytics';
import { computeCwTwoBurnVnbPlan } from '../../physics/rendezvous/clohessyWiltshire';
import { getReferenceUrl } from '../../reference/referenceData';
import { MathFormula } from '../components/MathFormula';
import { ActiveLessonCard } from './ActiveLessonCard';
import type { BurnAxisKey, CoeHighlightKey } from '../../state/types';

const ELEMENT_INTUITION: Record<CoeHighlightKey, { title: string; body: string; refId: string }> = {
  a: {
    title: 'Semi-Major Axis (a) — Orbit Size & Energy',
    body: 'Sets the overall size of the orbit and its specific mechanical energy (ε = −μ / 2a). Bigger semi-major axis means a longer orbital period (Kepler’s 3rd Law). For hyperbolic escape (e > 1), a becomes negative.',
    refId: 'semi-major-axis',
  },
  e: {
    title: 'Eccentricity (e) — Orbit Shape',
    body: 'Controls how stretched the orbit is: e = 0 is a perfect circle, 0 < e < 1 is an ellipse, e = 1 is a parabolic escape boundary, and e > 1 is a hyperbolic flyby/escape trajectory.',
    refId: 'eccentricity',
  },
  i: {
    title: 'Inclination (i) — Orbital Tilt',
    body: 'The angle between the Equatorial Plane and your Orbital Plane. 0° orbits above the equator, 90° flies over both poles, and i > 90° is retrograde (against the planet’s rotation).',
    refId: 'inclination',
  },
  raan: {
    title: 'RAAN (Ω) — Swivel Around the Poles',
    body: 'Longitude of the Ascending Node: the angle in the equatorial plane from the Vernal Equinox reference direction (Υ) to where your orbit climbs northward through the equator (AN).',
    refId: 'raan',
  },
  argp: {
    title: 'Argument of Periapsis (ω) — Rotate in Plane',
    body: 'Spins the ellipse inside its own orbital plane: the angle from the Ascending Node (AN) to Periapsis (Pe), setting which latitude gets the lowest/highest pass.',
    refId: 'arg-periapsis',
  },
  nu: {
    title: 'True Anomaly (ν) — Where the Spacecraft Is Now',
    body: 'The spacecraft’s current angle along the orbit measured from Periapsis (Pe). By Kepler’s 2nd Law, the spacecraft moves fastest at Pe (ν = 0°) and slowest at Ap (ν = 180°).',
    refId: 'true-anomaly',
  },
};

const BURN_INTUITION: Record<BurnAxisKey, { title: string; body: string; refId: string }> = {
  prograde: {
    title: 'Prograde Burn (+v̂) — Raise the Opposite Side',
    body: 'Burning along your velocity adds maximum mechanical energy (Oberth effect!), lifting the opposite side of your orbit while keeping your current burn point anchored. Burn at Pe to raise Ap, or at Ap to circularize.',
    refId: 'vnb-frame',
  },
  retrograde: {
    title: 'Retrograde Burn (−v̂) — Lower the Opposite Side',
    body: 'Burning opposite your velocity removes orbital energy, dropping the opposite side of your orbit. Burn retrograde at Ap to lower Pe (or de-orbit into the planet).',
    refId: 'vnb-frame',
  },
  normal: {
    title: 'Normal Burn (+n̂) — Tilt the Orbital Plane',
    body: 'Fires perpendicular to the orbital plane, rotating your inclination around the burn point. Plane changes cost Δv = 2v·sin(Δi/2), so they are vastly cheaper at Apoapsis where speed v is lowest!',
    refId: 'vnb-frame',
  },
  antinormal: {
    title: 'Anti-Normal Burn (−n̂) — Tilt Plane Opposite',
    body: 'Rotates the orbital plane in the opposite direction around the burn point. Always try placing plane-change nodes at an Ascending or Descending Node near Apoapsis.',
    refId: 'vnb-frame',
  },
  radial_out: {
    title: 'Radial Out Burn (+b̂) — Twist the Orbit In-Plane',
    body: 'Fires outward perpendicular to your velocity in the orbital plane. This rotates the Line of Apsides (shifting ω) without changing specific energy as efficiently as a Prograde burn.',
    refId: 'vnb-frame',
  },
  radial_in: {
    title: 'Radial In Burn (−b̂) — Twist Orbit Opposite',
    body: 'Fires inward perpendicular to your velocity in the orbital plane, rotating the ellipse in the opposite sense and shifting where Periapsis and Apoapsis occur.',
    refId: 'vnb-frame',
  },
};

function formatDuration(sec: number | null): string {
  if (sec === null || !Number.isFinite(sec)) return '∞ (Escape)';
  const sign = sec < 0 ? '-' : '';
  const abs = Math.abs(sec);
  const h = Math.floor(abs / 3600);
  const m = Math.floor((abs % 3600) / 60);
  const s = Math.floor(abs % 60);
  if (h > 0) return `${sign}${h}h ${String(m).padStart(2, '0')}m ${String(s).padStart(2, '0')}s`;
  return `${sign}${m}m ${String(s).padStart(2, '0')}s`;
}

function formatSigned(val: number, decimals: number, unit: string): string {
  const sign = val > 0 ? '+' : '';
  return `${sign}${val.toFixed(decimals)} ${unit}`;
}

export const TelemetryPanel: React.FC = () => {
  const rightTab = useTrajectoryStore((s) => s.viewport.rightDockTab);
  const setRightTab = useTrajectoryStore((s) => s.setRightDockTab);
  const [cwTransferMin, setCwTransferMin] = useState<number>(45);
  const doc = useTrajectoryStore((s) => s.doc);
  const simTimeSec = useTrajectoryStore((s) => s.viewport.simTimeSec);
  const baselineGhost = useTrajectoryStore((s) => s.viewport.editingBaselineGhost);
  const numericalCache = useTrajectoryStore((s) => s.viewport.numericalSegmentCache);
  const hovered = useTrajectoryStore((s) => s.viewport.hoveredElement);
  const active = useTrajectoryStore((s) => s.viewport.activeElement);
  const activeBurnAxis = useTrajectoryStore((s) => s.viewport.activeBurnAxis);
  const cameraFrame = useTrajectoryStore((s) => s.viewport.cameraFrame);
  const activeStationId = useTrajectoryStore((s) => s.viewport.activeStationId);
  const activeTargetId = useTrajectoryStore((s) => s.viewport.activeTargetId);
  const rendezvousLookaheadOrbits = useTrajectoryStore((s) => s.viewport.rendezvousLookaheadOrbits);
  const proxViewMode = useTrajectoryStore((s) => s.viewport.proxViewMode);
  const earthShadowOn = useTrajectoryStore((s) => s.viewport.overlays.earthShadow);
  const setFocusBody = useTrajectoryStore((s) => s.setFocusBody);
  const setCameraFrame = useTrajectoryStore((s) => s.setCameraFrame);
  const setSimTime = useTrajectoryStore((s) => s.setSimTime);
  const setActiveTargetId = useTrajectoryStore((s) => s.setActiveTargetId);
  const setRendezvousLookaheadOrbits = useTrajectoryStore((s) => s.setRendezvousLookaheadOrbits);
  const setProxViewMode = useTrajectoryStore((s) => s.setProxViewMode);
  const openRelativeMotionPlot = useTrajectoryStore((s) => s.openRelativeMotionPlot);
  const dispatch = useTrajectoryStore((s) => s.dispatch);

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
    [doc, simTimeSec, baselineGhost, numericalCache, activeStationId, activeTargetId, rendezvousLookaheadOrbits]
  );

  const body = getBody(view.activeBodyId);
  const coe = view.elements;
  const focusKey = active ?? hovered;

  const peAltKm = (coe.periapsisRadius - body.radius) / 1000;
  const apAltKm = coe.apoapsisRadius !== null ? (coe.apoapsisRadius - body.radius) / 1000 : null;
  const curAltKm = (coe.currentRadius - body.radius) / 1000;

  const cwPlan = useMemo(() => {
    if (!view.rendezvous || !view.targetCurrentState) return null;
    if (view.rendezvous.currentRangeMeters > 250_000) return null;
    return computeCwTwoBurnVnbPlan(view.currentState, view.targetCurrentState, cwTransferMin * 60);
  }, [view.rendezvous, view.currentState, view.targetCurrentState, cwTransferMin]);

  const comparison = useMemo(() => {
    const lastSeg = view.segments[view.segments.length - 1];
    if (
      lastSeg &&
      lastSeg.segmentIndex > view.activeSegmentIndex &&
      lastSeg.bodyId === view.activeSegment.bodyId
    ) {
      const label =
        doc.physicsModelId === 'patched_conics' && view.evaluatedNodes.length === 0
          ? 'Post-Flyby vs. Current Orbit'
          : 'Post-Burn vs. Current Orbit';
      return {
        label,
        deltas: computeOrbitDeltas(view.activeSegment.elements, lastSeg.elements, body),
      };
    }
    if (view.baselineGhostSegment) {
      return {
        label: 'Live Edit vs. Original Orbit',
        deltas: computeOrbitDeltas(view.baselineGhostSegment.elements, coe, body),
      };
    }
    if (view.pinnedGhostSegments.length > 0) {
      const ref = view.pinnedGhostSegments[view.pinnedGhostSegments.length - 1]!;
      return {
        label: `Current vs. ${ref.snapshot.label}`,
        deltas: computeOrbitDeltas(ref.segment.elements, coe, body),
      };
    }
    return null;
  }, [view, coe, body]);

  const intuition = activeBurnAxis
    ? BURN_INTUITION[activeBurnAxis]
    : focusKey
      ? ELEMENT_INTUITION[focusKey]
      : {
          title: 'Interactive Orbital Workbench',
          body: 'Hover or drag any orbital element to spotlight its 3D geometry, or switch to Maneuvers (or click the orbit) to plan KSP-style burns. Click any readout, equation, or variable below to open its full explanation in a new tab.',
          refId: 'vis-viva',
        };

  const muKm = (body.mu / 1e9).toFixed(0);
  const rKm = (coe.currentRadius / 1000).toFixed(0);
  const aKmStr = Number.isFinite(coe.semiMajorAxis)
    ? (coe.semiMajorAxis / 1000).toFixed(0)
    : '\\infty';
  const vKms = (coe.currentSpeed / 1000).toFixed(3);
  const energyMj = (coe.specificEnergy / 1e6).toFixed(2);
  const hKm2s = (coe.specificAngMom / 1e6).toFixed(0);
  const pKm = (coe.semiLatusRectum / 1000).toFixed(0);
  const nuDeg = (coe.trueAnomaly * RAD_TO_DEG).toFixed(1);

  return (
    <aside
      data-testid="right-dock"
      className="flex h-full w-84 shrink-0 flex-col border-l"
      style={{
        background: 'var(--surface-panel)',
        borderColor: 'var(--border-subtle)',
      }}
    >
      {/* Right Dock Tabs */}
      <div
        role="tablist"
        aria-label="Telemetry and Live Math"
        className="grid shrink-0 grid-cols-2 border-b"
        style={{ borderColor: 'var(--border-subtle)' }}
      >
        <button
          role="tab"
          type="button"
          data-testid="tab-intuition"
          aria-selected={rightTab === 'intuition'}
          onClick={() => setRightTab('intuition')}
          className="flex items-center justify-center gap-1.5 border-b-2 py-2.5 text-xs font-semibold transition-colors"
          style={{
            borderColor: rightTab === 'intuition' ? 'var(--accent-primary)' : 'transparent',
            color: rightTab === 'intuition' ? 'var(--accent-primary)' : 'var(--text-muted)',
          }}
        >
          <Activity className="h-3.5 w-3.5" />
          <span>Intuition & Data</span>
        </button>
        <button
          role="tab"
          type="button"
          aria-selected={rightTab === 'math'}
          data-testid="tab-live-math"
          onClick={() => setRightTab('math')}
          className="flex items-center justify-center gap-1.5 border-b-2 py-2.5 text-xs font-semibold transition-colors"
          style={{
            borderColor: rightTab === 'math' ? 'var(--accent-primary)' : 'transparent',
            color: rightTab === 'math' ? 'var(--accent-primary)' : 'var(--text-muted)',
          }}
        >
          <Calculator className="h-3.5 w-3.5" />
          <span>Live Math</span>
        </button>
      </div>

      <div className="flex-1 space-y-3 overflow-y-auto p-3">
        {/* Active Guided Lesson or Educator Prompt Card */}
        <ActiveLessonCard view={view} />

        {/* Contextual Plain-English Intuition Card */}
        <section
          className="rounded-lg border p-3"
          style={{
            borderColor: activeBurnAxis
              ? 'var(--accent-warning)'
              : focusKey
                ? 'var(--accent-primary)'
                : 'var(--border-subtle)',
            background: 'var(--surface-elevated)',
          }}
        >
          <div className="mb-1 flex items-center justify-between gap-2 text-xs font-semibold">
            <div className="flex items-center gap-1.5">
              <Sparkles
                className="h-3.5 w-3.5 shrink-0"
                style={{ color: activeBurnAxis ? 'var(--accent-warning)' : 'var(--accent-primary)' }}
              />
              <span>{intuition.title}</span>
            </div>
            <a
              href={getReferenceUrl(intuition.refId)}
              target="_blank"
              rel="noopener noreferrer"
              title="Open detailed explanation in a new tab"
              aria-label={`Read more about ${intuition.title}`}
              className="shrink-0 opacity-70 hover:opacity-100"
              style={{ color: 'var(--accent-primary)' }}
            >
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </div>
          <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
            {intuition.body}
          </p>
        </section>

        {/* Sub-orbital Impact Warning */}
        {view.hasFutureImpact && (
          <div
            role="status"
            className="flex items-start gap-2 rounded-lg border p-2.5 text-xs"
            style={{
              borderColor: 'var(--accent-danger)',
              background: 'color-mix(in srgb, var(--accent-danger) 12%, transparent)',
              color: 'var(--accent-danger)',
            }}
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <div>
              <p className="font-semibold">Sub-Orbital / Impact Trajectory</p>
              <p className="text-[11px] opacity-90">
                {peAltKm <= 0
                  ? `Periapsis (${peAltKm.toFixed(0)} km) lies below ${body.name}’s surface.`
                  : `A future trajectory segment intersects ${body.name}’s surface (entry / impact).`}
              </p>
            </div>
          </div>
        )}

        {/* Multi-Target Rendezvous & Closest Approach Card (High Priority When Active) */}
        {(view.rendezvous || view.closestApproach) && (
          <section
            data-testid="rendezvous-card"
            className="space-y-2 rounded-lg border p-2.5 text-xs"
            style={{
              borderColor: 'var(--accent-normal)',
              background: 'color-mix(in srgb, var(--accent-normal) 10%, var(--surface-elevated))',
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <a
                href={getReferenceUrl('lvlh-frame')}
                target="_blank"
                rel="noopener noreferrer"
                title="Open R-Bar, V-Bar & LVLH Rendezvous Guide in new tab"
                className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider hover:underline"
                style={{ color: 'var(--accent-normal)' }}
              >
                <span>Rendezvous & Intercept</span>
                <ExternalLink className="h-2.5 w-2.5 opacity-80" />
              </a>
              {view.rendezvous && (
                <div className="flex items-center gap-0.5 font-mono text-[10px]">
                  {[1, 2, 3, 5].map((orb) => {
                    const active = rendezvousLookaheadOrbits === orb;
                    return (
                      <button
                        key={orb}
                        type="button"
                        data-testid={`rpo-lookahead-${orb}`}
                        onClick={() => setRendezvousLookaheadOrbits(orb)}
                        title={`Search ${orb} orbit(s) ahead for closest approach`}
                        className="rounded px-1.5 py-0.5 font-semibold"
                        style={{
                          background: active ? 'var(--accent-normal)' : 'var(--bg-canvas)',
                          color: active ? '#070b14' : 'var(--text-muted)',
                        }}
                      >
                        {orb}×
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Active Target Switcher (e.g. Artemis III: Blue Moon Mk2 | Starship V3 HLS) */}
            {view.rendezvousTargetsView.length > 0 && (
              <div className="flex flex-wrap gap-1">
                {view.rendezvousTargetsView.map((t) => (
                  <button
                    key={t.snapshot.id}
                    type="button"
                    data-testid={`rpo-target-${t.snapshot.id}`}
                    onClick={() => setActiveTargetId(t.snapshot.id)}
                    className="inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-[10px] font-semibold transition-colors"
                    style={{
                      borderColor: t.isActive
                        ? (t.snapshot.color ?? 'var(--accent-normal)')
                        : 'var(--border-strong)',
                      background: t.isActive
                        ? 'color-mix(in srgb, var(--accent-normal) 18%, var(--bg-canvas))'
                        : 'var(--bg-canvas)',
                      color: t.isActive ? 'var(--text-primary)' : 'var(--text-secondary)',
                    }}
                  >
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ background: t.snapshot.color ?? '#a78bfa' }}
                    />
                    <span className="truncate">{t.snapshot.label}</span>
                  </button>
                ))}
              </div>
            )}

            {view.rendezvous ? (
              <>
                <dl className="grid grid-cols-2 gap-1.5 font-mono text-[11px]">
                  <div className="rounded px-2 py-1" style={{ background: 'var(--bg-canvas)' }}>
                    <dt className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                      Closest Approach
                    </dt>
                    <dd
                      data-testid="rpo-ca-distance"
                      className="tabular-nums font-bold"
                      style={{
                        color:
                          view.rendezvous.closestApproach.distanceMeters < 2000
                            ? 'var(--accent-prograde)'
                            : 'var(--text-primary)',
                      }}
                    >
                      {view.rendezvous.closestApproach.distanceMeters < 1000
                        ? `${Math.round(view.rendezvous.closestApproach.distanceMeters)} m`
                        : `${(view.rendezvous.closestApproach.distanceMeters / 1000).toFixed(2)} km`}
                    </dd>
                  </div>
                  <div className="rounded px-2 py-1" style={{ background: 'var(--bg-canvas)' }}>
                    <dt className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                      Rel. Speed @ CA
                    </dt>
                    <dd
                      data-testid="rpo-ca-vrel"
                      className="tabular-nums font-bold"
                      style={{
                        color:
                          view.rendezvous.closestApproach.relativeSpeedMps < 5
                            ? 'var(--accent-prograde)'
                            : 'var(--text-primary)',
                      }}
                    >
                      {view.rendezvous.closestApproach.relativeSpeedMps >= 1000
                        ? `${(view.rendezvous.closestApproach.relativeSpeedMps / 1000).toFixed(2)} km/s`
                        : `${view.rendezvous.closestApproach.relativeSpeedMps.toFixed(1)} m/s`}
                    </dd>
                  </div>
                  <div className="rounded px-2 py-1" style={{ background: 'var(--bg-canvas)' }}>
                    <dt className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                      Phase Angle (Δθ)
                    </dt>
                    <dd className="tabular-nums font-semibold" style={{ color: 'var(--text-primary)' }}>
                      {view.rendezvous.phaseAngleDeg >= 0 ? '+' : ''}
                      {view.rendezvous.phaseAngleDeg.toFixed(1)}°{' '}
                      <span className="text-[9px]" style={{ color: 'var(--text-muted)' }}>
                        {view.rendezvous.phaseAngleDeg >= 0 ? 'ahead' : 'behind'}
                      </span>
                    </dd>
                  </div>
                  <div className="rounded px-2 py-1" style={{ background: 'var(--bg-canvas)' }}>
                    <dt className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                      Range / Closing
                    </dt>
                    <dd className="tabular-nums font-semibold" style={{ color: 'var(--text-primary)' }}>
                      {view.rendezvous.currentRangeMeters < 1000
                        ? `${Math.round(view.rendezvous.currentRangeMeters)} m`
                        : `${(view.rendezvous.currentRangeMeters / 1000).toFixed(1)} km`}{' '}
                      · {view.rendezvous.closingRateMps >= 0 ? '+' : ''}
                      {view.rendezvous.closingRateMps.toFixed(0)} m/s
                    </dd>
                  </div>
                </dl>

                <div className="flex flex-wrap gap-1 pt-0.5">
                  <button
                    type="button"
                    data-testid="open-rpo-plot-btn"
                    onClick={() => openRelativeMotionPlot()}
                    className="rounded border px-2 py-1 text-[10px] font-semibold"
                    style={{
                      borderColor: 'var(--accent-normal)',
                      background: 'color-mix(in srgb, var(--accent-normal) 14%, var(--bg-canvas))',
                      color: 'var(--accent-normal)',
                    }}
                  >
                    V-Bar / R-Bar Plot
                  </button>
                  <button
                    type="button"
                    data-testid="rpo-toggle-3d-lvlh"
                    onClick={() => setProxViewMode(!proxViewMode)}
                    className="rounded border px-2 py-1 text-[10px] font-semibold"
                    style={{
                      borderColor: proxViewMode ? 'var(--accent-prograde)' : 'var(--border-strong)',
                      background: proxViewMode
                        ? 'color-mix(in srgb, var(--accent-prograde) 16%, var(--bg-canvas))'
                        : 'var(--bg-canvas)',
                      color: proxViewMode ? 'var(--accent-prograde)' : 'var(--text-primary)',
                    }}
                  >
                    {proxViewMode ? 'Exit 3D LVLH' : '3D LVLH View'}
                  </button>
                  <button
                    type="button"
                    data-testid="rpo-jump-ca"
                    onClick={() => setSimTime(view.rendezvous!.closestApproach.epochSec)}
                    className="rounded border px-2 py-1 text-[10px] font-semibold"
                    style={{
                      borderColor: 'var(--border-strong)',
                      background: 'var(--bg-canvas)',
                      color: 'var(--text-primary)',
                    }}
                  >
                    Jump to CA (T+{formatDuration(view.rendezvous.closestApproach.epochSec - doc.scenarioEpochSec)})
                  </button>

                  {!doc.meta.locks.includes('maneuvers.all') &&
                    !doc.meta.locks.includes('maneuvers.add') &&
                    !doc.meta.activeLessonId && (
                      <>
                        <button
                          type="button"
                          data-testid="rpo-add-burn-ca"
                          onClick={() =>
                            dispatch({
                              type: 'ADD_MANEUVER_NODE',
                              burnEpochSec: view.rendezvous!.closestApproach.epochSec,
                              dvVnb: [0, 0, 0],
                              label: `Burn @ CA (${view.rendezvous!.targetLabel.split(' ')[0]})`,
                            })
                          }
                          className="rounded border px-2 py-1 text-[10px] font-semibold"
                          style={{
                            borderColor: 'var(--accent-warning)',
                            background: 'var(--bg-canvas)',
                            color: 'var(--accent-warning)',
                          }}
                        >
                          + Burn @ CA
                        </button>
                        {view.rendezvous.brakingDvMagMps > 0.2 && (
                          <button
                            type="button"
                            data-testid="rpo-match-velocity"
                            onClick={() =>
                              dispatch({
                                type: 'ADD_MANEUVER_NODE',
                                burnEpochSec: view.rendezvous!.closestApproach.epochSec,
                                dvVnb: view.rendezvous!.brakingDvVnb,
                                label: `Match Vel (${view.rendezvous!.targetLabel.split(' ')[0]})`,
                              })
                            }
                            title={`Apply exact ${view.rendezvous.brakingDvMagMps.toFixed(1)} m/s velocity-matching burn at closest approach`}
                            className="rounded border px-2 py-1 text-[10px] font-semibold"
                            style={{
                              borderColor: 'var(--accent-prograde)',
                              background: 'color-mix(in srgb, var(--accent-prograde) 14%, var(--bg-canvas))',
                              color: 'var(--accent-prograde)',
                            }}
                          >
                            Match Vel @ CA ({view.rendezvous.brakingDvMagMps.toFixed(0)} m/s)
                          </button>
                        )}
                      </>
                    )}
                </div>

                {/* Interactive Clohessy-Wiltshire 2-Burn Targeting Helper (Proximity < 250 km, Sandbox Only) */}
                {cwPlan &&
                  !doc.meta.locks.includes('maneuvers.all') &&
                  !doc.meta.locks.includes('maneuvers.add') &&
                  !doc.meta.activeLessonId && (
                    <div
                      data-testid="cw-targeting-box"
                      className="mt-1 space-y-1.5 rounded-md border p-2 text-[10px]"
                      style={{
                        borderColor: 'var(--border-subtle)',
                        background: 'var(--bg-canvas)',
                      }}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <a
                          href={getReferenceUrl('clohessy-wiltshire')}
                          target="_blank"
                          rel="noopener noreferrer"
                          title="Explain Clohessy-Wiltshire relative motion targeting"
                          className="inline-flex items-center gap-1 font-bold uppercase tracking-wider hover:underline"
                          style={{ color: 'var(--accent-primary)' }}
                        >
                          <span>CW 2-Burn Targeting</span>
                          <ExternalLink className="h-2.5 w-2.5 opacity-80" />
                        </a>
                        <div className="flex items-center gap-0.5 font-mono">
                          {[15, 30, 45, 60].map((m) => (
                            <button
                              key={m}
                              type="button"
                              data-testid={`cw-time-${m}`}
                              onClick={() => setCwTransferMin(m)}
                              className="rounded px-1.5 py-0.5 font-semibold"
                              style={{
                                background:
                                  cwTransferMin === m
                                    ? 'color-mix(in srgb, var(--accent-primary) 22%, transparent)'
                                    : 'var(--surface-elevated)',
                                color:
                                  cwTransferMin === m
                                    ? 'var(--accent-primary)'
                                    : 'var(--text-muted)',
                              }}
                            >
                              {m}m
                            </button>
                          ))}
                        </div>
                      </div>
                      <div className="flex items-center justify-between font-mono" style={{ color: 'var(--text-secondary)' }}>
                        <span>
                          Δv₁ {cwPlan.dv1MagMps.toFixed(1)} + Δv₂ {cwPlan.dv2MagMps.toFixed(1)} m/s
                        </span>
                        <strong style={{ color: 'var(--accent-warning)' }}>
                          Total {cwPlan.totalDvMps.toFixed(1)} m/s
                        </strong>
                      </div>
                      <button
                        type="button"
                        data-testid="apply-cw-2burn"
                        onClick={() =>
                          dispatch({
                            type: 'APPLY_CW_TWO_BURN',
                            burn1EpochSec: cwPlan.burn1EpochSec,
                            burn1DvVnb: cwPlan.burn1DvVnb,
                            burn2EpochSec: cwPlan.burn2EpochSec,
                            burn2DvVnb: cwPlan.burn2DvVnb,
                            targetLabel: view.rendezvous!.targetLabel,
                          })
                        }
                        className="w-full rounded border py-1 font-semibold"
                        style={{
                          borderColor: 'var(--accent-primary)',
                          background: 'color-mix(in srgb, var(--accent-primary) 14%, transparent)',
                          color: 'var(--accent-primary)',
                        }}
                      >
                        Apply CW {cwTransferMin}m 2-Burn Intercept
                      </button>
                    </div>
                  )}
              </>
            ) : (
              view.closestApproach && (
                <div className="tabular-nums mt-1 flex items-baseline justify-between font-mono">
                  <span className="text-sm font-bold">
                    {(view.closestApproach.distanceMeters / 1000).toFixed(1)} km
                  </span>
                  <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                    v_rel {(view.closestApproach.relativeSpeedMps / 1000).toFixed(2)} km/s
                  </span>
                </div>
              )
            )}
          </section>
        )}

        {/* Patched Conics Active SOI & Flyby Analytics Card (M4b Advanced Mode) */}
        {doc.physicsModelId === 'patched_conics' && (
          <section
            data-testid="patched-conics-card"
            className="space-y-2 rounded-lg border p-2.5 text-xs"
            style={{
              borderColor: 'var(--accent-prograde)',
              background: 'color-mix(in srgb, var(--accent-prograde) 10%, var(--surface-elevated))',
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <span
                className="text-[11px] font-bold uppercase tracking-wider"
                style={{ color: 'var(--accent-prograde)' }}
              >
                Patched Conics · Active SOI
              </span>
              <span
                data-testid="active-soi-badge"
                className="rounded px-1.5 py-0.5 font-mono text-[10px] font-bold"
                style={{
                  background: 'var(--bg-canvas)',
                  color: 'var(--text-primary)',
                }}
              >
                {body.name} SOI
              </span>
            </div>

            {view.flybys.length > 0 ? (
              view.flybys.map((fb, idx) => {
                const targetName = CELESTIAL_BODIES[fb.bodyId].name;
                return (
                  <div
                    key={`${fb.bodyId}-${idx}`}
                    className="space-y-1.5 rounded-md border p-2 text-[11px]"
                    style={{
                      borderColor: 'var(--border-subtle)',
                      background: 'var(--bg-canvas)',
                    }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                        {targetName} Hyperbolic Flyby
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setFocusBody(fb.bodyId);
                            setSimTime(fb.enterEpochSec + (fb.exitEpochSec ? (fb.exitEpochSec - fb.enterEpochSec) * 0.5 : 3600));
                          }}
                          data-testid={`jump-flyby-${fb.bodyId}`}
                          className="rounded border px-1.5 py-0.5 text-[10px] font-semibold"
                          style={{
                            borderColor: 'var(--accent-prograde)',
                            color: 'var(--accent-prograde)',
                          }}
                        >
                          Inspect Flyby
                        </button>
                      </div>
                    </div>
                    <dl className="grid grid-cols-2 gap-1 font-mono text-[10px]">
                      <div>
                        <dt style={{ color: 'var(--text-muted)' }}>Flyby Pe Alt</dt>
                        <dd className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                          {fb.periapsisAltKm.toFixed(0)} km
                        </dd>
                      </div>
                      <div>
                        <dt style={{ color: 'var(--text-muted)' }}>Excess Speed (v∞)</dt>
                        <dd className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                          {(fb.vInfinityMps / 1000).toFixed(2)} km/s
                        </dd>
                      </div>
                      <div>
                        <dt style={{ color: 'var(--text-muted)' }}>Turning Angle (δ)</dt>
                        <dd className="font-semibold" style={{ color: 'var(--accent-prograde)' }}>
                          {fb.turningAngleDeg.toFixed(1)}°
                        </dd>
                      </div>
                      <div>
                        <dt style={{ color: 'var(--text-muted)' }}>Gravity Assist Δv</dt>
                        <dd className="font-semibold" style={{ color: 'var(--accent-warning)' }}>
                          {fb.deltaVAssistMps !== null
                            ? `${(fb.deltaVAssistMps / 1000).toFixed(2)} km/s`
                            : 'In SOI'}
                        </dd>
                      </div>
                    </dl>
                  </div>
                );
              })
            ) : (
              <p className="text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                No child SOI encounter on current trajectory. Adjust orbit or add a burn node to intercept a target body’s SOI sphere.
              </p>
            )}

            {view.soiEvents.length > 0 && (
              <div className="space-y-1 text-[10px]">
                {view.soiEvents.slice(0, 4).map((ev, idx) => {
                  const toId = (ev.metadata?.toBody as BodyId | undefined) ?? ev.bodyId;
                  const fromId = (ev.metadata?.fromBody as BodyId | undefined) ?? ev.bodyId;
                  const dtDays = (ev.epochSec - doc.scenarioEpochSec) / 86_400;
                  return (
                    <button
                      key={`${ev.kind}-${ev.epochSec}-${idx}`}
                      type="button"
                      onClick={() => setSimTime(ev.epochSec)}
                      className="flex w-full items-center justify-between rounded px-2 py-1 text-left transition-opacity hover:opacity-90"
                      style={{ background: 'var(--bg-canvas)' }}
                    >
                      <span
                        className="font-semibold"
                        style={{
                          color:
                            ev.kind === 'soi_enter'
                              ? 'var(--accent-prograde)'
                              : 'var(--accent-warning)',
                        }}
                      >
                        {ev.kind === 'soi_enter'
                          ? `SOI Enter → ${CELESTIAL_BODIES[toId].name}`
                          : `SOI Exit ${CELESTIAL_BODIES[fromId].name} → ${CELESTIAL_BODIES[toId].name}`}
                      </span>
                      <span className="font-mono" style={{ color: 'var(--text-muted)' }}>
                        T+{dtDays.toFixed(1)}d
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* Ground Station Visibility & Pass Predictor Card (LEO + NASA DSN) */}
        {view.stationTracking && (
          <section
            data-testid="ground-station-card"
            className="space-y-2 rounded-lg border p-2.5 text-xs"
            style={{
              borderColor: view.stationTracking.activeLook.inView
                ? 'var(--accent-prograde)'
                : view.stationTracking.activeLook.isLunarOcculted
                  ? 'var(--accent-danger)'
                  : 'var(--border-strong)',
              background: 'var(--surface-elevated)',
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="truncate text-[11px] font-bold uppercase tracking-wider" style={{ color: 'var(--text-primary)' }}>
                📡 {view.stationTracking.activeLook.station.shortName}
              </span>
              <span
                data-testid="station-link-badge"
                className="shrink-0 rounded px-1.5 py-0.5 font-mono text-[10px] font-bold"
                style={{
                  background: 'var(--bg-canvas)',
                  color: view.stationTracking.activeLook.inView
                    ? 'var(--accent-prograde)'
                    : view.stationTracking.activeLook.isLunarOcculted
                      ? 'var(--accent-danger)'
                      : 'var(--text-muted)',
                }}
              >
                {view.stationTracking.activeLook.inView
                  ? 'IN VIEW'
                  : view.stationTracking.activeLook.isLunarOcculted
                    ? 'LUNAR BLACKOUT'
                    : 'BELOW HORIZON'}
              </span>
            </div>

            <dl className="grid grid-cols-2 gap-1.5 font-mono text-[11px]">
              <div className="rounded px-2 py-1" style={{ background: 'var(--bg-canvas)' }}>
                <dt className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                  Elevation / Az
                </dt>
                <dd className="tabular-nums font-semibold" style={{ color: 'var(--text-primary)' }}>
                  {view.stationTracking.activeLook.elevationDeg.toFixed(1)}° /{' '}
                  {view.stationTracking.activeLook.azimuthDeg.toFixed(0)}°
                </dd>
              </div>
              <div className="rounded px-2 py-1" style={{ background: 'var(--bg-canvas)' }}>
                <dt className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                  Range / Light-Time
                </dt>
                <dd className="tabular-nums font-semibold" style={{ color: 'var(--text-primary)' }}>
                  {Math.round(view.stationTracking.activeLook.slantRangeMeters / 1000).toLocaleString()} km ·{' '}
                  {view.stationTracking.activeLook.oneWayLightTimeSec >= 0.1
                    ? `${view.stationTracking.activeLook.oneWayLightTimeSec.toFixed(2)}s`
                    : `${(view.stationTracking.activeLook.oneWayLightTimeSec * 1000).toFixed(1)}ms`}
                </dd>
              </div>
            </dl>

            {view.stationTracking.upcomingPasses.length > 0 && (
              <div className="space-y-1">
                <div className="text-[10px] font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
                  Upcoming Passes (Click to Jump to AOS)
                </div>
                {view.stationTracking.upcomingPasses.slice(0, 3).map((pass, idx) => (
                  <button
                    key={`${pass.aosEpochSec}-${idx}`}
                    type="button"
                    onClick={() => setSimTime(pass.aosEpochSec)}
                    className="flex w-full items-center justify-between rounded px-2 py-1 text-left font-mono text-[10px] transition-opacity hover:opacity-90"
                    style={{ background: 'var(--bg-canvas)' }}
                  >
                    <span style={{ color: 'var(--accent-prograde)' }}>
                      AOS T+{formatDuration(pass.aosEpochSec - doc.scenarioEpochSec)}
                    </span>
                    <span style={{ color: 'var(--text-secondary)' }}>
                      Max {pass.maxElevationDeg.toFixed(0)}° · {formatDuration(pass.durationSec)}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </section>
        )}

        {/* Solar Illumination & Earth/Moon Eclipse Card */}
        {earthShadowOn && view.eclipse && (
          <section
            data-testid="eclipse-card"
            className="space-y-1.5 rounded-lg border p-2.5 text-xs"
            style={{
              borderColor:
                view.eclipse.status === 'sunlit' ? 'var(--accent-warning)' : 'var(--accent-normal)',
              background: 'var(--surface-elevated)',
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold uppercase tracking-wider" style={{ color: 'var(--accent-warning)' }}>
                ☀ Solar Illumination & Eclipse
              </span>
              <span
                data-testid="eclipse-status-badge"
                className="rounded px-1.5 py-0.5 font-mono text-[10px] font-bold"
                style={{
                  background: 'var(--bg-canvas)',
                  color:
                    view.eclipse.status === 'sunlit'
                      ? 'var(--accent-warning)'
                      : 'var(--accent-normal)',
                }}
              >
                {view.eclipse.status === 'sunlit'
                  ? 'SUNLIT'
                  : view.eclipse.status === 'umbra_earth'
                    ? 'EARTH UMBRA'
                    : 'LUNAR UMBRA'}
              </span>
            </div>
            <dl className="grid grid-cols-2 gap-1.5 font-mono text-[11px]">
              <div className="rounded px-2 py-1" style={{ background: 'var(--bg-canvas)' }}>
                <dt className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                  Sunlit Fraction
                </dt>
                <dd className="tabular-nums font-semibold" style={{ color: 'var(--text-primary)' }}>
                  {(view.eclipse.sunlitFraction * 100).toFixed(1)}%
                </dd>
              </div>
              <div className="rounded px-2 py-1" style={{ background: 'var(--bg-canvas)' }}>
                <dt className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                  Eclipse / Segment
                </dt>
                <dd className="tabular-nums font-semibold" style={{ color: 'var(--text-primary)' }}>
                  {formatDuration(view.eclipse.eclipseDurationSec)}
                </dd>
              </div>
            </dl>
          </section>
        )}

        {/* CR3BP & Jacobi Constant Readout (M4c Advanced Mode) */}
        {view.cr3bpDiagnostics && (
          <section
            data-testid="cr3bp-jacobi-card"
            className="space-y-2 rounded-lg border p-2.5 text-xs"
            style={{
              borderColor: 'var(--accent-prograde)',
              background: 'color-mix(in srgb, var(--accent-prograde) 10%, var(--surface-elevated))',
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <span
                className="text-[11px] font-bold uppercase tracking-wider"
                style={{ color: 'var(--accent-prograde)' }}
              >
                CR3BP · Jacobi Invariant
              </span>
              <button
                type="button"
                onClick={() =>
                  setCameraFrame(cameraFrame === 'corotating' ? 'inertial' : 'corotating')
                }
                className="rounded border px-1.5 py-0.5 text-[10px] font-semibold"
                style={{
                  borderColor: 'var(--accent-prograde)',
                  background: 'var(--bg-canvas)',
                  color: 'var(--accent-prograde)',
                }}
              >
                {cameraFrame === 'corotating' ? 'Co-Rotating' : 'Inertial'}
              </button>
            </div>
            <dl className="grid grid-cols-2 gap-1.5 font-mono text-[11px]">
              <div className="rounded px-2 py-1" style={{ background: 'var(--bg-canvas)' }}>
                <dt className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                  Jacobi Constant (C_J)
                </dt>
                <dd
                  data-testid="jacobi-value"
                  className="tabular-nums font-semibold"
                  style={{ color: 'var(--text-primary)' }}
                >
                  {view.cr3bpDiagnostics.jacobiDimless.toFixed(6)}
                </dd>
              </div>
              <div className="rounded px-2 py-1" style={{ background: 'var(--bg-canvas)' }}>
                <dt className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                  Max Drift |ΔC_J / C_J|
                </dt>
                <dd className="tabular-nums font-semibold" style={{ color: 'var(--accent-prograde)' }}>
                  {view.cr3bpDiagnostics.jacobiDriftRel.toExponential(1)}
                </dd>
              </div>
              <div className="col-span-2 flex items-center justify-between rounded px-2 py-1" style={{ background: 'var(--bg-canvas)' }}>
                <span className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                  Nearest Lagrange Point
                </span>
                <span className="font-semibold" style={{ color: 'var(--accent-warning)' }}>
                  {view.cr3bpDiagnostics.nearestLagrangeId} ·{' '}
                  {Math.round(view.cr3bpDiagnostics.nearestLagrangeDistKm).toLocaleString()} km
                </span>
              </div>
            </dl>
          </section>
        )}

        {/* Atmospheric Drag & LEO Decay Readout */}
        {view.dragDiagnostics && (
          <section
            data-testid="drag-decay-card"
            className="space-y-1.5 rounded-lg border p-2.5 text-xs"
            style={{
              borderColor: view.dragDiagnostics.willReenterInSegment
                ? 'var(--accent-danger)'
                : 'var(--accent-prograde)',
              background: view.dragDiagnostics.willReenterInSegment
                ? 'color-mix(in srgb, var(--accent-danger) 10%, var(--surface-elevated))'
                : 'var(--surface-elevated)',
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <span
                className="text-[11px] font-bold uppercase tracking-wider"
                style={{
                  color: view.dragDiagnostics.willReenterInSegment
                    ? 'var(--accent-danger)'
                    : 'var(--accent-prograde)',
                }}
              >
                Atmospheric Drag · US Std 76
              </span>
              <span
                data-testid="drag-status-badge"
                className="rounded px-1.5 py-0.5 font-mono text-[10px] font-bold"
                style={{
                  background: 'var(--bg-canvas)',
                  color: view.dragDiagnostics.willReenterInSegment
                    ? 'var(--accent-danger)'
                    : 'var(--accent-prograde)',
                }}
              >
                {view.dragDiagnostics.willReenterInSegment ? 'RE-ENTRY PREDICTED' : 'STABLE'}
              </span>
            </div>
            <dl className="grid grid-cols-2 gap-1.5 font-mono text-[11px]">
              <div className="rounded px-2 py-1" style={{ background: 'var(--bg-canvas)' }}>
                <dt className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                  Air Density ρ(h)
                </dt>
                <dd className="tabular-nums font-semibold" style={{ color: 'var(--text-primary)' }}>
                  {view.dragDiagnostics.densityKgPerM3 > 0
                    ? `${view.dragDiagnostics.densityKgPerM3.toExponential(2)} kg/m³`
                    : '0 (Vacuum)'}
                </dd>
              </div>
              <div className="rounded px-2 py-1" style={{ background: 'var(--bg-canvas)' }}>
                <dt className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                  Decay Rate
                </dt>
                <dd
                  className="tabular-nums font-semibold"
                  style={{
                    color:
                      view.dragDiagnostics.approxDecayKmPerDay >= 1
                        ? 'var(--accent-danger)'
                        : 'var(--text-primary)',
                  }}
                >
                  −{view.dragDiagnostics.approxDecayKmPerDay.toFixed(2)} km/day
                </dd>
              </div>
            </dl>
          </section>
        )}

        {/* J2 Oblateness Precession Readout (M4a Advanced Mode) */}
        {view.j2Rates && (
          <section
            data-testid="j2-precession-card"
            className="rounded-lg border p-2.5 text-xs"
            style={{
              borderColor: 'var(--accent-warning)',
              background: 'color-mix(in srgb, var(--accent-warning) 10%, var(--surface-elevated))',
            }}
          >
            <div className="mb-1.5 text-[11px] font-bold uppercase tracking-wider" style={{ color: 'var(--accent-warning)' }}>
              J₂ Oblateness Secular Precession
            </div>
            <dl className="grid grid-cols-2 gap-1.5 text-[11px]">
              <div className="rounded px-2 py-1" style={{ background: 'var(--bg-canvas)' }}>
                <dt className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                  Nodal Drift (Ω̇)
                </dt>
                <dd className="tabular-nums font-mono font-semibold" style={{ color: 'var(--text-primary)' }}>
                  {formatSigned(view.j2Rates.raanDotDegPerDay, 3, '°/day')}
                </dd>
              </div>
              <div className="rounded px-2 py-1" style={{ background: 'var(--bg-canvas)' }}>
                <dt className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                  Apsidal Drift (ω̇)
                </dt>
                <dd className="tabular-nums font-mono font-semibold" style={{ color: 'var(--text-primary)' }}>
                  {formatSigned(view.j2Rates.argpDotDegPerDay, 3, '°/day')}
                </dd>
              </div>
            </dl>
          </section>
        )}

        {/* Comparison Deltas Card (Post-Burn or Ghost) */}
        {comparison && (
          <section
            data-testid="comparison-deltas"
            className="rounded-lg border p-2.5"
            style={{
              borderColor: 'var(--accent-warning)',
              background: 'color-mix(in srgb, var(--accent-warning) 8%, var(--surface-elevated))',
            }}
          >
            <div
              className="mb-1.5 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider"
              style={{ color: 'var(--accent-warning)' }}
            >
              <GitCompare className="h-3.5 w-3.5" />
              <span>{comparison.label}</span>
            </div>
            <dl className="grid grid-cols-2 gap-1.5 text-[11px]">
              <DeltaChip label="ΔPe Alt" value={formatSigned(comparison.deltas.deltaPeKm, 0, 'km')} refId="periapsis" />
              <DeltaChip
                label="ΔAp Alt"
                value={
                  comparison.deltas.deltaApKm !== null
                    ? formatSigned(comparison.deltas.deltaApKm, 0, 'km')
                    : 'Escape'
                }
                refId="apoapsis"
              />
              <DeltaChip
                label="ΔPeriod"
                value={
                  comparison.deltas.deltaPeriodSec !== null
                    ? formatDuration(comparison.deltas.deltaPeriodSec)
                    : '∞'
                }
                refId="orbital-period"
              />
              <DeltaChip label="ΔInclination" value={formatSigned(comparison.deltas.deltaIncDeg, 2, '°')} refId="inclination" />
              <DeltaChip label="ΔEccentricity" value={formatSigned(comparison.deltas.deltaEcc, 3, '')} refId="eccentricity" />
              <DeltaChip label="ΔEnergy (ε)" value={formatSigned(comparison.deltas.deltaEnergyMjPerKg, 2, 'MJ/kg')} refId="specific-energy" />
            </dl>
          </section>
        )}

        {rightTab === 'intuition' ? (
          <section aria-label="Orbital telemetry readouts" className="space-y-2">
            <div className="flex items-center justify-between">
              <h3
                className="text-[11px] font-semibold uppercase tracking-wider"
                style={{ color: 'var(--text-muted)' }}
              >
                Apsides & Timing
              </h3>
              <span className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
                Click any card to learn ↗
              </span>
            </div>
            <dl className="grid grid-cols-2 gap-2 text-xs">
              <MetricCard
                label="Periapsis Alt"
                value={`${peAltKm.toFixed(0)} km`}
                danger={peAltKm <= 0}
                refId="periapsis"
              />
              <MetricCard
                label="Apoapsis Alt"
                value={apAltKm !== null ? `${apAltKm.toFixed(0)} km` : '∞ (Escape)'}
                refId="apoapsis"
              />
              <MetricCard
                label="Orbital Period"
                value={formatDuration(coe.periodSec)}
                refId="orbital-period"
              />
              <MetricCard
                label="Current Alt"
                value={`${curAltKm.toFixed(0)} km`}
                refId="current-altitude"
              />
            </dl>

            <h3
              className="pt-1 text-[11px] font-semibold uppercase tracking-wider"
              style={{ color: 'var(--text-muted)' }}
            >
              Kinematics & Energy
            </h3>
            <dl className="grid grid-cols-2 gap-2 text-xs">
              <MetricCard
                label="Speed (v)"
                value={`${(coe.currentSpeed / 1000).toFixed(3)} km/s`}
                testId="telemetry-speed"
                refId="orbital-speed"
              />
              <MetricCard
                label="Escape (v_esc)"
                value={`${(coe.escapeSpeed / 1000).toFixed(3)} km/s`}
                refId="escape-speed"
              />
              <MetricCard
                label="Spec. Energy (ε)"
                value={`${energyMj} MJ/kg`}
                refId="specific-energy"
              />
              <MetricCard
                label="Ang. Mom. (h)"
                value={`${hKm2s} km²/s`}
                refId="angular-momentum"
              />
              <MetricCard
                label="Flight Path (γ)"
                value={`${(coe.flightPathAngle * RAD_TO_DEG).toFixed(2)}°`}
                refId="flight-path-angle"
              />
              <MetricCard
                label="Semi-Latus (p)"
                value={`${pKm} km`}
                refId="semi-latus-rectum"
              />
            </dl>
          </section>
        ) : (
          <section aria-label="Live astrodynamics equations" className="space-y-2.5">
            <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
              Click any equation title or variable chip to open its full explanation in a new tab.
            </p>
            <EquationCard
              title="Vis-Viva Equation (Orbital Speed)"
              refId="vis-viva"
              formula={String.raw`v = \sqrt{\mu\left(\frac{2}{r} - \frac{1}{a}\right)}`}
              live={String.raw`= \sqrt{${muKm}\left(\frac{2}{${rKm}} - \frac{1}{${aKmStr}}\right)} = \mathbf{${vKms}\text{ km/s}}`}
              variables={[
                { tex: 'v', label: 'Speed', refId: 'orbital-speed' },
                { tex: String.raw`\mu`, label: 'GM', refId: 'gravitational-parameter' },
                { tex: 'r', label: 'Radius', refId: 'current-altitude' },
                { tex: 'a', label: 'Semi-major', refId: 'semi-major-axis' },
              ]}
            />
            <EquationCard
              title="Specific Mechanical Energy"
              refId="specific-energy"
              formula={String.raw`\varepsilon = \frac{v^2}{2} - \frac{\mu}{r} = -\frac{\mu}{2a}`}
              live={String.raw`= \mathbf{${energyMj}\text{ MJ/kg}}`}
              variables={[
                { tex: String.raw`\varepsilon`, label: 'Energy', refId: 'specific-energy' },
                { tex: 'v', label: 'Speed', refId: 'orbital-speed' },
                { tex: String.raw`\mu`, label: 'GM', refId: 'gravitational-parameter' },
                { tex: 'a', label: 'Semi-major', refId: 'semi-major-axis' },
              ]}
            />
            <EquationCard
              title="Kepler’s 3rd Law (Orbital Period)"
              refId="kepler-third-law"
              formula={String.raw`T = 2\pi\sqrt{\frac{a^3}{\mu}}`}
              live={
                coe.periodSec !== null
                  ? String.raw`= \mathbf{${formatDuration(coe.periodSec)}}`
                  : String.raw`\text{Unbound (}e \ge 1\text{, escape trajectory)}`
              }
              variables={[
                { tex: 'T', label: 'Period', refId: 'orbital-period' },
                { tex: 'a', label: 'Semi-major', refId: 'semi-major-axis' },
                { tex: String.raw`\mu`, label: 'GM', refId: 'gravitational-parameter' },
              ]}
            />
            <EquationCard
              title="Specific Angular Momentum"
              refId="angular-momentum"
              formula={String.raw`h = \|\vec{r} \times \vec{v}\| = \sqrt{\mu p}`}
              live={String.raw`= \mathbf{${hKm2s}\text{ km}^2/\text{s}}`}
              variables={[
                { tex: 'h', label: 'Ang. Mom.', refId: 'angular-momentum' },
                { tex: 'p', label: 'Semi-latus', refId: 'semi-latus-rectum' },
                { tex: String.raw`\mu`, label: 'GM', refId: 'gravitational-parameter' },
              ]}
            />
            <EquationCard
              title="Polar Conic Trajectory Equation"
              refId="conic-equation"
              formula={String.raw`r(\nu) = \frac{p}{1 + e\cos\nu}`}
              live={String.raw`= \frac{${pKm}}{1 + ${coe.eccentricity.toFixed(3)}\cos(${nuDeg}^\circ)} = \mathbf{${rKm}\text{ km}}`}
              variables={[
                { tex: 'r', label: 'Radius', refId: 'current-altitude' },
                { tex: 'p', label: 'Semi-latus', refId: 'semi-latus-rectum' },
                { tex: 'e', label: 'Eccentricity', refId: 'eccentricity' },
                { tex: String.raw`\nu`, label: 'True Anom.', refId: 'true-anomaly' },
              ]}
            />
            {view.rendezvous && (
              <EquationCard
                title="Clohessy–Wiltshire (Hill’s) Relative Motion"
                refId="clohessy-wiltshire"
                formula={String.raw`\ddot{x} - 2n\dot{y} - 3n^2 x = 0, \quad \ddot{y} + 2n\dot{x} = 0`}
                live={String.raw`n = ${(Math.sqrt(body.mu / Math.max(1, coe.currentRadius ** 3)) * 1e3).toFixed(3)}\times 10^{-3}\text{ rad/s}, \quad \Delta\theta = ${view.rendezvous.phaseAngleDeg.toFixed(1)}^\circ`}
                variables={[
                  { tex: 'x', label: 'R-Bar', refId: 'lvlh-frame' },
                  { tex: 'y', label: 'V-Bar', refId: 'lvlh-frame' },
                  { tex: 'z', label: 'C-Bar', refId: 'lvlh-frame' },
                  { tex: 'n', label: 'Mean Motion', refId: 'clohessy-wiltshire' },
                ]}
              />
            )}
            <a
              href={getReferenceUrl('vnb-frame')}
              target="_blank"
              rel="noopener noreferrer"
              className="block rounded-lg border p-2.5 text-[11px] leading-relaxed transition-colors hover:border-sky-400/60"
              style={{
                borderColor: 'var(--border-subtle)',
                background: 'var(--surface-elevated)',
                color: 'var(--text-secondary)',
              }}
            >
              <div className="mb-1 flex items-center justify-between font-semibold" style={{ color: 'var(--text-primary)' }}>
                <span>Maneuver Frame Note (VNB)</span>
                <ExternalLink className="h-3 w-3" style={{ color: 'var(--accent-primary)' }} />
              </div>
              Prograde (<MathFormula tex="\hat{v}" />) always aligns with velocity{' '}
              <MathFormula tex="\vec{v}" /> and Radial Out (
              <MathFormula tex="\hat{b} = \hat{v} \times \hat{n}" />) stays strictly orthogonal,
              differing from position <MathFormula tex="\hat{r}" /> by the flight-path angle{' '}
              <MathFormula tex={`\\gamma = ${(coe.flightPathAngle * RAD_TO_DEG).toFixed(1)}^\\circ`} />.
            </a>
          </section>
        )}
      </div>

      <div
        className="flex items-center justify-between gap-2 border-t px-3 py-2 text-[10px]"
        style={{
          borderColor: 'var(--border-subtle)',
          color: 'var(--text-muted)',
        }}
      >
        <span>Educational sim — not for navigation.</span>
        <a
          href={getReferenceUrl('vis-viva')}
          target="_blank"
          rel="noopener noreferrer"
          data-testid="open-full-reference"
          className="inline-flex shrink-0 items-center gap-1 font-semibold hover:underline"
          style={{ color: 'var(--accent-primary)' }}
        >
          <BookOpen className="h-3 w-3" />
          Reference ↗
        </a>
      </div>
    </aside>
  );
};

const MetricCard: React.FC<{
  label: string;
  value: string;
  refId: string;
  danger?: boolean;
  testId?: string;
}> = ({ label, value, refId, danger, testId }) => (
  <a
    href={getReferenceUrl(refId)}
    target="_blank"
    rel="noopener noreferrer"
    data-testid={`metric-link-${refId}`}
    title={`Explain ${label} in a new tab`}
    className="group block rounded-md border px-2.5 py-1.5 transition-colors hover:border-sky-400/70"
    style={{
      borderColor: danger ? 'var(--accent-danger)' : 'var(--border-subtle)',
      background: 'var(--surface-elevated)',
    }}
  >
    <dt className="flex items-center justify-between gap-1 text-[10px]" style={{ color: 'var(--text-muted)' }}>
      <span className="truncate">{label}</span>
      <ExternalLink className="h-2.5 w-2.5 shrink-0 opacity-45 transition-opacity group-hover:opacity-100" />
    </dt>
    <dd
      data-testid={testId}
      className="tabular-nums mt-0.5 font-mono text-xs font-semibold"
      style={{ color: danger ? 'var(--accent-danger)' : 'var(--text-primary)' }}
    >
      {value}
    </dd>
  </a>
);

const DeltaChip: React.FC<{ label: string; value: string; refId: string }> = ({
  label,
  value,
  refId,
}) => (
  <a
    href={getReferenceUrl(refId)}
    target="_blank"
    rel="noopener noreferrer"
    title={`Explain ${label} in a new tab`}
    className="group block rounded px-2 py-1 transition-opacity hover:opacity-90"
    style={{ background: 'var(--bg-canvas)' }}
  >
    <dt className="flex items-center justify-between text-[10px]" style={{ color: 'var(--text-muted)' }}>
      <span>{label}</span>
      <ExternalLink className="h-2.5 w-2.5 opacity-0 transition-opacity group-hover:opacity-80" />
    </dt>
    <dd className="tabular-nums font-mono font-semibold" style={{ color: 'var(--text-primary)' }}>
      {value}
    </dd>
  </a>
);

const EquationCard: React.FC<{
  title: string;
  refId: string;
  formula: string;
  live: string;
  variables: readonly { tex: string; label: string; refId: string }[];
}> = ({ title, refId, formula, live, variables }) => (
  <div
    className="rounded-lg border p-2.5"
    style={{
      borderColor: 'var(--border-subtle)',
      background: 'var(--surface-elevated)',
    }}
  >
    <a
      href={getReferenceUrl(refId)}
      target="_blank"
      rel="noopener noreferrer"
      data-testid={`eq-link-${refId}`}
      title={`Open full explanation of ${title} in a new tab`}
      className="group mb-1 flex items-center justify-between gap-2 text-[11px] font-semibold transition-colors hover:underline"
      style={{ color: 'var(--text-primary)' }}
    >
      <span>{title}</span>
      <ExternalLink
        className="h-3 w-3 shrink-0 opacity-65 group-hover:opacity-100"
        style={{ color: 'var(--accent-primary)' }}
      />
    </a>
    <div className="overflow-x-auto py-0.5 text-xs">
      <MathFormula tex={formula} displayMode />
    </div>
    <div
      className="mt-1 overflow-x-auto border-t pt-1 text-[11px]"
      style={{ borderColor: 'var(--border-subtle)', color: 'var(--accent-primary)' }}
    >
      <MathFormula tex={live} />
    </div>
    <div className="mt-2 flex flex-wrap gap-1 border-t pt-1.5" style={{ borderColor: 'var(--border-subtle)' }}>
      {variables.map((v) => (
        <a
          key={`${refId}-${v.refId}-${v.label}`}
          href={getReferenceUrl(v.refId)}
          target="_blank"
          rel="noopener noreferrer"
          title={`Explain ${v.label} in a new tab`}
          className="inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] transition-colors hover:border-sky-400/70"
          style={{
            borderColor: 'var(--border-strong)',
            background: 'var(--bg-canvas)',
            color: 'var(--text-secondary)',
          }}
        >
          <span style={{ color: 'var(--accent-primary)' }}>
            <MathFormula tex={v.tex} />
          </span>
          <span>{v.label}</span>
        </a>
      ))}
    </div>
  </div>
);
