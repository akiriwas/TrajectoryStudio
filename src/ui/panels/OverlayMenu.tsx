import React, { useState } from 'react';
import { Camera, Layers, ChevronDown, Crosshair, Radio, Eclipse } from 'lucide-react';
import { useTrajectoryStore } from '../../state/store';
import type { CameraPresetId, OverlayVisibilityConfig } from '../../state/types';
import { getSystemBodies } from '../../physics/ephemeris/analytical';
import { CELESTIAL_BODIES } from '../../physics/constants/bodies';
import {
  DSN_AUTO_STATION_ID,
  getGroundStationById,
  GROUND_STATIONS,
} from '../../physics/ops/groundStations';

const CAMERA_PRESETS: { id: CameraPresetId; label: string }[] = [
  { id: 'free', label: '3D' },
  { id: 'equatorial', label: 'Equator' },
  { id: 'polar', label: 'Polar' },
  { id: 'orbital_normal', label: 'Plane' },
  { id: 'chase', label: 'Chase' },
];

const OVERLAY_ITEMS: { key: keyof OverlayVisibilityConfig; label: string }[] = [
  { key: 'equatorialPlane', label: 'Equatorial Plane' },
  { key: 'orbitalPlane', label: 'Orbital Plane Fill' },
  { key: 'vernalEquinox', label: 'Vernal Equinox (Υ)' },
  { key: 'lineOfNodes', label: 'Line of Nodes (AN/DN)' },
  { key: 'lineOfApsides', label: 'Line of Apsides (Pe/Ap)' },
  { key: 'angleArcs', label: 'Angle Arcs (i, Ω, ω, ν)' },
  { key: 'vectorsRV', label: 'Position (r) & Velocity (v)' },
  { key: 'vectorsHE', label: 'Ang. Mom. (h) & Ecc. (e)' },
  { key: 'soiSpheres', label: 'SOI Spheres (Multi-Body)' },
  { key: 'lagrangePoints', label: 'Lagrange Points (L₁–L₅)' },
  { key: 'earthShadow', label: 'Earth / Moon Shadow (Eclipse)' },
  { key: 'labels', label: '3D Callout Labels' },
];

export const OverlayMenu: React.FC = () => {
  const [open, setOpen] = useState(false);
  const [stationMenuOpen, setStationMenuOpen] = useState(false);
  const bodySystemId = useTrajectoryStore((s) => s.doc.bodySystemId);
  const physicsModelId = useTrajectoryStore((s) => s.doc.physicsModelId);
  const hasMovingTargets = useTrajectoryStore(
    (s) =>
      (s.doc.rendezvousTargets?.length ?? 0) > 0 || Boolean(s.doc.targetGhost?.renderMovingTarget)
  );
  const cameraPreset = useTrajectoryStore((s) => s.viewport.cameraPreset);
  const cameraFrame = useTrajectoryStore((s) => s.viewport.cameraFrame);
  const focusBodyId = useTrajectoryStore((s) => s.viewport.focusBodyId);
  const proxViewMode = useTrajectoryStore((s) => s.viewport.proxViewMode);
  const activeStationId = useTrajectoryStore((s) => s.viewport.activeStationId);
  const overlays = useTrajectoryStore((s) => s.viewport.overlays);
  const setCameraPreset = useTrajectoryStore((s) => s.setCameraPreset);
  const setCameraFrame = useTrajectoryStore((s) => s.setCameraFrame);
  const setFocusBody = useTrajectoryStore((s) => s.setFocusBody);
  const setProxViewMode = useTrajectoryStore((s) => s.setProxViewMode);
  const setActiveStationId = useTrajectoryStore((s) => s.setActiveStationId);
  const setOverlay = useTrajectoryStore((s) => s.setOverlay);
  const applyOverlayPreset = useTrajectoryStore((s) => s.applyOverlayPreset);

  const systemBodies = getSystemBodies(bodySystemId);
  const isMultiBody = systemBodies.length > 1;
  const isCr3bp = bodySystemId === 'earth_moon_cr3bp';
  const supportsEarthOps = bodySystemId !== 'solar_system';
  const activeStationLabel =
    activeStationId === DSN_AUTO_STATION_ID
      ? 'DSN Auto'
      : getGroundStationById(activeStationId)?.shortName ?? 'Track';

  return (
    <div
      data-testid="viewport-camera-bar"
      className="pointer-events-auto absolute left-3 top-3 z-20 flex flex-wrap items-center gap-2"
    >
      {/* Camera Presets Pill */}
      <div
        className="flex items-center gap-1 rounded-lg border p-1 shadow-md backdrop-blur"
        style={{
          background: 'var(--surface-panel)',
          borderColor: 'var(--border-subtle)',
        }}
      >
        <Camera className="ml-1.5 mr-1 h-3.5 w-3.5" style={{ color: 'var(--text-muted)' }} />
        {CAMERA_PRESETS.map((preset) => {
          const active = cameraPreset === preset.id;
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => setCameraPreset(preset.id)}
              className="rounded px-2 py-1 text-[11px] font-medium transition-colors"
              style={{
                background: active
                  ? 'color-mix(in srgb, var(--accent-primary) 20%, transparent)'
                  : 'transparent',
                color: active ? 'var(--accent-primary)' : 'var(--text-secondary)',
              }}
            >
              {preset.label}
            </button>
          );
        })}
      </div>

      {/* Floating-Origin Body Focus Switcher (Multi-Body Mode — M4b) */}
      {isMultiBody && (
        <div
          data-testid="focus-body-bar"
          className="flex items-center gap-1 rounded-lg border p-1 shadow-md backdrop-blur"
          style={{
            background: 'var(--surface-panel)',
            borderColor: 'var(--accent-warning)',
          }}
        >
          <Crosshair className="ml-1.5 mr-0.5 h-3.5 w-3.5" style={{ color: 'var(--accent-warning)' }} />
          {systemBodies.map((id) => {
            const active = focusBodyId === id;
            return (
              <button
                key={id}
                type="button"
                data-testid={`focus-body-${id}`}
                onClick={() => setFocusBody(id)}
                className="rounded px-2 py-1 text-[11px] font-semibold transition-colors"
                style={{
                  background: active
                    ? 'color-mix(in srgb, var(--accent-warning) 22%, transparent)'
                    : 'transparent',
                  color: active ? 'var(--accent-warning)' : 'var(--text-secondary)',
                }}
              >
                {CELESTIAL_BODIES[id].name}
              </button>
            );
          })}
        </div>
      )}

      {/* Floating-Origin 3D Target LVLH Proximity Mode Toggle (RPO Sprint 3) */}
      {hasMovingTargets && (physicsModelId === 'keplerian' || physicsModelId === 'patched_conics') && (
        <button
          type="button"
          data-testid="btn-toggle-lvlh-3d"
          aria-pressed={proxViewMode}
          onClick={() => setProxViewMode(!proxViewMode)}
          title="Lock 3D floating-origin camera onto active Target spacecraft in its rotating LVLH frame (1 unit = 1 km, zero jitter down to 80 m)"
          className="inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold shadow-md backdrop-blur transition-colors"
          style={{
            background: proxViewMode
              ? 'color-mix(in srgb, var(--accent-normal) 22%, var(--surface-panel))'
              : 'var(--surface-panel)',
            borderColor: proxViewMode ? 'var(--accent-normal)' : 'var(--border-subtle)',
            color: proxViewMode ? 'var(--accent-normal)' : 'var(--text-primary)',
          }}
        >
          <Crosshair className="h-3.5 w-3.5" />
          <span>{proxViewMode ? '3D LVLH Prox (ON)' : '3D LVLH Prox'}</span>
        </button>
      )}

      {/* Inertial vs. Co-Rotating Frame Toggle (CR3BP Mode — M4c) */}
      {isCr3bp && (
        <div
          data-testid="frame-toggle-bar"
          className="flex items-center gap-1 rounded-lg border p-1 shadow-md backdrop-blur"
          style={{
            background: 'var(--surface-panel)',
            borderColor: 'var(--accent-prograde)',
          }}
        >
          {(
            [
              { id: 'corotating', label: 'Co-Rotating' },
              { id: 'inertial', label: 'Inertial' },
            ] as const
          ).map((f) => {
            const active = cameraFrame === f.id;
            return (
              <button
                key={f.id}
                type="button"
                data-testid={`frame-${f.id}`}
                onClick={() => setCameraFrame(f.id)}
                className="rounded px-2 py-1 text-[11px] font-semibold transition-colors"
                style={{
                  background: active
                    ? 'color-mix(in srgb, var(--accent-prograde) 22%, transparent)'
                    : 'transparent',
                  color: active ? 'var(--accent-prograde)' : 'var(--text-secondary)',
                }}
              >
                {f.label}
              </button>
            );
          })}
        </div>
      )}

      {/* LEO & Lunar Mission Ops: Ground Station Tracking + Shadow/Eclipse Toggle */}
      {supportsEarthOps && (
        <div className="flex items-center gap-1.5">
          <div className="relative">
            <button
              type="button"
              data-testid="btn-ground-station-menu"
              onClick={() => {
                setStationMenuOpen((v) => !v);
                setOpen(false);
              }}
              aria-expanded={stationMenuOpen}
              className="inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium shadow-md backdrop-blur"
              style={{
                background: activeStationId
                  ? 'color-mix(in srgb, var(--accent-prograde) 16%, var(--surface-panel))'
                  : 'var(--surface-panel)',
                borderColor: activeStationId ? 'var(--accent-prograde)' : 'var(--border-subtle)',
                color: activeStationId ? 'var(--accent-prograde)' : 'var(--text-primary)',
              }}
            >
              <Radio className="h-3.5 w-3.5" />
              <span>{activeStationLabel}</span>
              <ChevronDown className="h-3 w-3" />
            </button>

            {stationMenuOpen && (
              <div
                data-testid="ground-station-dropdown"
                className="absolute left-0 mt-1.5 w-60 rounded-lg border p-2 shadow-xl backdrop-blur"
                style={{
                  background: 'var(--surface-panel)',
                  borderColor: 'var(--border-strong)',
                }}
              >
                <div className="mb-1 px-1.5 text-[10px] font-bold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
                  Ground Station & DSN Tracking
                </div>
                <button
                  type="button"
                  data-testid="station-opt-off"
                  onClick={() => {
                    setActiveStationId(null);
                    setStationMenuOpen(false);
                  }}
                  className="mb-1 flex w-full items-center justify-between rounded px-2 py-1 text-left text-xs"
                  style={{
                    background: !activeStationId ? 'var(--surface-elevated)' : 'transparent',
                    color: !activeStationId ? 'var(--accent-primary)' : 'var(--text-secondary)',
                  }}
                >
                  <span>Off (No Station)</span>
                </button>
                <button
                  type="button"
                  data-testid="station-opt-dsn-auto"
                  onClick={() => {
                    setActiveStationId(DSN_AUTO_STATION_ID);
                    setStationMenuOpen(false);
                  }}
                  className="mb-1 flex w-full items-center justify-between rounded px-2 py-1 text-left text-xs font-semibold"
                  style={{
                    background:
                      activeStationId === DSN_AUTO_STATION_ID
                        ? 'color-mix(in srgb, var(--accent-prograde) 18%, transparent)'
                        : 'transparent',
                    color:
                      activeStationId === DSN_AUTO_STATION_ID
                        ? 'var(--accent-prograde)'
                        : 'var(--text-primary)',
                  }}
                >
                  <span>NASA DSN Auto (Lunar)</span>
                  <span className="font-mono text-[9px] opacity-75">3 Dishes</span>
                </button>
                <div className="my-1 border-t" style={{ borderColor: 'var(--border-subtle)' }} />
                {GROUND_STATIONS.map((st) => {
                  const sel = activeStationId === st.id;
                  return (
                    <button
                      key={st.id}
                      type="button"
                      data-testid={`station-opt-${st.id}`}
                      onClick={() => {
                        setActiveStationId(st.id);
                        setStationMenuOpen(false);
                      }}
                      className="flex w-full items-center justify-between rounded px-2 py-1 text-left text-xs"
                      style={{
                        background: sel
                          ? 'color-mix(in srgb, var(--accent-prograde) 18%, transparent)'
                          : 'transparent',
                        color: sel ? 'var(--accent-prograde)' : 'var(--text-secondary)',
                      }}
                    >
                      <span className="truncate">{st.shortName}</span>
                      <span className="font-mono text-[9px] opacity-70">{st.category}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <button
            type="button"
            data-testid="btn-toggle-shadow"
            aria-pressed={overlays.earthShadow}
            onClick={() => setOverlay('earthShadow', !overlays.earthShadow)}
            title="Toggle 3D Earth & Moon Umbra Shadow (Eclipse Analysis)"
            className="inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium shadow-md backdrop-blur"
            style={{
              background: overlays.earthShadow
                ? 'color-mix(in srgb, var(--accent-normal) 18%, var(--surface-panel))'
                : 'var(--surface-panel)',
              borderColor: overlays.earthShadow ? 'var(--accent-normal)' : 'var(--border-subtle)',
              color: overlays.earthShadow ? 'var(--accent-normal)' : 'var(--text-primary)',
            }}
          >
            <Eclipse className="h-3.5 w-3.5" />
            <span>Shadow</span>
          </button>
        </div>
      )}

      {/* Overlays Popover */}
      <div className="relative">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className="inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium shadow-md backdrop-blur"
          style={{
            background: 'var(--surface-panel)',
            borderColor: 'var(--border-subtle)',
            color: 'var(--text-primary)',
          }}
        >
          <Layers className="h-3.5 w-3.5" style={{ color: 'var(--accent-primary)' }} />
          <span>Overlays</span>
          <ChevronDown className="h-3.5 w-3.5" />
        </button>

        {open && (
          <div
            className="absolute left-0 mt-1.5 w-56 rounded-lg border p-2.5 shadow-xl backdrop-blur"
            style={{
              background: 'var(--surface-panel)',
              borderColor: 'var(--border-strong)',
            }}
          >
            <div className="mb-2 flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => applyOverlayPreset('full')}
                className="flex-1 rounded border py-1 text-[11px] font-medium"
                style={{
                  borderColor: 'var(--border-strong)',
                  background: 'var(--surface-elevated)',
                }}
              >
                Full Geometry
              </button>
              <button
                type="button"
                onClick={() => applyOverlayPreset('minimal')}
                className="flex-1 rounded border py-1 text-[11px] font-medium"
                style={{
                  borderColor: 'var(--border-strong)',
                  background: 'var(--surface-elevated)',
                }}
              >
                Minimal
              </button>
            </div>

            <div className="space-y-1">
              {OVERLAY_ITEMS.map((item) => (
                <label
                  key={item.key}
                  className="flex cursor-pointer items-center justify-between rounded px-1.5 py-1 text-xs hover:opacity-95"
                >
                  <span style={{ color: 'var(--text-secondary)' }}>{item.label}</span>
                  <input
                    type="checkbox"
                    checked={overlays[item.key]}
                    onChange={(e) => setOverlay(item.key, e.target.checked)}
                    className="h-3.5 w-3.5 accent-sky-400"
                  />
                </label>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
