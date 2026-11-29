import type { RelativeTrajectorySeries } from '../../physics/rendezvous/lvlh';

export type RelativePlotAutoMode = 'full' | 'current';

export interface RelativePlotRenderParams {
  readonly theme: 'dark' | 'light';
  readonly series: RelativeTrajectorySeries;
  /** Half-width of V-Bar view in km, or null for automatic fit */
  readonly manualHalfSpanKm: number | null;
  /** Automatic framing mode when manualHalfSpanKm is null: 'full' (entire trajectory) or 'current' (Target + Chaser now) */
  readonly autoMode?: RelativePlotAutoMode;
  /** Optional pan center offset in km (V-Bar, R-Bar) */
  readonly panCenterKm?: readonly [number, number];
  readonly showSafetyZones: boolean;
}

export const MIN_RPO_HALF_SPAN_KM = 0.15; // 150 m (crisp Keep-Out Sphere docking zoom)
export const MAX_RPO_HALF_SPAN_KM = 10_000;

export function clampRpoHalfSpanKm(km: number): number {
  if (!Number.isFinite(km)) return 10;
  return Math.max(MIN_RPO_HALF_SPAN_KM, Math.min(MAX_RPO_HALF_SPAN_KM, km));
}

/**
 * Computes the automatic V-Bar half-span (km) preserving 1:1 physical aspect ratio.
 * - 'full': frames Target (0,0) plus the full past/future relative trajectory.
 * - 'current': tightly frames Target (0,0) and the Chaser's instantaneous position (auto-zooms IN on approach!).
 */
export function computeAutoHalfSpanKm(
  series: RelativeTrajectorySeries,
  aspect: number,
  autoMode: RelativePlotAutoMode = 'full'
): number {
  const safeAspect = Math.max(0.5, aspect);
  if (autoMode === 'current') {
    const curV = Math.abs(series.current.vBarMeters) / 1000;
    const curR = Math.abs(series.current.rBarMeters) / 1000;
    return clampRpoHalfSpanKm(Math.max(curV * 1.45, curR * 1.55 * safeAspect, 0.5));
  }

  let maxV = Math.max(2.5, Math.abs(series.current.vBarMeters) / 1000);
  let maxR = Math.max(1.2, Math.abs(series.current.rBarMeters) / 1000);
  for (const pt of series.futurePoints) {
    maxV = Math.max(maxV, Math.abs(pt.vBarMeters) / 1000);
    maxR = Math.max(maxR, Math.abs(pt.rBarMeters) / 1000);
  }
  for (const pt of series.pastPoints) {
    maxV = Math.max(maxV, Math.abs(pt.vBarMeters) / 1000);
    maxR = Math.max(maxR, Math.abs(pt.rBarMeters) / 1000);
  }
  // Preserve true 1:1 geometry so a 2:1 Football ellipse looks truly 2:1!
  return clampRpoHalfSpanKm(Math.max(maxV * 1.18, maxR * 1.25 * safeAspect, 3.0));
}

function formatAxisKm(km: number): string {
  const abs = Math.abs(km);
  if (abs < 1e-6) return '0';
  if (abs < 1) return `${Math.round(km * 1000)}m`;
  if (abs < 10) return `${km.toFixed(1)}k`;
  return `${Math.round(km)}k`;
}

/**
 * Renders a crisp high-DPI 2D Target-Centered LVLH / RIC Relative Motion Plot:
 * Horizontal = V-Bar (+Along-Track ahead, -Behind), Vertical = R-Bar (+Radial above, -Below).
 * Includes NASA Approach Ellipsoid (4 km x 2 km), Keep-Out Sphere (200 m), past/future arcs,
 * maneuver node diamonds, closest-approach point, and instantaneous chaser velocity arrow.
 * Returns the active half-width in km and pixels-per-km so callers can drive smooth wheel zoom & pan.
 */
export function renderRelativeMotionCanvas(
  canvas: HTMLCanvasElement,
  params: RelativePlotRenderParams
): { halfVKm: number; pxPerKm: number; aspect: number } | null {
  const {
    theme,
    series,
    manualHalfSpanKm,
    autoMode = 'full',
    panCenterKm = [0, 0],
    showSafetyZones,
  } = params;
  const rect = canvas.getBoundingClientRect();
  const cssW = Math.max(200, Math.floor(rect.width));
  const cssH = Math.max(120, Math.floor(rect.height));
  const dpr = Math.min(window.devicePixelRatio || 1, 2);

  if (canvas.width !== Math.round(cssW * dpr) || canvas.height !== Math.round(cssH * dpr)) {
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
  }

  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.save();
  ctx.scale(dpr, dpr);

  const isDark = theme === 'dark';
  const bgColor = isDark ? '#070b14' : '#f8fafc';
  const gridColor = isDark ? 'rgba(148, 163, 184, 0.14)' : 'rgba(100, 116, 139, 0.18)';
  const axisColor = isDark ? 'rgba(148, 163, 184, 0.42)' : 'rgba(71, 85, 105, 0.5)';
  const labelColor = isDark ? '#94a3b8' : '#475569';
  const preBurnColor = isDark ? '#38bdf8' : '#0284c7';
  const postBurnColor = isDark ? '#fbbf24' : '#d97706';
  const pastColor = isDark ? 'rgba(148, 163, 184, 0.45)' : 'rgba(100, 116, 139, 0.5)';
  const targetColor = isDark ? '#c084fc' : '#7c3aed';
  const chaserColor = isDark ? '#fde047' : '#ca8a04';
  const caColor = isDark ? '#f472b6' : '#db2777';

  ctx.fillStyle = bgColor;
  ctx.fillRect(0, 0, cssW, cssH);

  const padL = 48;
  const padR = 16;
  const padT = 16;
  const padB = 26;
  const plotW = Math.max(60, cssW - padL - padR);
  const plotH = Math.max(50, cssH - padT - padB);
  const aspect = plotW / plotH;

  // Determine V-Bar / R-Bar bounds around panCenterKm preserving 1:1 physical aspect ratio!
  const halfVKm =
    manualHalfSpanKm !== null
      ? clampRpoHalfSpanKm(manualHalfSpanKm)
      : computeAutoHalfSpanKm(series, aspect, autoMode);
  const halfRKm = halfVKm / aspect;

  const panVKm = panCenterKm[0] ?? 0;
  const panRKm = panCenterKm[1] ?? 0;
  const pxPerKm = plotW / (2 * halfVKm);
  // Screen pixel position of Target origin (0, 0) shifted by pan center
  const cx = padL + plotW * 0.5 - panVKm * pxPerKm;
  const cy = padT + plotH * 0.5 + panRKm * pxPerKm;

  const toX = (vBarMeters: number) => cx + (vBarMeters / 1000) * pxPerKm;
  const toY = (rBarMeters: number) => cy - (rBarMeters / 1000) * pxPerKm;

  // Clip plot interior
  ctx.save();
  ctx.beginPath();
  ctx.rect(padL, padT, plotW, plotH);
  ctx.clip();

  // Grid lines (nice power-of-10 step)
  const rawStep = halfVKm / 4;
  const mag = Math.pow(10, Math.floor(Math.log10(Math.max(0.01, rawStep))));
  const normStep = rawStep / mag;
  const stepKm = (normStep < 1.5 ? 1 : normStep < 3.5 ? 2 : normStep < 7.5 ? 5 : 10) * mag;

  const vMinKm = panVKm - halfVKm;
  const vMaxKm = panVKm + halfVKm;
  const rMinKm = panRKm - halfRKm;
  const rMaxKm = panRKm + halfRKm;

  ctx.strokeStyle = gridColor;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let v = Math.floor(vMinKm / stepKm) * stepKm; v <= vMaxKm + stepKm * 0.5; v += stepKm) {
    const x = cx + v * pxPerKm;
    ctx.moveTo(x, padT);
    ctx.lineTo(x, padT + plotH);
  }
  for (let r = Math.floor(rMinKm / stepKm) * stepKm; r <= rMaxKm + stepKm * 0.5; r += stepKm) {
    const y = cy - r * pxPerKm;
    ctx.moveTo(padL, y);
    ctx.lineTo(padL + plotW, y);
  }
  ctx.stroke();

  // Principal V-Bar & R-Bar Axes
  ctx.strokeStyle = axisColor;
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  if (cy >= padT && cy <= padT + plotH) {
    ctx.moveTo(padL, cy);
    ctx.lineTo(padL + plotW, cy);
  }
  if (cx >= padL && cx <= padL + plotW) {
    ctx.moveTo(cx, padT);
    ctx.lineTo(cx, padT + plotH);
  }
  ctx.stroke();

  // NASA ISS Safety Envelopes (Approach Ellipsoid 4 km x 2 km & Keep-Out Sphere 200 m)
  if (showSafetyZones) {
    const aeRx = 4 * pxPerKm; // 4 km V-Bar semi-axis
    const aeRy = 2 * pxPerKm; // 2 km R-Bar semi-axis
    if (aeRx >= 5 && aeRx < plotW * 2) {
      ctx.save();
      ctx.strokeStyle = isDark ? 'rgba(56, 189, 248, 0.55)' : 'rgba(2, 132, 199, 0.6)';
      ctx.fillStyle = isDark ? 'rgba(56, 189, 248, 0.08)' : 'rgba(2, 132, 199, 0.07)';
      ctx.setLineDash([4, 3]);
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.ellipse(cx, cy, aeRx, aeRy, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      if (aeRx >= 26) {
        ctx.setLineDash([]);
        ctx.fillStyle = isDark ? 'rgba(56, 189, 248, 0.85)' : 'rgba(2, 132, 199, 0.85)';
        ctx.font = '600 9px ui-monospace, SFMono-Regular, Menlo, monospace';
        ctx.fillText('AE 4×2km', cx + aeRx + 4, cy + aeRy * 0.65);
      }
      ctx.restore();
    }

    const kosR = 0.2 * pxPerKm; // 200 m radius
    if (kosR >= 3 && kosR < plotW * 1.5) {
      ctx.save();
      ctx.strokeStyle = isDark ? 'rgba(251, 113, 133, 0.8)' : 'rgba(225, 29, 72, 0.75)';
      ctx.fillStyle = isDark ? 'rgba(251, 113, 133, 0.14)' : 'rgba(225, 29, 72, 0.1)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(cx, cy, kosR, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      if (kosR >= 16) {
        ctx.fillStyle = isDark ? '#fb7185' : '#e11d48';
        ctx.font = '600 9px ui-monospace, SFMono-Regular, Menlo, monospace';
        ctx.fillText('KOS 200m', cx + kosR + 3, cy + 10);
      }
      ctx.restore();
    }
  }

  // Past relative trail
  if (series.pastPoints.length > 1) {
    ctx.save();
    ctx.strokeStyle = pastColor;
    ctx.setLineDash([3, 3]);
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    series.pastPoints.forEach((pt, idx) => {
      const x = toX(pt.vBarMeters);
      const y = toY(pt.rBarMeters);
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();
    ctx.restore();
  }

  // Future relative trajectory (split into pre-burn cyan solid vs post-burn amber dashed)
  if (series.futurePoints.length > 1) {
    for (let i = 1; i < series.futurePoints.length; i++) {
      const p0 = series.futurePoints[i - 1]!;
      const p1 = series.futurePoints[i]!;
      ctx.save();
      ctx.strokeStyle = p1.isPostBurn ? postBurnColor : preBurnColor;
      ctx.lineWidth = 2.0;
      if (p1.isPostBurn) ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.moveTo(toX(p0.vBarMeters), toY(p0.rBarMeters));
      ctx.lineTo(toX(p1.vBarMeters), toY(p1.rBarMeters));
      ctx.stroke();
      ctx.restore();
    }
  }

  // Planned Burn Markers on V-Bar/R-Bar curve
  for (const bm of series.burnMarkers) {
    const bx = toX(bm.vBarMeters);
    const by = toY(bm.rBarMeters);
    ctx.fillStyle = postBurnColor;
    ctx.beginPath();
    ctx.moveTo(bx, by - 5);
    ctx.lineTo(bx + 5, by);
    ctx.lineTo(bx, by + 5);
    ctx.lineTo(bx - 5, by);
    ctx.closePath();
    ctx.fill();
  }

  // Closest Approach marker
  if (series.closestApproachPoint) {
    const caX = toX(series.closestApproachPoint.vBarMeters);
    const caY = toY(series.closestApproachPoint.rBarMeters);
    ctx.save();
    ctx.strokeStyle = caColor;
    ctx.lineWidth = 1.4;
    ctx.setLineDash([3, 2]);
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(caX, caY);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = caColor;
    ctx.beginPath();
    ctx.arc(caX, caY, 4.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Target Spacecraft fixed at Origin (0, 0)
  ctx.save();
  ctx.fillStyle = targetColor;
  ctx.strokeStyle = isDark ? '#070b14' : '#ffffff';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(cx, cy, 5.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = targetColor;
  ctx.font = '700 10px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillText('Target (0,0)', cx + 8, cy - 7);
  ctx.restore();

  // Current Chaser Position + Relative Velocity Vector Arrow
  const scX = toX(series.current.vBarMeters);
  const scY = toY(series.current.rBarMeters);
  const vRelMag = Math.hypot(series.current.vDotMps, series.current.rDotMps);
  if (vRelMag > 0.05) {
    const arrowLen = Math.min(32, Math.max(12, Math.log10(1 + vRelMag) * 14));
    const ux = series.current.vDotMps / vRelMag;
    const uy = -series.current.rDotMps / vRelMag;
    const tx = scX + ux * arrowLen;
    const ty = scY + uy * arrowLen;
    ctx.strokeStyle = '#34d399';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(scX, scY);
    ctx.lineTo(tx, ty);
    ctx.stroke();
  }

  ctx.fillStyle = chaserColor;
  ctx.strokeStyle = isDark ? '#070b14' : '#ffffff';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(scX, scY, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.restore(); // End clip

  // Plot Border
  ctx.strokeStyle = axisColor;
  ctx.lineWidth = 1;
  ctx.strokeRect(padL, padT, plotW, plotH);

  // Axis Tick Labels (outside clip)
  ctx.fillStyle = labelColor;
  ctx.font = '10px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  for (let v = Math.floor(vMinKm / stepKm) * stepKm; v <= vMaxKm + stepKm * 0.5; v += stepKm) {
    const x = cx + v * pxPerKm;
    if (x < padL + 14 || x > padL + plotW - 14) continue;
    ctx.fillText(formatAxisKm(v), x, padT + plotH + 4);
  }
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  for (let r = Math.floor(rMinKm / stepKm) * stepKm; r <= rMaxKm + stepKm * 0.5; r += stepKm) {
    const y = cy - r * pxPerKm;
    if (y < padT + 8 || y > padT + plotH - 8) continue;
    ctx.fillText(formatAxisKm(r), padL - 5, y);
  }

  // Axis Titles
  ctx.font = '700 10px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillStyle = isDark ? '#cbd5e1' : '#334155';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'top';
  ctx.fillText('+V-Bar (Ahead) →', padL + plotW - 4, padT + 4);
  ctx.textAlign = 'left';
  ctx.fillText('↑ +R-Bar (Above)', padL + 6, padT + 4);

  ctx.restore();
  return { halfVKm, pxPerKm, aspect };
}
