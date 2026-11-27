import * as THREE from 'three';
import type { CelestialBody } from '../../physics/types';
import { primeMeridianAngle } from '../../physics/frames/transforms';
import type { SceneThemePalette } from '../themePalette';

/**
 * Generates a crisp procedural equirectangular canvas texture for the central body
 * with stylized continents (for Earth), latitude/longitude graticule, equator, and prime meridian.
 * Zero external image fetches -> 100% offline, instant Dark/Light diagram re-theming.
 */
function createBodyCanvasTexture(body: CelestialBody, palette: SceneThemePalette): THREE.CanvasTexture {
  const width = 1024;
  const height = 512;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;

  // Base ocean / surface fill
  ctx.fillStyle = body.id === 'earth' ? palette.bodyOcean : body.colorDark;
  ctx.fillRect(0, 0, width, height);

  // Simplified stylized landmasses for Earth so sidereal rotation is unmistakably visible
  if (body.id === 'earth') {
    ctx.fillStyle = palette.bodyLand;
    const lonLatToXY = (lonDeg: number, latDeg: number): [number, number] => [
      ((lonDeg + 180) / 360) * width,
      ((90 - latDeg) / 180) * height,
    ];
    const drawPoly = (coords: [number, number][]) => {
      if (coords.length === 0) return;
      ctx.beginPath();
      coords.forEach(([lon, lat], idx) => {
        const [x, y] = lonLatToXY(lon, lat);
        if (idx === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.closePath();
      ctx.fill();
    };

    // North America
    drawPoly([
      [-165, 65], [-140, 70], [-95, 72], [-60, 52], [-75, 35],
      [-82, 24], [-97, 26], [-105, 20], [-118, 32], [-130, 54],
    ]);
    // South America
    drawPoly([
      [-79, 10], [-60, 6], [-35, -6], [-40, -23], [-58, -38],
      [-68, -54], [-75, -45], [-72, -18], [-81, -4],
    ]);
    // Europe & Eurasia
    drawPoly([
      [-10, 36], [10, 44], [30, 40], [45, 42], [65, 24], [80, 8],
      [105, 10], [122, 24], [142, 42], [170, 65], [120, 73],
      [60, 70], [20, 70], [0, 50],
    ]);
    // Africa
    drawPoly([
      [-17, 15], [-5, 36], [11, 37], [33, 31], [51, 12],
      [40, -15], [28, -33], [18, -34], [12, -16], [8, 4], [-12, 6],
    ]);
    // Australia
    drawPoly([
      [114, -22], [130, -12], [143, -12], [153, -27],
      [147, -38], [130, -32], [115, -34],
    ]);
    // Greenland
    drawPoly([
      [-52, 60], [-20, 70], [-25, 82], [-58, 78],
    ]);
    // Antarctica strip
    ctx.fillRect(0, height * 0.91, width, height * 0.09);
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
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, height / 2);
  ctx.lineTo(width, height / 2);
  ctx.stroke();

  // Prime Meridian (0 deg longitude) highlight
  ctx.strokeStyle = palette.bodyEquator;
  ctx.lineWidth = 2;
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

  update(body: CelestialBody, simTimeSec: number, theme: 'dark' | 'light', palette: SceneThemePalette): void {
    if (this.lastTheme !== theme || this.lastBodyId !== body.id) {
      this.texture?.dispose();
      this.texture = createBodyCanvasTexture(body, palette);
      this.material.map = this.texture;
      this.material.needsUpdate = true;

      this.atmosphere.visible = theme === 'dark' && Boolean(body.atmosphereColor);
      if (body.atmosphereColor) {
        this.atmosphereMat.color.set(body.atmosphereColor);
      }
      this.lastTheme = theme;
      this.lastBodyId = body.id;
    }

    // Rotate central body around +Y_Three (+Z_BCI) by exact primeMeridianAngle(body, simTimeSec).
    // Three.js SphereGeometry places u=0.5 (lon 0 deg) along +X when rotation.y = -pi/2?
    // Wait: SphereGeometry vertex at phi=pi (u=0.5) is (-cos(pi), 0, sin(pi)) = (+1, 0, 0) = +X_Three!
    // And rotating +X_Three counterclockwise around +Y_Three by +theta moves +X toward -Z_Three (+Y_BCI)!
    // That matches bcfToBci(rotateZ(+theta)) identically!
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
