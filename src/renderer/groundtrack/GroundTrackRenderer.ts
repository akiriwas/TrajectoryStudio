import { geoEquirectangular, geoPath } from 'd3-geo';
import type { CelestialBody } from '../../physics/types';
import type { GroundTrackSeries } from '../../physics/groundtrack/projection';
import { EARTH_BORDERS_GEOJSON, EARTH_LAND_GEOJSON } from './worldCoastlines';
import { drawMoonEquirectangularSurface } from '../lunarSurface';

export interface GroundTrackStationMarker {
  readonly shortName: string;
  readonly latDeg: number;
  readonly lonDeg: number;
  readonly inView: boolean;
  readonly footprintRadiusDeg: number;
}

export interface GroundTrackRenderOptions {
  readonly theme: 'dark' | 'light';
  readonly body: CelestialBody;
  readonly activeTrack: GroundTrackSeries;
  readonly ghostTracks: readonly GroundTrackSeries[];
  readonly hasManeuvers: boolean;
  readonly stationMarker?: GroundTrackStationMarker | null;
}

/**
 * Pure Canvas 2D Equirectangular Ground-Track Renderer using real Natural Earth 110m
 * coastlines & country borders with exact d3-geo spherical anti-meridian clipping.
 * - 100% offline, instant Dark Space / Print-Friendly Light Diagram theming.
 * - Earth coastlines render exclusively when primaryBodyId === 'earth' (Phase 1.5 §2.1).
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
  const padL = 34;
  const padR = 14;
  const padT = 10;
  const padB = 20;
  const availW = Math.max(60, cssW - padL - padR);
  const availH = Math.max(40, cssH - padT - padB);

  // Preserve exact 2:1 Plate Carrée (equirectangular) aspect ratio centered inside the drawer
  // so continents, footprints, and ground tracks are never horizontally stretched!
  let mapW = availW;
  let mapH = mapW / 2;
  if (mapH > availH) {
    mapH = availH;
    mapW = mapH * 2;
  }
  const mapX = padL + (availW - mapW) / 2;
  const mapY = padT + (availH - mapH) / 2;

  const lonToX = (lonDeg: number) => mapX + ((lonDeg + 180) / 360) * mapW;
  const latToY = (latDeg: number) => mapY + ((90 - latDeg) / 180) * mapH;

  // 1. Background
  ctx.fillStyle = isDark ? '#070d1a' : '#f1f5f9';
  ctx.fillRect(0, 0, cssW, cssH);

  // Map ocean / surface backdrop
  if (opts.body.id === 'earth') {
    ctx.fillStyle = isDark ? '#0b1e36' : '#dbeafe';
  } else {
    ctx.fillStyle = isDark ? '#18181b' : '#e2e8f0';
  }
  ctx.fillRect(mapX, mapY, mapW, mapH);

  // Clip map interior
  ctx.save();
  ctx.beginPath();
  ctx.rect(mapX, mapY, mapW, mapH);
  ctx.clip();

  // 2. Real Natural Earth 110m Landmasses & Country Borders (Earth-only per Phase 1.5 §2.1)
  if (opts.body.id === 'earth') {
    const projection = geoEquirectangular().fitExtent(
      [
        [mapX, mapY],
        [mapX + mapW, mapY + mapH],
      ],
      { type: 'Sphere' }
    );
    const path = geoPath(projection, ctx);

    ctx.beginPath();
    path(EARTH_LAND_GEOJSON);
    ctx.fillStyle = isDark ? '#163b33' : '#bfdbfe';
    ctx.fill();
    ctx.strokeStyle = isDark ? '#2c7a67' : '#3b82f6';
    ctx.lineWidth = 0.85;
    ctx.stroke();

    // Subtle interior country borders
    ctx.beginPath();
    path(EARTH_BORDERS_GEOJSON);
    ctx.strokeStyle = isDark ? 'rgba(148, 163, 184, 0.22)' : 'rgba(30, 64, 175, 0.22)';
    ctx.lineWidth = 0.55;
    ctx.stroke();
  } else if (opts.body.id === 'moon') {
    // Real selenographic Lunar Maria & Craters matching the 3D Moon sphere 1:1
    drawMoonEquirectangularSurface(ctx, mapX, mapY, mapW, mapH, opts.theme);
  }

  // 3. Lat / Lon Graticule inside map
  ctx.lineWidth = 1;
  for (let lon = -180; lon <= 180; lon += 60) {
    const x = lonToX(lon);
    ctx.strokeStyle =
      lon === 0
        ? isDark
          ? 'rgba(250, 204, 21, 0.28)'
          : 'rgba(180, 83, 9, 0.35)'
        : isDark
          ? 'rgba(148, 163, 184, 0.16)'
          : 'rgba(51, 65, 85, 0.16)';
    ctx.beginPath();
    ctx.moveTo(x, mapY);
    ctx.lineTo(x, mapY + mapH);
    ctx.stroke();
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
          : 'rgba(51, 65, 85, 0.16)';
    ctx.beginPath();
    ctx.moveTo(mapX, y);
    ctx.lineTo(mapX + mapW, y);
    ctx.stroke();
  }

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
      isDark ? 'rgba(148, 163, 184, 0.5)' : 'rgba(100, 116, 139, 0.55)',
      1.3,
      [5, 4]
    );
  }

  // 5. Past track (muted) & Future track (bright cyan or amber if post-burn planned)
  strokePolylines(
    opts.activeTrack.pastPolylines,
    isDark ? 'rgba(56, 189, 248, 0.42)' : 'rgba(2, 132, 199, 0.42)',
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
    isDark ? 'rgba(254, 240, 138, 0.55)' : 'rgba(217, 119, 6, 0.6)',
    1.25,
    [3, 3]
  );

  // 6b. Active Ground Station Pin + Label on Earth Map
  if (opts.body.id === 'earth' && opts.stationMarker) {
    const st = opts.stationMarker;
    const stX = lonToX(st.lonDeg);
    const stY = latToY(st.latDeg);
    const stColor = st.inView
      ? isDark
        ? '#34d399'
        : '#047857'
      : isDark
        ? '#94a3b8'
        : '#475569';

    // Visibility ring around station (approximate angular radius projected on Plate Carrée)
    const rx = (st.footprintRadiusDeg / 360) * mapW;
    const ry = (st.footprintRadiusDeg / 180) * mapH;
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(stX, stY, Math.max(8, rx), Math.max(8, ry), 0, 0, Math.PI * 2);
    ctx.fillStyle = st.inView ? 'rgba(16, 185, 129, 0.12)' : 'rgba(148, 163, 184, 0.08)';
    ctx.fill();
    ctx.strokeStyle = stColor;
    ctx.lineWidth = 1.25;
    ctx.setLineDash([4, 3]);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    // Diamond station pin
    ctx.beginPath();
    ctx.moveTo(stX, stY - 5);
    ctx.lineTo(stX + 5, stY);
    ctx.lineTo(stX, stY + 5);
    ctx.lineTo(stX - 5, stY);
    ctx.closePath();
    ctx.fillStyle = stColor;
    ctx.fill();
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = isDark ? '#070b14' : '#ffffff';
    ctx.stroke();

    ctx.font = 'bold 10px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillStyle = stColor;
    ctx.textAlign = 'left';
    ctx.fillText(st.shortName, stX + 7, stY + 3);
  }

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

  // Map outer frame & axis ticks
  ctx.strokeStyle = isDark ? '#334155' : '#94a3b8';
  ctx.lineWidth = 1;
  ctx.strokeRect(mapX, mapY, mapW, mapH);

  ctx.font = '10px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillStyle = isDark ? '#94a3b8' : '#475569';
  ctx.textAlign = 'center';
  for (let lon = -180; lon <= 180; lon += 60) {
    ctx.fillText(`${lon}°`, lonToX(lon), mapY + mapH + 13);
  }
  ctx.textAlign = 'right';
  for (let lat = -60; lat <= 60; lat += 30) {
    ctx.fillText(`${lat}°`, mapX - 5, latToY(lat) + 3);
  }

  ctx.restore();
}
