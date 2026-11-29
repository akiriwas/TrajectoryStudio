import * as THREE from 'three';
import { geoEquirectangular, geoPath } from 'd3-geo';
import type { CelestialBody } from '../../physics/types';
import { primeMeridianAngle } from '../../physics/frames/transforms';
import type { SceneThemePalette } from '../themePalette';
import { EARTH_BORDERS_GEOJSON, EARTH_LAND_GEOJSON } from '../groundtrack/worldCoastlines';
import { drawMoonEquirectangularSurface } from '../lunarSurface';

/**
 * Generates a high-resolution equirectangular canvas texture for the central body
 * using real Natural Earth 110m coastlines & borders (for Earth) and real selenographic
 * lunar maria & craters (for Moon), matching the 2D Ground Track 1:1.
 * Zero external image fetches -> 100% offline, instant Dark/Light diagram re-theming.
 */
function createBodyCanvasTexture(
  body: CelestialBody,
  theme: 'dark' | 'light',
  palette: SceneThemePalette
): THREE.CanvasTexture {
  const width = 2048;
  const height = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  // Base ocean / surface fill
  ctx.fillStyle = body.id === 'earth' ? palette.bodyOcean : body.colorDark;
  ctx.fillRect(0, 0, width, height);

  // Real Natural Earth 110m landmasses & subtle borders for Earth
  if (body.id === 'earth') {
    const projection = geoEquirectangular().fitExtent(
      [
        [0, 0],
        [width, height],
      ],
      { type: 'Sphere' }
    );
    const path = geoPath(projection, ctx);

    ctx.beginPath();
    path(EARTH_LAND_GEOJSON);
    ctx.fillStyle = palette.bodyLand;
    ctx.fill();
    ctx.strokeStyle = palette.bodyGrid;
    ctx.lineWidth = 1.2;
    ctx.stroke();

    ctx.beginPath();
    path(EARTH_BORDERS_GEOJSON);
    ctx.strokeStyle = palette.bodyGrid;
    ctx.lineWidth = 0.75;
    ctx.stroke();
  } else if (body.id === 'moon') {
    drawMoonEquirectangularSurface(ctx, 0, 0, width, height, theme);
  }

  // Latitude / Longitude graticule every 30 deg
  ctx.strokeStyle = palette.bodyGrid;
  ctx.lineWidth = 1.25;
  for (let lon = -150; lon <= 180; lon += 30) {
    const x = ((lon + 180) / 360) * width;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, height);
    ctx.stroke();
  }
  for (let lat = -60; lat <= 60; lat += 30) {
    const y = ((90 - lat) / 180) * height;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();
  }

  // Equator highlight
  ctx.strokeStyle = palette.bodyEquator;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(0, height / 2);
  ctx.lineTo(width, height / 2);
  ctx.stroke();

  // Prime Meridian (0 deg longitude) highlight
  ctx.strokeStyle = palette.bodyEquator;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(width / 2, 0);
  ctx.lineTo(width / 2, height);
  ctx.stroke();

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.needsUpdate = true;
  return texture;
}

export class BodyMesh {
  readonly group = new THREE.Group();
  private readonly sphere: THREE.Mesh;
  private readonly material: THREE.MeshStandardMaterial;
  private readonly atmosphere: THREE.Mesh;
  private readonly atmosphereMat: THREE.MeshBasicMaterial;
  private readonly spinAxisLine: THREE.Line;
  private texture: THREE.CanvasTexture | null = null;
  private lastTheme: 'dark' | 'light' | null = null;
  private lastBodyId: string | null = null;

  constructor() {
    const geom = new THREE.SphereGeometry(1, 64, 48);
    this.material = new THREE.MeshStandardMaterial({
      roughness: 0.78,
      metalness: 0.05,
    });
    this.sphere = new THREE.Mesh(geom, this.material);
    this.group.add(this.sphere);

    // Subtle atmospheric halo (visible in dark mode for bodies with atmosphere)
    const atmoGeom = new THREE.SphereGeometry(1.032, 48, 32);
    this.atmosphereMat = new THREE.MeshBasicMaterial({
      color: 0x60a5fa,
      transparent: true,
      opacity: 0.14,
      side: THREE.BackSide,
      depthWrite: false,
    });
    this.atmosphere = new THREE.Mesh(atmoGeom, this.atmosphereMat);
    this.group.add(this.atmosphere);

    // North-South Spin Axis (+Z_BCI -> +Y_Three)
    const axisGeom = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, -1.35, 0),
      new THREE.Vector3(0, 1.35, 0),
    ]);
    this.spinAxisLine = new THREE.Line(
      axisGeom,
      new THREE.LineBasicMaterial({ color: 0x94a3b8, transparent: true, opacity: 0.5 })
    );
    this.group.add(this.spinAxisLine);
  }

  update(
    body: CelestialBody,
    simTimeSec: number,
    theme: 'dark' | 'light',
    palette: SceneThemePalette,
    options?: {
      applyObliquity?: boolean;
      visualRadiusScale?: number;
    }
  ): void {
    if (this.lastTheme !== theme || this.lastBodyId !== body.id) {
      this.texture?.dispose();
      this.texture = createBodyCanvasTexture(body, theme, palette);
      this.material.map = this.texture;
      this.material.roughness = body.id === 'moon' ? 0.94 : 0.78;
      this.material.metalness = body.id === 'moon' ? 0.02 : 0.05;
      if (body.id === 'sun') {
        this.material.emissive.setHex(0xf59e0b);
        this.material.emissiveIntensity = theme === 'dark' ? 0.85 : 0.45;
      } else {
        this.material.emissive.setHex(0x000000);
        this.material.emissiveIntensity = 0;
      }
      this.material.needsUpdate = true;

      this.atmosphere.visible = theme === 'dark' && Boolean(body.atmosphereColor);
      if (body.atmosphereColor) {
        this.atmosphereMat.color.set(body.atmosphereColor);
      }
      this.lastTheme = theme;
      this.lastBodyId = body.id;
    }

    const rScale = options?.visualRadiusScale ?? 1;
    this.group.scale.setScalar(rScale);

    // Phase 1.5 §2.1 Obliquity Discipline: visual axial tilt applies ONLY in Solar System Ecliptic J2000 mode
    this.group.rotation.x = options?.applyObliquity ? body.obliquityRad : 0;

    const theta = primeMeridianAngle(body, simTimeSec);
    this.sphere.rotation.y = theta;
  }

  dispose(): void {
    this.texture?.dispose();
    this.sphere.geometry.dispose();
    this.material.dispose();
    this.atmosphere.geometry.dispose();
    this.atmosphereMat.dispose();
    this.spinAxisLine.geometry.dispose();
    (this.spinAxisLine.material as THREE.Material).dispose();
  }
}
