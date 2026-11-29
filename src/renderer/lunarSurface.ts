/**
 * 100% Offline, Real-Selenographic Equirectangular Lunar Surface Renderer.
 * Renders authentic NASA/IAU Lunar Maria (Near-Side basalt plains + South Pole-Aitken
 * & Mare Orientale on the Far Side), named bright-ray craters (Tycho, Copernicus, Kepler,
 * Aristarchus, Plato, Clavius, Tsiolkovskiy), and seeded highland crater fields with exact
 * 1/cos(lat) equirectangular correction and +/-180 deg longitude wrapping.
 *
 * Shared 1:1 between:
 *  - 3D Central Body (`BodyMesh.ts`, 2048x1024)
 *  - 3D Secondary Moon (`MultiBodySystemLayer.ts`, 512x256)
 *  - 2D Lunar Ground Track (`GroundTrackRenderer.ts`)
 */

interface MareLobe {
  readonly lonDeg: number; // East positive [-180, 180]
  readonly latDeg: number; // North positive [-90, 90]
  readonly radiusDeg: number;
  readonly aspect?: number; // horizontal stretch relative to spherical circle
  readonly tiltRad?: number;
  readonly darkness?: number; // 0..1 (1 = deepest basalt)
}

interface NamedCrater {
  readonly lonDeg: number;
  readonly latDeg: number;
  readonly radiusDeg: number;
  readonly darkFloor?: boolean;
  readonly brightRays?: number; // ray length multiplier (e.g. Tycho, Copernicus)
}

// Real IAU selenographic coordinates of the major lunar maria & basins
const LUNAR_MARIA: readonly MareLobe[] = [
  // Oceanus Procellarum (vast western near-side basalt plain — multi-lobe)
  { lonDeg: -52, latDeg: 22, radiusDeg: 20, aspect: 1.15, tiltRad: -0.35, darkness: 0.78 },
  { lonDeg: -42, latDeg: 6, radiusDeg: 18, aspect: 1.05, tiltRad: 0.2, darkness: 0.76 },
  { lonDeg: -58, latDeg: -2, radiusDeg: 17, aspect: 0.95, tiltRad: -0.15, darkness: 0.74 },
  { lonDeg: -36, latDeg: -10, radiusDeg: 12, aspect: 1.1, darkness: 0.72 }, // Mare Cognitum / Insularum
  // Mare Imbrium (iconic large northern circular basin)
  { lonDeg: -16, latDeg: 33, radiusDeg: 17.5, aspect: 1.04, darkness: 0.88 },
  { lonDeg: -28, latDeg: 42, radiusDeg: 8.5, aspect: 1.2, darkness: 0.78 }, // Sinus Iridum
  // Mare Frigoris (long far-north arc)
  { lonDeg: -15, latDeg: 56, radiusDeg: 6.5, aspect: 2.3, tiltRad: 0.08, darkness: 0.68 },
  { lonDeg: 18, latDeg: 56, radiusDeg: 6.0, aspect: 2.2, tiltRad: -0.1, darkness: 0.66 },
  // Mare Serenitatis
  { lonDeg: 18, latDeg: 27, radiusDeg: 11.2, aspect: 0.96, darkness: 0.86 },
  // Mare Tranquillitatis (Apollo 11!)
  { lonDeg: 31, latDeg: 9, radiusDeg: 12.5, aspect: 1.18, tiltRad: -0.25, darkness: 0.92 },
  { lonDeg: 22, latDeg: 4, radiusDeg: 7.5, aspect: 1.1, darkness: 0.85 },
  // Mare Vaporum & Sinus Medii (Prime Meridian landmark!)
  { lonDeg: 4, latDeg: 13, radiusDeg: 5.5, aspect: 1.1, darkness: 0.75 },
  { lonDeg: 1, latDeg: 2, radiusDeg: 4.5, aspect: 1.15, darkness: 0.72 },
  // Mare Fecunditatis
  { lonDeg: 51, latDeg: -7, radiusDeg: 10.5, aspect: 0.86, tiltRad: 0.18, darkness: 0.82 },
  // Mare Nectaris
  { lonDeg: 35, latDeg: -15, radiusDeg: 6.8, aspect: 1.0, darkness: 0.82 },
  // Mare Crisium (distinct isolated eastern oval)
  { lonDeg: 59, latDeg: 17, radiusDeg: 7.4, aspect: 1.16, tiltRad: -0.08, darkness: 0.94 },
  // Mare Nubium & Mare Humorum (southern near side)
  { lonDeg: -17, latDeg: -21, radiusDeg: 11.5, aspect: 1.25, tiltRad: 0.15, darkness: 0.78 },
  { lonDeg: -39, latDeg: -24, radiusDeg: 7.2, aspect: 1.02, darkness: 0.85 },
  // Eastern limb: Mare Smythii & Mare Marginis
  { lonDeg: 87, latDeg: -1, radiusDeg: 6.0, aspect: 0.95, darkness: 0.76 },
  { lonDeg: 86, latDeg: 13, radiusDeg: 5.2, aspect: 0.9, darkness: 0.7 },
  // Western limb: Mare Orientale (iconic bullseye basin!)
  { lonDeg: -93, latDeg: -19, radiusDeg: 8.5, aspect: 1.0, darkness: 0.84 },
  // Far Side: South Pole–Aitken Basin (giant ancient dark-tinted basin!)
  { lonDeg: -169, latDeg: -53, radiusDeg: 34, aspect: 1.15, tiltRad: 0.15, darkness: 0.42 },
  { lonDeg: -152, latDeg: -36, radiusDeg: 10, aspect: 1.0, darkness: 0.62 }, // Apollo Basin
  // Far Side: Mare Moscoviense (distinct small northern far-side mare)
  { lonDeg: 148, latDeg: 27, radiusDeg: 6.2, aspect: 1.02, darkness: 0.88 },
  { lonDeg: 136, latDeg: -12, radiusDeg: 7.5, aspect: 1.1, darkness: 0.34 }, // Mare Ingenii / far-side tint
];

const NAMED_CRATERS: readonly NamedCrater[] = [
  // Bright-ray craters (super recognizable!)
  { lonDeg: -11.2, latDeg: -43.3, radiusDeg: 2.3, brightRays: 5.5 }, // Tycho
  { lonDeg: -20.1, latDeg: 9.6, radiusDeg: 2.5, brightRays: 4.2 }, // Copernicus
  { lonDeg: -38.0, latDeg: 8.1, radiusDeg: 1.5, brightRays: 3.4 }, // Kepler
  { lonDeg: -47.4, latDeg: 23.7, radiusDeg: 1.5, brightRays: 3.2 }, // Aristarchus
  { lonDeg: 163.0, latDeg: 16.0, radiusDeg: 2.1, brightRays: 3.6 }, // Giordano Bruno / Jackson-like far-side ray
  { lonDeg: -163.0, latDeg: 22.0, radiusDeg: 2.0, brightRays: 3.4 }, // Jackson (far side)
  // Dark-floored & major walled plains
  { lonDeg: -9.3, latDeg: 51.6, radiusDeg: 2.3, darkFloor: true }, // Plato
  { lonDeg: -68.6, latDeg: -5.2, radiusDeg: 3.4, darkFloor: true }, // Grimaldi
  { lonDeg: 129.0, latDeg: -20.4, radiusDeg: 3.6, darkFloor: true }, // Tsiolkovskiy (iconic far-side crater!)
  { lonDeg: -14.4, latDeg: -58.4, radiusDeg: 4.2 }, // Clavius
  { lonDeg: -1.8, latDeg: -9.2, radiusDeg: 2.8 }, // Ptolemaeus
  { lonDeg: -4.0, latDeg: 29.7, radiusDeg: 1.9 }, // Archimedes
  { lonDeg: 61.0, latDeg: -8.9, radiusDeg: 2.5 }, // Langrenus
  { lonDeg: 60.4, latDeg: -25.3, radiusDeg: 3.0 }, // Petavius
  { lonDeg: -129.0, latDeg: 1.5, radiusDeg: 6.2 }, // Hertzsprung (huge far-side basin)
  { lonDeg: -157.4, latDeg: -4.0, radiusDeg: 5.2 }, // Korolev (far side)
  { lonDeg: 141.0, latDeg: 14.0, radiusDeg: 4.4 }, // Mendeleev (far side)
  { lonDeg: 112.0, latDeg: -28.0, radiusDeg: 4.0 }, // Gagarin (far side)
  { lonDeg: 0.0, latDeg: -88.5, radiusDeg: 1.6 }, // Shackleton (South Pole)
];

function createSeededRand(seedInit: number): () => number {
  let seed = seedInit >>> 0;
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0xffffffff;
  };
}

/**
 * Draws an equirectangular lunar surface onto `ctx` inside the rectangle
 * `[mapX, mapY, mapW, mapH]` with exact +/-180 deg horizontal wrapping and
 * spherical 1/cos(lat) aspect compensation so basins & craters stay round in 3D.
 */
export function drawMoonEquirectangularSurface(
  ctx: CanvasRenderingContext2D,
  mapX: number,
  mapY: number,
  mapW: number,
  mapH: number,
  theme: 'dark' | 'light'
): void {
  const isDark = theme === 'dark';
  const lonToX = (lonDeg: number) => mapX + ((lonDeg + 180) / 360) * mapW;
  const latToY = (latDeg: number) => mapY + ((90 - latDeg) / 180) * mapH;
  const pxPerDegLat = mapH / 180;
  const pxPerDegLon = mapW / 360;

  ctx.save();
  ctx.beginPath();
  ctx.rect(mapX, mapY, mapW, mapH);
  ctx.clip();

  // 1. Bright Anorthositic Lunar Highlands Base
  ctx.fillStyle = isDark ? '#9aa3b2' : '#d8dee9';
  ctx.fillRect(mapX, mapY, mapW, mapH);

  // Helper to draw a wrapped spherical-corrected ellipse across -width, 0, +width
  const drawWrappedBlob = (
    lonDeg: number,
    latDeg: number,
    radiusDeg: number,
    aspect: number,
    tiltRad: number,
    drawFn: (cx: number, cy: number, rx: number, ry: number) => void
  ) => {
    const cosLat = Math.max(0.22, Math.cos((latDeg * Math.PI) / 180));
    const rx = (radiusDeg / cosLat) * pxPerDegLon * aspect;
    const ry = radiusDeg * pxPerDegLat;
    const baseCx = lonToX(lonDeg);
    const cy = latToY(latDeg);

    for (const shift of [-mapW, 0, mapW]) {
      const cx = baseCx + shift;
      if (cx + rx < mapX - 4 || cx - rx > mapX + mapW + 4) continue;
      ctx.save();
      ctx.translate(cx, cy);
      if (tiltRad !== 0) ctx.rotate(tiltRad);
      drawFn(0, 0, rx, ry);
      ctx.restore();
    }
  };

  // 2. Soft Highland Albedo Mottling (organic regolith texture)
  const randMottle = createSeededRand(0x4d4f4f4e);
  for (let i = 0; i < 85; i++) {
    const lon = randMottle() * 360 - 180;
    const lat = (randMottle() * 2 - 1) * 78;
    const rad = 5 + randMottle() * 14;
    const bright = randMottle() > 0.5;
    const alpha = 0.05 + randMottle() * 0.08;
    drawWrappedBlob(lon, lat, rad, 1.15, (randMottle() - 0.5) * 1.2, (cx, cy, rx, ry) => {
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      ctx.fillStyle = bright
        ? isDark
          ? `rgba(226, 232, 240, ${alpha})`
          : `rgba(255, 255, 255, ${alpha * 1.4})`
        : isDark
          ? `rgba(51, 65, 85, ${alpha})`
          : `rgba(100, 116, 139, ${alpha})`;
      ctx.fill();
    });
  }

  // 3. Major Lunar Maria (Dark Basalt Plains — unmistakable Near Side & Far Side landmarks!)
  for (const mare of LUNAR_MARIA) {
    const d = mare.darkness ?? 0.8;
    const aspect = mare.aspect ?? 1.0;
    const tilt = mare.tiltRad ?? 0;

    // Outer feathered mare shore
    drawWrappedBlob(mare.lonDeg, mare.latDeg, mare.radiusDeg * 1.18, aspect, tilt, (cx, cy, rx, ry) => {
      const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(rx, ry));
      const baseRgb = isDark ? '52, 60, 74' : '118, 129, 146';
      grad.addColorStop(0, `rgba(${baseRgb}, ${(0.45 * d).toFixed(3)})`);
      grad.addColorStop(0.7, `rgba(${baseRgb}, ${(0.24 * d).toFixed(3)})`);
      grad.addColorStop(1, `rgba(${baseRgb}, 0)`);
      ctx.save();
      ctx.scale(rx / Math.max(1, Math.max(rx, ry)), ry / Math.max(1, Math.max(rx, ry)));
      ctx.beginPath();
      ctx.arc(cx, cy, Math.max(rx, ry), 0, Math.PI * 2);
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.restore();
    });

    // Core dark basalt fill
    drawWrappedBlob(mare.lonDeg, mare.latDeg, mare.radiusDeg, aspect, tilt, (cx, cy, rx, ry) => {
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      ctx.fillStyle = isDark
        ? `rgba(55, 64, 79, ${(0.72 * d).toFixed(3)})`
        : `rgba(128, 139, 156, ${(0.58 * d).toFixed(3)})`;
      ctx.fill();
    });
  }

  // Mare Orientale bright concentric mountain ring (Cordillera/Rook)
  drawWrappedBlob(-93, -19, 11.2, 1.0, 0, (cx, cy, rx, ry) => {
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.strokeStyle = isDark ? 'rgba(203, 213, 225, 0.45)' : 'rgba(248, 250, 252, 0.65)';
    ctx.lineWidth = Math.max(1, mapW * 0.0018);
    ctx.stroke();
  });

  // 4. Deterministic Seeded Highland Crater Field (heavier on the Far Side highlands!)
  const randCrater = createSeededRand(0x00a11011);
  for (let i = 0; i < 190; i++) {
    // Bias 62% of background craters toward the Far Side (|lon| > 85 deg) & southern highlands
    const farSideBias = randCrater() < 0.62;
    const lon = farSideBias
      ? (randCrater() < 0.5 ? 1 : -1) * (82 + randCrater() * 98)
      : randCrater() * 360 - 180;
    const lat = (randCrater() * 2 - 1) * 82;
    const rad = 0.7 + Math.pow(randCrater(), 2.2) * 3.8;

    drawWrappedBlob(lon, lat, rad, 1.0, 0, (cx, cy, rx, ry) => {
      // Subtle recessed floor
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      ctx.fillStyle = isDark ? 'rgba(68, 78, 94, 0.34)' : 'rgba(148, 163, 184, 0.28)';
      ctx.fill();
      // Subtle sunlit upper-left rim + shadowed lower-right rim
      ctx.lineWidth = Math.max(0.6, Math.min(2.0, ry * 0.22));
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, 0, Math.PI * 0.85, Math.PI * 1.95);
      ctx.strokeStyle = isDark ? 'rgba(226, 232, 240, 0.42)' : 'rgba(255, 255, 255, 0.65)';
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, 0, -Math.PI * 0.05, Math.PI * 0.85);
      ctx.strokeStyle = isDark ? 'rgba(30, 41, 59, 0.45)' : 'rgba(71, 85, 105, 0.35)';
      ctx.stroke();
    });
  }

  // 5. Iconic Named Craters & Bright Ejecta Ray Systems (Tycho, Copernicus, Kepler, Aristarchus, Plato, Tsiolkovskiy)
  for (const cr of NAMED_CRATERS) {
    if (cr.brightRays) {
      drawWrappedBlob(cr.lonDeg, cr.latDeg, cr.radiusDeg * cr.brightRays, 1.0, 0, (cx, cy, rx, ry) => {
        // Soft bright ejecta blanket
        const maxR = Math.max(1, Math.max(rx, ry));
        const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, maxR);
        grad.addColorStop(0, isDark ? 'rgba(241, 245, 249, 0.55)' : 'rgba(255, 255, 255, 0.72)');
        grad.addColorStop(0.35, isDark ? 'rgba(226, 232, 240, 0.22)' : 'rgba(255, 255, 255, 0.32)');
        grad.addColorStop(1, 'rgba(241, 245, 249, 0)');
        ctx.save();
        ctx.scale(rx / maxR, ry / maxR);
        ctx.beginPath();
        ctx.arc(cx, cy, maxR, 0, Math.PI * 2);
        ctx.fillStyle = grad;
        ctx.fill();
        ctx.restore();

        // Crisp radial ejecta rays
        ctx.strokeStyle = isDark ? 'rgba(241, 245, 249, 0.30)' : 'rgba(255, 255, 255, 0.48)';
        ctx.lineWidth = Math.max(0.75, mapW * 0.0012);
        const rayCount = 9;
        for (let rIdx = 0; rIdx < rayCount; rIdx++) {
          const ang = (rIdx / rayCount) * Math.PI * 2 + (cr.lonDeg * 0.07);
          const lenScale = 0.65 + ((rIdx * 37) % 10) * 0.045;
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.lineTo(cx + Math.cos(ang) * rx * lenScale, cy + Math.sin(ang) * ry * lenScale);
          ctx.stroke();
        }
      });
    }

    drawWrappedBlob(cr.lonDeg, cr.latDeg, cr.radiusDeg, 1.0, 0, (cx, cy, rx, ry) => {
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      ctx.fillStyle = cr.darkFloor
        ? isDark
          ? 'rgba(42, 50, 64, 0.85)'
          : 'rgba(100, 114, 132, 0.72)'
        : isDark
          ? 'rgba(130, 140, 156, 0.55)'
          : 'rgba(203, 213, 225, 0.55)';
      ctx.fill();

      ctx.lineWidth = Math.max(0.9, Math.min(2.6, ry * 0.25));
      ctx.strokeStyle = isDark ? 'rgba(241, 245, 249, 0.72)' : 'rgba(255, 255, 255, 0.85)';
      ctx.stroke();
    });
  }

  ctx.restore();
}
