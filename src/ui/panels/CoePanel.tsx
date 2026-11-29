import React, { useMemo } from 'react';
import { Pin, Trash2, ArrowRightLeft, AlertTriangle } from 'lucide-react';
import { useTrajectoryStore } from '../../state/store';
import { computeDerivedView } from '../../state/selectors';
import { DEG_TO_RAD, getBody, RAD_TO_DEG } from '../../physics/constants/bodies';
import { hyperbolicAsymptoteAngle } from '../../physics/kepler/coe';
import { NumericSlider } from '../components/NumericSlider';

export const CoePanel: React.FC = () => {
  const doc = useTrajectoryStore((s) => s.doc);
  const simTimeSec = useTrajectoryStore((s) => s.viewport.simTimeSec);
  const baselineGhost = useTrajectoryStore((s) => s.viewport.editingBaselineGhost);
  const numericalCache = useTrajectoryStore((s) => s.viewport.numericalSegmentCache);
  const activeStationId = useTrajectoryStore((s) => s.viewport.activeStationId);
  const activeTargetId = useTrajectoryStore((s) => s.viewport.activeTargetId);
  const rendezvousLookaheadOrbits = useTrajectoryStore((s) => s.viewport.rendezvousLookaheadOrbits);
  const nuClampedNotice = useTrajectoryStore((s) => s.viewport.nuClampedNotice);
  const beginTransaction = useTrajectoryStore((s) => s.beginTransaction);
  const commitTransaction = useTrajectoryStore((s) => s.commitTransaction);
  const dispatch = useTrajectoryStore((s) => s.dispatch);
  const setHoveredElement = useTrajectoryStore((s) => s.setHoveredElement);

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

  const body = getBody(view.activeBodyId);
  const coe = view.elements;
  const locks = doc.meta.locks;
  const isSgp4ReadOnly = doc.physicsModelId === 'sgp4';
  const isLocked = (k: 'a' | 'e' | 'i' | 'raan' | 'argp' | 'nu') =>
    isSgp4ReadOnly || locks.includes('coe.all') || locks.includes(`coe.${k}`);

  const isOpen = coe.conicType === 'parabolic' || coe.conicType === 'hyperbolic';
  const aKm = coe.semiMajorAxis / 1000;
  const rpKm = coe.periapsisRadius / 1000;
  const nuAsymptoteDeg = hyperbolicAsymptoteAngle(coe.eccentricity) * RAD_TO_DEG;
  const nuMinDeg = isOpen ? -(0.85 * nuAsymptoteDeg) : 0;
  const nuMaxDeg = isOpen ? 0.85 * nuAsymptoteDeg : 360;
  const normalizeDisplayDeg360 = (rad: number): number => {
    const deg = ((rad * RAD_TO_DEG) % 360 + 360) % 360;
    return deg >= 359.95 ? 0 : deg;
  };
  const raanDeg = normalizeDisplayDeg360(coe.raan);
  const argpDeg = normalizeDisplayDeg360(coe.argPeriapsis);
  const nuDeg = isOpen ? coe.trueAnomaly * RAD_TO_DEG : normalizeDisplayDeg360(coe.trueAnomaly);

  const conicBadgeStyle =
    coe.conicType === 'hyperbolic' || coe.conicType === 'parabolic'
      ? { color: 'var(--accent-warning)', label: `${coe.conicType.toUpperCase()} (ESCAPE)` }
      : { color: 'var(--accent-primary)', label: coe.conicType.toUpperCase() };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div
        className="flex items-center justify-between border-b px-3.5 py-2"
        style={{ borderColor: 'var(--border-subtle)' }}
      >
        <div>
          <h2 className="text-xs font-bold uppercase tracking-wider">6 Orbital Elements</h2>
          <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
            Hover or drag any element to spotlight it in 3D
          </p>
        </div>
        <span
          data-testid="conic-badge"
          className="rounded px-1.5 py-0.5 font-mono text-[10px] font-bold"
          style={{
            background: `color-mix(in srgb, ${conicBadgeStyle.color} 16%, transparent)`,
            color: conicBadgeStyle.color,
          }}
        >
          {conicBadgeStyle.label}
        </span>
      </div>

      <div className="flex-1 space-y-2.5 overflow-y-auto p-3">
        {/* SGP4 Read-Only Notice & Convert Action (ADR-10) */}
        {isSgp4ReadOnly && (
          <div
            data-testid="sgp4-readonly-banner"
            className="space-y-2 rounded-lg border p-2.5 text-xs"
            style={{
              borderColor: view.isTleStale ? 'var(--accent-danger)' : 'var(--accent-warning)',
              background: 'color-mix(in srgb, var(--accent-warning) 10%, var(--surface-elevated))',
            }}
          >
            <div className="flex items-start gap-1.5 font-semibold" style={{ color: 'var(--accent-warning)' }}>
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>
                {view.isTleStale
                  ? 'SGP4 Mode — Stale TLE (> 14 days from epoch)'
                  : 'SGP4 TLE Mode (Mean Elements — Read-Only)'}
              </span>
            </div>
            <p className="text-[11px] leading-snug" style={{ color: 'var(--text-secondary)' }}>
              Showing instantaneous osculating COEs from Vallado SGP4. Convert this snapshot to edit elements or plan maneuvers:
            </p>
            <button
              type="button"
              data-testid="coe-convert-sgp4-btn"
              onClick={() =>
                dispatch({ type: 'CONVERT_SGP4_TO_SANDBOX', targetModel: 'keplerian' })
              }
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-md py-1.5 text-[11px] font-semibold"
              style={{
                background: 'var(--accent-primary)',
                color: '#070b14',
              }}
            >
              <ArrowRightLeft className="h-3.5 w-3.5" />
              Convert Snapshot to Sandbox Orbit
            </button>
          </div>
        )}

        {/* 1. Semi-Major Axis (closed) OR Periapsis Radius (open e >= 1) */}
        {!isOpen ? (
          <NumericSlider
            id="coe-a"
            symbol="a"
            label="Semi-Major Axis"
            unit="km"
            value={aKm}
            min={Math.round((body.radius * 0.6) / 1000)}
            max={60000}
            step={50}
            decimals={0}
            accentColor="var(--accent-primary)"
            locked={isLocked('a')}
            onHoverChange={(h) => setHoveredElement(h ? 'a' : null)}
            onDragStart={() => beginTransaction('Edit semi-major axis', 'a')}
            onDragEnd={() => commitTransaction()}
            onChange={(valKm) => dispatch({ type: 'EDIT_COE', field: 'a', value: valKm * 1000 })}
          />
        ) : (
          <NumericSlider
            id="coe-rp"
            symbol="rₚ"
            label="Periapsis Radius"
            unit="km"
            value={rpKm}
            min={Math.round((body.radius * 0.6) / 1000)}
            max={40000}
            step={50}
            decimals={0}
            accentColor="var(--accent-primary)"
            locked={isLocked('a')}
            dimmedNote={
              coe.conicType === 'hyperbolic'
                ? `Hyperbolic: a = ${Math.round(aKm).toLocaleString()} km (< 0), v∞ = ${((coe.vInfinity ?? 0) / 1000).toFixed(2)} km/s`
                : 'Parabolic (e ≈ 1): a → ∞, parameterized by periapsis rₚ'
            }
            onHoverChange={(h) => setHoveredElement(h ? 'a' : null)}
            onDragStart={() => beginTransaction('Edit periapsis radius', 'a')}
            onDragEnd={() => commitTransaction()}
            onChange={(valKm) => dispatch({ type: 'EDIT_COE', field: 'rp', value: valKm * 1000 })}
          />
        )}

        {/* 2. Eccentricity (e) */}
        <NumericSlider
          id="coe-e"
          symbol="e"
          label="Eccentricity"
          unit=""
          value={coe.eccentricity}
          min={0}
          max={2.2}
          step={0.005}
          decimals={3}
          accentColor="var(--accent-apside)"
          locked={isLocked('e')}
          dimmedNote={
            coe.eccentricity >= 0.92
              ? 'Holding periapsis rₚ fixed across e = 1 for smooth escape transition.'
              : undefined
          }
          onHoverChange={(h) => setHoveredElement(h ? 'e' : null)}
          onDragStart={() => beginTransaction('Edit eccentricity', 'e')}
          onDragEnd={() => commitTransaction()}
          onChange={(val) => dispatch({ type: 'EDIT_COE', field: 'e', value: val })}
        />

        {/* 3. Inclination (i) */}
        <NumericSlider
          id="coe-i"
          symbol="i"
          label="Inclination"
          unit="deg"
          value={coe.inclination * RAD_TO_DEG}
          min={0}
          max={180}
          step={0.5}
          decimals={1}
          accentColor="var(--accent-normal)"
          locked={isLocked('i')}
          dimmedNote={
            coe.inclination * RAD_TO_DEG > 90.5
              ? 'Retrograde orbit (i > 90°): moves opposite to planetary rotation.'
              : Math.abs(coe.inclination * RAD_TO_DEG - 90) <= 0.5
                ? 'Polar orbit (i ≈ 90°): passes directly over both poles.'
                : undefined
          }
          onHoverChange={(h) => setHoveredElement(h ? 'i' : null)}
          onDragStart={() => beginTransaction('Edit inclination', 'i')}
          onDragEnd={() => commitTransaction()}
          onChange={(deg) => dispatch({ type: 'EDIT_COE', field: 'i', value: deg * DEG_TO_RAD })}
        />

        {/* 4. RAAN (Ω) */}
        <NumericSlider
          id="coe-raan"
          symbol="Ω"
          label="Asc. Node (RAAN)"
          unit="deg"
          value={raanDeg}
          min={0}
          max={360}
          step={0.5}
          decimals={1}
          accentColor="var(--accent-vernal)"
          locked={isLocked('raan')}
          dimmedNote={
            coe.degenerate.isEquatorial
              ? 'Equatorial orbit (i ≈ 0°/180°): the orbit lies in the equatorial plane, so the Line of Nodes and Ω are geometrically undefined.'
              : undefined
          }
          onHoverChange={(h) => setHoveredElement(h ? 'raan' : null)}
          onDragStart={() => beginTransaction('Edit RAAN', 'raan')}
          onDragEnd={() => commitTransaction()}
          onChange={(deg) => dispatch({ type: 'EDIT_COE', field: 'raan', value: deg * DEG_TO_RAD })}
        />

        {/* 5. Argument of Periapsis (ω) */}
        <NumericSlider
          id="coe-argp"
          symbol="ω"
          label="Arg. of Periapsis"
          unit="deg"
          value={argpDeg}
          min={0}
          max={360}
          step={0.5}
          decimals={1}
          accentColor="var(--accent-apside)"
          locked={isLocked('argp')}
          dimmedNote={
            coe.degenerate.isCircular
              ? 'Circular orbit (e ≈ 0): every point is equally close to the planet, so Periapsis and ω are geometrically undefined.'
              : undefined
          }
          onHoverChange={(h) => setHoveredElement(h ? 'argp' : null)}
          onDragStart={() => beginTransaction('Edit argument of periapsis', 'argp')}
          onDragEnd={() => commitTransaction()}
          onChange={(deg) => dispatch({ type: 'EDIT_COE', field: 'argp', value: deg * DEG_TO_RAD })}
        />

        {/* 6. True Anomaly (ν) */}
        <NumericSlider
          id="coe-nu"
          symbol="ν"
          label="True Anomaly"
          unit="deg"
          value={nuDeg}
          min={Number(nuMinDeg.toFixed(1))}
          max={Number(nuMaxDeg.toFixed(1))}
          step={0.5}
          decimals={1}
          accentColor="var(--accent-prograde)"
          locked={isLocked('nu')}
          dimmedNote={
            nuClampedNotice
              ? `Clamped inside open branch (±${(0.85 * nuAsymptoteDeg).toFixed(0)}° < ±ν∞) so spacecraft stays on the valid hyperbolic trajectory.`
              : undefined
          }
          onHoverChange={(h) => setHoveredElement(h ? 'nu' : null)}
          onDragStart={() => beginTransaction('Edit true anomaly', 'nu')}
          onDragEnd={() => commitTransaction()}
          onChange={(deg) => dispatch({ type: 'EDIT_COE', field: 'nu', value: deg * DEG_TO_RAD })}
        />

        {/* Pinned Ghost Orbits Section */}
        <div
          className="rounded-lg border p-2.5"
          style={{
            borderColor: 'var(--border-subtle)',
            background: 'var(--surface-elevated)',
          }}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold">Comparison Ghosts</span>
            <button
              type="button"
              onClick={() => dispatch({ type: 'PIN_GHOST' })}
              className="inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[11px] font-medium"
              style={{
                borderColor: 'var(--border-strong)',
                background: 'var(--bg-canvas)',
                color: 'var(--text-primary)',
              }}
            >
              <Pin className="h-3 w-3" />
              Pin Current
            </button>
          </div>
          {doc.pinnedGhosts.length === 0 ? (
            <p className="mt-1.5 text-[11px]" style={{ color: 'var(--text-muted)' }}>
              Pin a reference orbit to compare visually as you edit, or drag any slider to see an
              automatic baseline ghost.
            </p>
          ) : (
            <ul className="mt-2 space-y-1">
              {doc.pinnedGhosts.map((g) => (
                <li
                  key={g.id}
                  className="flex items-center justify-between rounded px-2 py-1 text-xs"
                  style={{ background: 'var(--bg-canvas)' }}
                >
                  <span className="truncate font-mono text-[11px]">{g.label}</span>
                  <button
                    type="button"
                    aria-label={`Remove ${g.label}`}
                    onClick={() => dispatch({ type: 'REMOVE_GHOST', id: g.id })}
                    className="opacity-70 hover:opacity-100"
                    style={{ color: 'var(--accent-danger)' }}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
};
