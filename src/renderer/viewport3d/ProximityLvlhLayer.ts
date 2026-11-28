import * as THREE from 'three';
import { CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import type { RelativeTrajectorySeries } from '../../physics/rendezvous/lvlh';
import { screenConstantScale, worldUnitsPerPixel } from '../screenScale';

function makeProxTag(text: string, color: string, bg: string, border: string): CSS2DObject {
  const el = document.createElement('div');
  el.textContent = text;
  el.style.padding = '1px 5px';
  el.style.borderRadius = '4px';
  el.style.fontSize = '10px';
  el.style.fontWeight = '700';
  el.style.fontFamily = 'ui-monospace, SFMono-Regular, Menlo, monospace';
  el.style.whiteSpace = 'nowrap';
  el.style.color = color;
  el.style.background = bg;
  el.style.border = `1px solid ${border}`;
  el.style.pointerEvents = 'none';
  return new CSS2DObject(el);
}

/**
 * Floating-Origin 3D Target-Centered LVLH Proximity Operations Layer.
 * Scale: 1 scene unit = 1 km (1,000 m), keeping Target at exact (0, 0, 0) with zero GPU jitter
 * from 500 km approach down to 10 m docking!
 * Axes: +X = +V-Bar (Ahead), +Y = +R-Bar (Radial Above), +Z = +C-Bar (Cross-Track).
 */
export class ProximityLvlhLayer {
  readonly group = new THREE.Group();
  private readonly dynamicGroup = new THREE.Group();
  private readonly sharedOcta = new THREE.OctahedronGeometry(1, 0);
  private readonly sharedSphere = new THREE.SphereGeometry(1, 24, 18);

  private scaledItems: {
    mesh: THREE.Mesh;
    radiusPx: number;
    label?: CSS2DObject;
    labelOffsetPx: number;
    anchor: THREE.Vector3;
  }[] = [];

  private recommendedDistUnits = 24;

  constructor() {
    this.group.visible = false;
    this.group.add(this.dynamicGroup);
  }

  getRecommendedCameraDistance(): number {
    return this.recommendedDistUnits;
  }

  private clearDynamic(): void {
    this.scaledItems = [];
    while (this.dynamicGroup.children.length > 0) {
      const obj = this.dynamicGroup.children.pop()!;
      obj.traverse((child) => {
        if (child instanceof THREE.Mesh || child instanceof THREE.Line) {
          if (child.geometry !== this.sharedOcta && child.geometry !== this.sharedSphere) {
            child.geometry.dispose();
          }
          if (Array.isArray(child.material)) {
            child.material.forEach((m) => m.dispose());
          } else {
            child.material.dispose();
          }
        }
        if (child instanceof CSS2DObject && child.element.parentElement) {
          child.element.parentElement.removeChild(child.element);
        }
      });
    }
  }

  update(
    series: RelativeTrajectorySeries | null,
    theme: 'dark' | 'light',
    showLabels: boolean,
    camera: THREE.Camera,
    viewportHeightPx = 720
  ): void {
    this.clearDynamic();
    if (!series) {
      this.group.visible = false;
      return;
    }
    this.group.visible = true;

    const isDark = theme === 'dark';
    const labelBg = isDark ? 'rgba(7, 11, 20, 0.88)' : 'rgba(255, 255, 255, 0.94)';
    const labelBorder = isDark ? 'rgba(148, 163, 184, 0.45)' : 'rgba(100, 116, 139, 0.45)';

    // Convert meters -> km (1 scene unit = 1 km): X = V-Bar, Y = R-Bar, Z = C-Bar
    const toScene = (vM: number, rM: number, cM: number) =>
      new THREE.Vector3(vM / 1000, rM / 1000, cM / 1000);

    // Compute dynamic extent for LVLH grid & camera auto-framing
    let maxKm = Math.max(
      6,
      Math.hypot(
        series.current.vBarMeters / 1000,
        series.current.rBarMeters / 1000,
        series.current.cBarMeters / 1000
      )
    );
    for (const pt of series.futurePoints) {
      maxKm = Math.max(maxKm, Math.abs(pt.vBarMeters) / 1000, Math.abs(pt.rBarMeters) / 1000);
    }
    const gridSpan = Math.min(400, Math.max(12, Math.ceil(maxKm * 1.35)));
    this.recommendedDistUnits = Math.max(10, Math.min(320, maxKm * 2.2));

    // 1. Horizontal V-Bar x C-Bar Reference Grid (at R-Bar = 0)
    const grid = new THREE.GridHelper(
      gridSpan * 2,
      16,
      isDark ? 0x334155 : 0x94a3b8,
      isDark ? 0x1e293b : 0xcbd5e1
    );
    this.dynamicGroup.add(grid);

    // 2. Color-Coded 3D LVLH Axes: +V-Bar (Emerald), +R-Bar (Sky-Blue), +C-Bar (Magenta)
    const axisLen = gridSpan * 0.82;
    const addAxis = (dir: THREE.Vector3, colorHex: number, text: string, cssColor: string) => {
      const tip = dir.clone().multiplyScalar(axisLen);
      const line = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints([
          dir.clone().multiplyScalar(-axisLen * 0.45),
          tip,
        ]),
        new THREE.LineBasicMaterial({ color: colorHex, transparent: true, opacity: 0.72 })
      );
      this.dynamicGroup.add(line);
      if (showLabels) {
        const tag = makeProxTag(text, cssColor, labelBg, labelBorder);
        tag.position.copy(tip);
        this.dynamicGroup.add(tag);
      }
    };
    addAxis(new THREE.Vector3(1, 0, 0), 0x34d399, '+V-Bar (Ahead)', '#34d399');
    addAxis(new THREE.Vector3(0, 1, 0), 0x38bdf8, '+R-Bar (Above)', '#38bdf8');
    addAxis(new THREE.Vector3(0, 0, 1), 0xe879f9, '+C-Bar (Cross)', '#e879f9');

    // 3. 3D NASA Approach Ellipsoid (4 km V-Bar x 2 km R-Bar x 2 km C-Bar) & Keep-Out Sphere (200 m)
    const aeMesh = new THREE.Mesh(
      this.sharedSphere,
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: isDark ? 0.11 : 0.09,
        wireframe: false,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    aeMesh.scale.set(4, 2, 2);
    this.dynamicGroup.add(aeMesh);

    const aeRingPts: THREE.Vector3[] = [];
    for (let i = 0; i <= 64; i++) {
      const a = (i / 64) * Math.PI * 2;
      aeRingPts.push(new THREE.Vector3(Math.cos(a) * 4, Math.sin(a) * 2, 0));
    }
    this.dynamicGroup.add(
      new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(aeRingPts),
        new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.55 })
      )
    );

    const kosMesh = new THREE.Mesh(
      this.sharedSphere,
      new THREE.MeshBasicMaterial({
        color: 0xf43f5e,
        transparent: true,
        opacity: isDark ? 0.24 : 0.18,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    kosMesh.scale.setScalar(0.2); // 200 m radius
    this.dynamicGroup.add(kosMesh);

    // 4. Target Spacecraft fixed at Origin (0, 0, 0)
    const targetMesh = new THREE.Mesh(
      this.sharedOcta,
      new THREE.MeshBasicMaterial({ color: 0xc084fc })
    );
    this.dynamicGroup.add(targetMesh);
    let targetTag: CSS2DObject | undefined;
    if (showLabels) {
      targetTag = makeProxTag(`${series.targetLabel} (0,0,0)`, '#c084fc', labelBg, labelBorder);
      this.dynamicGroup.add(targetTag);
    }
    this.scaledItems.push({
      mesh: targetMesh,
      radiusPx: 9,
      label: targetTag,
      labelOffsetPx: 20,
      anchor: new THREE.Vector3(0, 0, 0),
    });

    // 5. Past & Future 3D Relative Trajectories
    if (series.pastPoints.length > 1) {
      const pts = series.pastPoints.map((p) => toScene(p.vBarMeters, p.rBarMeters, p.cBarMeters));
      const pastLine = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(pts),
        new THREE.LineDashedMaterial({
          color: 0x94a3b8,
          dashSize: Math.max(0.25, gridSpan * 0.02),
          gapSize: Math.max(0.18, gridSpan * 0.015),
          transparent: true,
          opacity: 0.55,
        })
      );
      pastLine.computeLineDistances();
      this.dynamicGroup.add(pastLine);
    }

    // Split future points cleanly into pre-burn (cyan solid) and post-burn (amber dashed)
    const prePts: THREE.Vector3[] = [];
    const postPts: THREE.Vector3[] = [];
    for (const p of series.futurePoints) {
      const v = toScene(p.vBarMeters, p.rBarMeters, p.cBarMeters);
      if (p.isPostBurn) {
        if (postPts.length === 0 && prePts.length > 0) postPts.push(prePts[prePts.length - 1]!);
        postPts.push(v);
      } else {
        prePts.push(v);
      }
    }
    if (prePts.length > 1) {
      this.dynamicGroup.add(
        new THREE.Line(
          new THREE.BufferGeometry().setFromPoints(prePts),
          new THREE.LineBasicMaterial({ color: isDark ? 0x38bdf8 : 0x0284c7 })
        )
      );
    }
    if (postPts.length > 1) {
      const postLine = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(postPts),
        new THREE.LineDashedMaterial({
          color: isDark ? 0xfbbf24 : 0xd97706,
          dashSize: Math.max(0.3, gridSpan * 0.025),
          gapSize: Math.max(0.2, gridSpan * 0.015),
        })
      );
      postLine.computeLineDistances();
      this.dynamicGroup.add(postLine);
    }

    // 6. Burn Node Markers & Closest Approach Marker
    for (const bm of series.burnMarkers) {
      const pos = toScene(bm.vBarMeters, bm.rBarMeters, 0);
      const bMesh = new THREE.Mesh(
        this.sharedOcta,
        new THREE.MeshBasicMaterial({ color: 0xfbbf24 })
      );
      bMesh.position.copy(pos);
      this.dynamicGroup.add(bMesh);
      let bTag: CSS2DObject | undefined;
      if (showLabels) {
        bTag = makeProxTag(bm.label, '#fbbf24', labelBg, labelBorder);
        this.dynamicGroup.add(bTag);
      }
      this.scaledItems.push({
        mesh: bMesh,
        radiusPx: 7.5,
        label: bTag,
        labelOffsetPx: 18,
        anchor: pos,
      });
    }

    if (series.closestApproachPoint) {
      const caPos = toScene(
        series.closestApproachPoint.vBarMeters,
        series.closestApproachPoint.rBarMeters,
        series.closestApproachPoint.cBarMeters
      );
      const caMesh = new THREE.Mesh(
        this.sharedOcta,
        new THREE.MeshBasicMaterial({ color: 0xf472b6 })
      );
      caMesh.position.copy(caPos);
      this.dynamicGroup.add(caMesh);

      let caTag: CSS2DObject | undefined;
      if (showLabels) {
        const d = series.closestApproachPoint.distanceMeters;
        const dStr = d < 1000 ? `${Math.round(d)} m` : `${(d / 1000).toFixed(2)} km`;
        caTag = makeProxTag(`CA ${dStr}`, '#f472b6', labelBg, labelBorder);
        this.dynamicGroup.add(caTag);
      }
      this.scaledItems.push({
        mesh: caMesh,
        radiusPx: 7.5,
        label: caTag,
        labelOffsetPx: 18,
        anchor: caPos,
      });
    }

    // 7. Active Chaser Marker at instantaneous LVLH position
    const chaserPos = toScene(
      series.current.vBarMeters,
      series.current.rBarMeters,
      series.current.cBarMeters
    );
    const chaserMesh = new THREE.Mesh(
      this.sharedOcta,
      new THREE.MeshBasicMaterial({ color: 0xfef08a })
    );
    chaserMesh.position.copy(chaserPos);
    this.dynamicGroup.add(chaserMesh);
    let chaserTag: CSS2DObject | undefined;
    if (showLabels) {
      chaserTag = makeProxTag('Chaser', '#fef08a', labelBg, labelBorder);
      this.dynamicGroup.add(chaserTag);
    }
    this.scaledItems.push({
      mesh: chaserMesh,
      radiusPx: 9,
      label: chaserTag,
      labelOffsetPx: 20,
      anchor: chaserPos,
    });

    this.updateCameraScale(camera, viewportHeightPx);
  }

  updateCameraScale(camera: THREE.Camera, viewportHeightPx = 720): void {
    if (!this.group.visible) return;
    for (const item of this.scaledItems) {
      item.mesh.scale.setScalar(
        screenConstantScale(item.anchor, camera, viewportHeightPx, item.radiusPx, 1)
      );
      if (item.label) {
        const upPx = worldUnitsPerPixel(item.anchor, camera, viewportHeightPx) * item.labelOffsetPx;
        item.label.position.set(item.anchor.x, item.anchor.y + upPx, item.anchor.z);
      }
    }
  }

  dispose(): void {
    this.clearDynamic();
    this.sharedOcta.dispose();
    this.sharedSphere.dispose();
  }
}
