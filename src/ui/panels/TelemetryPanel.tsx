import React, { useMemo, useState } from 'react';
import { Sparkles, AlertTriangle, Calculator, Activity, GitCompare } from 'lucide-react';
import { useTrajectoryStore } from '../../state/store';
import { computeDerivedView } from '../../state/selectors';
import { getBody, RAD_TO_DEG } from '../../physics/constants/bodies';
import { computeOrbitDeltas } from '../../physics/maneuvers/analytics';
import { MathFormula } from '../components/MathFormula';
import { ActiveLessonCard } from './ActiveLessonCard';
import type { BurnAxisKey, CoeHighlightKey } from '../../state/types';

const ELEMENT_INTUITION: Record<CoeHighlightKey, { title: string; body: string }> = {
  a: {
    title: 'Semi-Major Axis (a) — Orbit Size & Energy',
    body: 'Sets the overall size of the orbit and its specific mechanical energy (ε = −μ / 2a). Bigger semi-major axis means a longer orbital period (Kepler’s 3rd Law). For hyperbolic escape (e > 1), a becomes negative.',
  },
  e: {
    title: 'Eccentricity (e) — Orbit Shape',
    body: 'Controls how stretched the orbit is: e = 0 is a perfect circle, 0 < e < 1 is an ellipse, e = 1 is a parabolic escape boundary, and e > 1 is a hyperbolic flyby/escape trajectory.',
  },
  i: {
    title: 'Inclination (i) — Orbital Tilt',
    body: 'The angle between the Equatorial Plane and your Orbital Plane. 0° orbits above the equator, 90° flies over both poles, and i > 90° is retrograde (against the planet’s rotation).',
  },
  raan: {
    title: 'RAAN (Ω) — Swivel Around the Poles',
    body: 'Longitude of the Ascending Node: the angle in the equatorial plane from the Vernal Equinox reference direction (Υ) to where your orbit climbs northward through the equator (AN).',
  },
  argp: {
    title: 'Argument of Periapsis (ω) — Rotate in Plane',
    body: 'Spins the ellipse inside its own orbital plane: the angle from the Ascending Node (AN) to Periapsis (Pe), setting which latitude gets the lowest/highest pass.',
  },
  nu: {
    title: 'True Anomaly (ν) — Where the Spacecraft Is Now',
    body: 'The spacecraft’s current angle along the orbit measured from Periapsis (Pe). By Kepler’s 2nd Law, the spacecraft moves fastest at Pe (ν = 0°) and slowest at Ap (ν = 180°).',
  },
};

const BURN_INTUITION: Record<BurnAxisKey, { title: string; body: string }> = {
  prograde: {
    title: 'Prograde Burn (+v̂) — Raise the Opposite Side',
    body: 'Burning along your velocity adds maximum mechanical energy (Oberth effect!), lifting the opposite side of your orbit while keeping your current burn point anchored. Burn at Pe to raise Ap, or at Ap to circularize.',
  },
  retrograde: {
    title: 'Retrograde Burn (−v̂) — Lower the Opposite Side',
    body: 'Burning opposite your velocity removes orbital energy, dropping the opposite side of your orbit. Burn retrograde at Ap to lower Pe (or de-orbit into the planet).',
  },
  normal: {
    title: 'Normal Burn (+n̂) — Tilt the Orbital Plane',
    body: 'Fires perpendicular to the orbital plane, rotating your inclination around the burn point. Plane changes cost Δv = 2v·sin(Δi/2), so they are vastly cheaper at Apoapsis where speed v is lowest!',
  },
  antinormal: {
    title: 'Anti-Normal Burn (−n̂) — Tilt Plane Opposite',
    body: 'Rotates the orbital plane in the opposite direction around the burn point. Always try placing plane-change nodes at an Ascending or Descending Node near Apoapsis.',
  },
  radial_out: {
    title: 'Radial Out Burn (+b̂) — Twist the Orbit In-Plane',
    body: 'Fires outward perpendicular to your velocity in the orbital plane. This rotates the Line of Apsides (shifting ω) without changing specific energy as efficiently as a Prograde burn.',
  },
  radial_in: {
    title: 'Radial In Burn (−b̂) — Twist Orbit Opposite',
    body: 'Fires inward perpendicular to your velocity in the orbital plane, rotating the ellipse in the opposite sense and shifting where Periapsis and Apoapsis occur.',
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
  const [rightTab, setRightTab] = useState<'intuition' | 'math'>('intuition');
  const doc = useTrajectoryStore((s) => s.doc);
  const simTimeSec = useTrajectoryStore((s) => s.viewport.simTimeSec);
  const baselineGhost = useTrajectoryStore((s) => s.viewport.editingBaselineGhost);
  const hovered = useTrajectoryStore((s) => s.viewport.hoveredElement);
  const active = useTrajectoryStore((s) => s.viewport.activeElement);
  const activeBurnAxis = useTrajectoryStore((s) => s.viewport.activeBurnAxis);

  const view = useMemo(
    () => computeDerivedView(doc, simTimeSec, baselineGhost),
    [doc, simTimeSec, baselineGhost]
  );

  const body = getBody(doc.primaryBodyId);
  const coe = view.elements;
  const focusKey = active ?? hovered;

  const peAltKm = (coe.periapsisRadius - body.radius) / 1000;
  const apAltKm = coe.apoapsisRadius !== null ? (coe.apoapsisRadius - body.radius) / 1000 : null;
  const curAltKm = (coe.currentRadius - body.radius) / 1000;

  // Comparison Deltas: compare final post-burn segment vs current segment, OR current vs pinned/editing ghost
  const comparison = useMemo(() => {
    const lastSeg = view.segments[view.segments.length - 1];
    if (lastSeg && lastSeg.segmentIndex > view.activeSegmentIndex) {
      return {
        label: 'Post-Burn vs. Current Orbit',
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
          body: 'Hover or drag any orbital element to spotlight its 3D geometry, or switch to Maneuvers (or click the orbit) to plan KSP-style burns and compare post-burn trajectories live.',
        };

  // Live formatted numbers for KaTeX equations (km, km/s, km^3/s^2)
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

        {/* Contextual Plain-English Intuition Card (always visible at top) */}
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
          <div className="mb-1 flex items-center gap-1.5 text-xs font-semibold">
            <Sparkles
              className="h-3.5 w-3.5 shrink-0"
              style={{ color: activeBurnAxis ? 'var(--accent-warning)' : 'var(--accent-primary)' }}
            />
            <span>{intuition.title}</span>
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
                Periapsis ({peAltKm.toFixed(0)} km) lies below {body.name}’s surface.
              </p>
            </div>
          </div>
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
            <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider" style={{ color: 'var(--accent-warning)' }}>
              <GitCompare className="h-3.5 w-3.5" />
              <span>{comparison.label}</span>
            </div>
            <dl className="grid grid-cols-2 gap-1.5 text-[11px]">
              <DeltaChip label="ΔPe Alt" value={formatSigned(comparison.deltas.deltaPeKm, 0, 'km')} />
              <DeltaChip
                label="ΔAp Alt"
                value={
                  comparison.deltas.deltaApKm !== null
                    ? formatSigned(comparison.deltas.deltaApKm, 0, 'km')
                    : 'Escape'
                }
              />
              <DeltaChip
                label="ΔPeriod"
                value={
                  comparison.deltas.deltaPeriodSec !== null
                    ? formatDuration(comparison.deltas.deltaPeriodSec)
                    : '∞'
                }
              />
              <DeltaChip label="ΔInclination" value={formatSigned(comparison.deltas.deltaIncDeg, 2, '°')} />
              <DeltaChip label="ΔEccentricity" value={formatSigned(comparison.deltas.deltaEcc, 3, '')} />
              <DeltaChip label="ΔEnergy (ε)" value={formatSigned(comparison.deltas.deltaEnergyMjPerKg, 2, 'MJ/kg')} />
            </dl>
          </section>
        )}

        {/* Closest Approach Card (Rendezvous / Moving Target) */}
        {view.closestApproach && (
          <section
            className="rounded-lg border p-2.5 text-xs"
            style={{
              borderColor: 'var(--accent-normal)',
              background: 'color-mix(in srgb, var(--accent-normal) 10%, var(--surface-elevated))',
            }}
          >
            <div className="text-[11px] font-bold uppercase tracking-wider" style={{ color: 'var(--accent-normal)' }}>
              Target Closest Approach
            </div>
            <div className="tabular-nums mt-1 flex items-baseline justify-between font-mono">
              <span className="text-sm font-bold">
                {(view.closestApproach.distanceMeters / 1000).toFixed(1)} km
              </span>
              <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
                v_rel {(view.closestApproach.relativeSpeedMps / 1000).toFixed(2)} km/s
              </span>
            </div>
          </section>
        )}

        {rightTab === 'intuition' ? (
          <section aria-label="Orbital telemetry readouts" className="space-y-2">
            <h3
              className="text-[11px] font-semibold uppercase tracking-wider"
              style={{ color: 'var(--text-muted)' }}
            >
              Apsides & Timing
            </h3>
            <dl className="grid grid-cols-2 gap-2 text-xs">
              <MetricCard
                label="Periapsis Alt"
                value={`${peAltKm.toFixed(0)} km`}
                danger={peAltKm <= 0}
              />
              <MetricCard
                label="Apoapsis Alt"
                value={apAltKm !== null ? `${apAltKm.toFixed(0)} km` : '∞ (Escape)'}
              />
              <MetricCard label="Orbital Period" value={formatDuration(coe.periodSec)} />
              <MetricCard label="Current Alt" value={`${curAltKm.toFixed(0)} km`} />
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
              />
              <MetricCard
                label="Escape (v_esc)"
                value={`${(coe.escapeSpeed / 1000).toFixed(3)} km/s`}
              />
              <MetricCard label="Spec. Energy (ε)" value={`${energyMj} MJ/kg`} />
              <MetricCard label="Ang. Mom. (h)" value={`${hKm2s} km²/s`} />
              <MetricCard
                label="Flight Path (γ)"
                value={`${(coe.flightPathAngle * RAD_TO_DEG).toFixed(2)}°`}
              />
              <MetricCard label="Semi-Latus (p)" value={`${pKm} km`} />
            </dl>
          </section>
        ) : (
          <section aria-label="Live astrodynamics equations" className="space-y-2.5">
            <EquationCard
              title="Vis-Viva Equation (Orbital Speed)"
              formula={String.raw`v = \sqrt{\mu\left(\frac{2}{r} - \frac{1}{a}\right)}`}
              live={String.raw`= \sqrt{${muKm}\left(\frac{2}{${rKm}} - \frac{1}{${aKmStr}}\right)} = \mathbf{${vKms}\text{ km/s}}`}
            />
            <EquationCard
              title="Specific Mechanical Energy"
              formula={String.raw`\varepsilon = \frac{v^2}{2} - \frac{\mu}{r} = -\frac{\mu}{2a}`}
              live={String.raw`= \mathbf{${energyMj}\text{ MJ/kg}}`}
            />
            <EquationCard
              title="Kepler’s 3rd Law (Orbital Period)"
              formula={String.raw`T = 2\pi\sqrt{\frac{a^3}{\mu}}`}
              live={
                coe.periodSec !== null
                  ? String.raw`= \mathbf{${formatDuration(coe.periodSec)}}`
                  : String.raw`\text{Unbound (}e \ge 1\text{, escape trajectory)}`
              }
            />
            <EquationCard
              title="Specific Angular Momentum"
              formula={String.raw`h = \|\vec{r} \times \vec{v}\| = \sqrt{\mu p}`}
              live={String.raw`= \mathbf{${hKm2s}\text{ km}^2/\text{s}}`}
            />
            <EquationCard
              title="Polar Conic Trajectory Equation"
              formula={String.raw`r(\nu) = \frac{p}{1 + e\cos\nu}`}
              live={String.raw`= \frac{${pKm}}{1 + ${coe.eccentricity.toFixed(3)}\cos(${nuDeg}^\circ)} = \mathbf{${rKm}\text{ km}}`}
            />
            <div
              className="rounded-lg border p-2.5 text-[11px] leading-relaxed"
              style={{
                borderColor: 'var(--border-subtle)',
                background: 'var(--surface-elevated)',
                color: 'var(--text-secondary)',
              }}
            >
              <strong>Maneuver Frame Note (VNB):</strong> Prograde (<MathFormula tex="\hat{v}" />)
              always aligns with velocity <MathFormula tex="\vec{v}" /> and Radial Out (
              <MathFormula tex="\hat{b} = \hat{v} \times \hat{n}" />) stays strictly orthogonal,
              differing from position <MathFormula tex="\hat{r}" /> by the flight-path angle{' '}
              <MathFormula tex={`\\gamma = ${(coe.flightPathAngle * RAD_TO_DEG).toFixed(1)}^\\circ`} />.
            </div>
          </section>
        )}
      </div>

      <div
        className="border-t px-3 py-2 text-[10px]"
        style={{
          borderColor: 'var(--border-subtle)',
          color: 'var(--text-muted)',
        }}
      >
        Pure SI Float64 two-body analytical physics. Educational visualization only — not for
        operational flight navigation.
      </div>
    </aside>
  );
};

const MetricCard: React.FC<{
  label: string;
  value: string;
  danger?: boolean;
  testId?: string;
}> = ({ label, value, danger, testId }) => (
  <div
    className="rounded-md border px-2.5 py-1.5"
    style={{
      borderColor: danger ? 'var(--accent-danger)' : 'var(--border-subtle)',
      background: 'var(--surface-elevated)',
    }}
  >
    <dt className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
      {label}
    </dt>
    <dd
      data-testid={testId}
      className="tabular-nums mt-0.5 font-mono text-xs font-semibold"
      style={{ color: danger ? 'var(--accent-danger)' : 'var(--text-primary)' }}
    >
      {value}
    </dd>
  </div>
);

const DeltaChip: React.FC<{ label: string; value: string }> = ({ label, value }) => (
  <div
    className="rounded px-2 py-1"
    style={{ background: 'var(--bg-canvas)' }}
  >
    <dt className="text-[10px]" style={{ color: 'var(--text-muted)' }}>
      {label}
    </dt>
    <dd className="tabular-nums font-mono font-semibold" style={{ color: 'var(--text-primary)' }}>
      {value}
    </dd>
  </div>
);

const EquationCard: React.FC<{ title: string; formula: string; live: string }> = ({
  title,
  formula,
  live,
}) => (
  <div
    className="rounded-lg border p-2.5"
    style={{
      borderColor: 'var(--border-subtle)',
      background: 'var(--surface-elevated)',
    }}
  >
    <div className="mb-1 text-[11px] font-semibold" style={{ color: 'var(--text-muted)' }}>
      {title}
    </div>
    <div className="overflow-x-auto py-0.5 text-xs">
      <MathFormula tex={formula} displayMode />
    </div>
    <div
      className="mt-1 overflow-x-auto border-t pt-1 text-[11px]"
      style={{ borderColor: 'var(--border-subtle)', color: 'var(--accent-primary)' }}
    >
      <MathFormula tex={live} />
    </div>
  </div>
);
