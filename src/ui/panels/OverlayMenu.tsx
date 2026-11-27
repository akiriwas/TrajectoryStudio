import React, { useState } from 'react';
import { Camera, Layers, ChevronDown } from 'lucide-react';
import { useTrajectoryStore } from '../../state/store';
import type { CameraPresetId, OverlayVisibilityConfig } from '../../state/types';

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
  { key: 'labels', label: '3D Callout Labels' },
];

export const OverlayMenu: React.FC = () => {
  const [open, setOpen] = useState(false);
  const cameraPreset = useTrajectoryStore((s) => s.viewport.cameraPreset);
  const overlays = useTrajectoryStore((s) => s.viewport.overlays);
  const setCameraPreset = useTrajectoryStore((s) => s.setCameraPreset);
  const setOverlay = useTrajectoryStore((s) => s.setOverlay);
  const applyOverlayPreset = useTrajectoryStore((s) => s.applyOverlayPreset);

  return (
    <div className="pointer-events-auto absolute left-3 top-3 z-20 flex flex-wrap items-center gap-2">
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
