import type { CelestialBody } from '../../physics/types';
import type { GroundTrackSeries } from '../../physics/groundtrack/projection';
import { EARTH_COASTLINE_POLYGONS } from './worldCoastlines';

export interface GroundTrackRenderOptions {
  readonly theme: 'dark' | 'light';
  readonly body: CelestialBody;
  readonly activeTrack: GroundTrackSeries;
  readonly ghostTracks: readonly GroundTrackSeries[];
  readonly hasManeuvers: boolean;
}

/**
 * Pure Canvas 2D Equirectangular Ground-Track Renderer.
 * - 100% offline with bundled Earth vector coastlines (Earth-only; non-Earth bodies show clean graticule).
 * - Renders past track, future track, comparison ghost tracks, visibility horizon circle, and sub-satellite beacon.
 */
export function renderGroundTrackCanvas(
  canvas: HTMLCanvasElement,
  opts: GroundTrackRenderOptions
): void {
  const rect = canvas.getBoundingClientRect();
  const cssW = Math.max(240, Math.floor(rect.width));
  const cssH = Math.max(120, Math.floor(rect.height));
  const dpr = Math.min(window.devicePixelRatio || 1, 2);

  if (canvas.width !== cssW * dpr || canvas.height !== cssH * dpr) {
    canvas.width = cssW * dpr;
    canvas.height = cssH * dpr;
  }

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.save();
  ctx.scale(dpr, dpr);

  const isDark = opts.theme === 'dark';
  const padL = 32;
  const padR = 12;
  const padT = 10;
  const padB = 20;
  const mapW = Math.max(60, cssW - padL - padR);
  const mapH = Math.max(40, cssH - padT - padB);

  const lonToX = (lonDeg: number) => padL + ((lonDeg + 180) / 360) * mapW;
  const latToY = (latDeg: number) => padT + ((90 - latDeg) / 180) * mapH;

  // 1. Background
  ctx.fillStyle = isDark ? '#070d1a' : '#f1f5f9';
  ctx.fillRect(0, 0, cssW, cssH);

  // Map ocean / surface box
  if (opts.body.id === 'earth') {
    ctx.fillStyle = isDark ? '#0b1e36' : '#dbeafe';
  } else {
    ctx.fillStyle = isDark ? '#18181b' : '#e2e8f0';
  }
  ctx.fillRect(padL, padT, mapW, mapH);

  // 2. Earth Coastlines (Earth-only per Phase 1.5 §2.1)
  if (opts.body.id === 'earth') {
    ctx.fillStyle = isDark ? '#184239' : '#bfdbfe';
    ctx.strokeStyle = isDark ? '#2a6f5e' : '#60a5fa';
    ctx.lineWidth = 0.9;
    for (const poly of EARTH_COASTLINE_POLYGONS) {
      if (poly.length === 0) continue;
      ctx.beginPath();
      poly.forEach(([lon, lat], idx) => {
        const x = lonToX(lon);
        const y = latToY(lat);
        if (idx === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  }

  // 3. Lat / Lon Graticule & Labels
  ctx.strokeStyle = isDark ? 'rgba(148, 163, 184, 0.16)' : 'rgba(51, 65, 85, 0.18)';
  ctx.lineWidth = 1;
  ctx.font = '10px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillStyle = isDark ? '#94a3b8' : '#475569';

  for (let lon = -180; lon <= 180; lon += 60) {
    const x = lonToX(lon);
    ctx.beginPath();
    ctx.moveTo(x, padT);
    ctx.lineTo(x, padT + mapH);
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.fillText(`${lon}°`, x, padT + mapH + 13);
  }

  for (let lat = -60; lat <= 60; lat += 30) {
    const y = latToY(lat);
    ctx.strokeStyle =
      lat === 0
        ? isDark
          ? 'rgba(250, 204, 21, 0.35)'
          : 'rgba(180, 83, 9, 0.45)'
        : isDark
          ? 'rgba(148, 163, 184, 0.16)'
          : 'rgba(51, 65, 85, 0.18)';
    ctx.beginPath();
    ctx.moveTo(padL, y);
    ctx.lineTo(padL + mapW, y);
    ctx.stroke();

    ctx.textAlign = 'right';
    ctx.fillText(`${lat}°`, padL - 5, y + 3);
  }

  // Clip tracks inside map border
  ctx.save();
  ctx.beginPath();
  ctx.rect(padL, padT, mapW, mapH);
  ctx.clip();

  const strokePolylines = (
    polylines: readonly (readonly { latDeg: number; lonDeg: number }[])[],
    color: string,
    lineWidth: number,
    dash: number[] = []
  ) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = lineWidth;
    ctx.setLineDash(dash);
    for (const line of polylines) {
      if (line.length < 2) continue;
      ctx.beginPath();
      line.forEach((pt, idx) => {
        const x = lonToX(pt.lonDeg);
        const y = latToY(pt.latDeg);
        if (idx === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
    }
    ctx.setLineDash([]);
  };

  // 4. Ghost comparison ground tracks (dashed)
  for (const ghost of opts.ghostTracks) {
    strokePolylines(
      ghost.futurePolylines,
      isDark ? 'rgba(148, 163, 184, 0.48)' : 'rgba(100, 116, 139, 0.55)',
      1.3,
      [5, 4]
    );
  }

  // 5. Past track (muted) & Future track (bright cyan or amber if post-burn planned)
  strokePolylines(
    opts.activeTrack.pastPolylines,
    isDark ? 'rgba(56, 189, 248, 0.38)' : 'rgba(2, 132, 199, 0.38)',
    1.5
  );
  strokePolylines(
    opts.activeTrack.futurePolylines,
    opts.hasManeuvers
      ? isDark
        ? '#f59e0b'
        : '#d97706'
      : isDark
        ? '#38bdf8'
        : '#0284c7',
    2.1
  );

  // 6. Horizon / Visibility Footprint Circle
  strokePolylines(
    opts.activeTrack.footprintPolylines,
    isDark ? 'rgba(254, 240, 138, 0.5)' : 'rgba(217, 119, 6, 0.55)',
    1.2,
    [3, 3]
  );

  // 7. Current Sub-Satellite Point
  const curX = lonToX(opts.activeTrack.current.lonDeg);
  const curY = latToY(opts.activeTrack.current.latDeg);
  ctx.beginPath();
  ctx.arc(curX, curY, 5, 0, Math.PI * 2);
  ctx.fillStyle = isDark ? '#fef08a' : '#d97706';
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = isDark ? '#070b14' : '#ffffff';
  ctx.stroke();

  ctx.restore();

  // Map outer frame
  ctx.strokeStyle = isDark ? '#334155' : '#94a3b8';
  ctx.lineWidth = 1;
  ctx.strokeRect(padL, padT, mapW, mapH);

  ctx.restore();
}
