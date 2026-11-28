import * as THREE from 'three';
import { CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import type { BurnAxisKey, DerivedSimulationView } from '../../state/types';
import type { SceneScaleContext } from '../scale';
import { localBodyDirToScene, localBodyPosToScene } from '../scale';
import { screenConstantScale, worldUnitsPerPixel } from '../screenScale';
import type { SceneThemePalette } from '../themePalette';
import type { EvaluatedManeuverNode } from '../../physics/maneuvers/ledger';

export interface GizmoHandleInfo {
  readonly nodeId: string;
  readonly axis: BurnAxisKey;
  readonly vnbIndex: 0 | 1 | 2; // 0=prograde, 1=normal, 2=radialOut
  readonly sign: 1 | -1;
  readonly worldDir: THREE.Vector3;
}

const AXIS_SPECS: readonly {
  axis: BurnAxisKey;
  vnbIndex: 0 | 1 | 2;
  sign: 1 | -1;
  shape: 'cone' | 'pyramid' | 'cylinder';
  colorKey: 'vnbPrograde' | 'vnbNormal' | 'vnbRadial';
}[] = [
  { axis: 'prograde', vnbIndex: 0, sign: 1, shape: 'cone', colorKey: 'vnbPrograde' },
  { axis: 'retrograde', vnbIndex: 0, sign: -1, shape: 'cone', colorKey: 'vnbPrograde' },
  { axis: 'normal', vnbIndex: 1, sign: 1, shape: 'pyramid', colorKey: 'vnbNormal' },
  { axis: 'antinormal', vnbIndex: 1, sign: -1, shape: 'pyramid', colorKey: 'vnbNormal' },
  { axis: 'radial_out', vnbIndex: 2, sign: 1, shape: 'cylinder', colorKey: 'vnbRadial' },
  { axis: 'radial_in', vnbIndex: 2, sign: -1, shape: 'cylinder', colorKey: 'vnbRadial' },
];

/**
 * KSP-Style 3D VNB Maneuver Node & 6-Axis Burn Gizmo.
 * - Renders clickable node markers + CSS2D Δv badges for all nodes in the maneuver ledger.
 * - For the selected active node, renders 6 orthogonal VNB handles with distinct 3D shapes
 *   (cones, pyramids, cylinders) + enlarged invisible raycast hit-spheres + screen-constant sizing.
 */
export class ManeuverGizmo {
  readonly group = new THREE.Group();

  private readonly nodeMarkersGroup = new THREE.Group();
  private readonly gizmoGroup = new THREE.Group();
  private readonly hitMeshes: THREE.Mesh[] = [];
  private readonly nodeHitMeshes: THREE.Mesh[] = [];
  private readonly labels: { obj: CSS2DObject; anchor: THREE.Vector3 }[] = [];

  private activeNodeOrigin = new THREE.Vector3();
  private hasActiveGizmo = false;
  private handleLookup = new Map<THREE.Object3D, GizmoHandleInfo>();

  constructor() {
    this.group.add(this.nodeMarkersGroup, this.gizmoGroup);
  }

  getHandleHitMeshes(): THREE.Object3D[] {
    return this.hitMeshes;
  }

  getNodeHitMeshes(): THREE.Object3D[] {
    return this.nodeHitMeshes;
  }

  getHandleInfo(obj: THREE.Object3D): GizmoHandleInfo | undefined {
    return this.handleLookup.get(obj);
  }

  getActiveGizmoOrigin(): THREE.Vector3 {
    return this.activeNodeOrigin.clone();
  }

  private clearGroup(grp: THREE.Group): void {
    while (grp.children.length > 0) {
      const child = grp.children.pop()!;
      child.traverse((o) => {
        if ((o as THREE.Mesh).geometry) (o as THREE.Mesh).geometry.dispose();
        const mat = (o as THREE.Mesh).material;
        if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
        else if (mat) mat.dispose();
      });
    }
  }

  update(
    view: DerivedSimulationView,
    selectedNodeId: string | null,
    activeBurnAxis: BurnAxisKey | null,
    showLabels: boolean,
    presentationMode: boolean,
    ctx: SceneScaleContext,
    palette: SceneThemePalette,
    camera: THREE.Camera,
    viewportHeightPx = 720
  ): void {
    // Clean up previous meshes & CSS2D labels
    for (const lbl of this.labels) {
      lbl.obj.removeFromParent();
      lbl.obj.element.remove();
    }
    this.labels.length = 0;
    this.clearGroup(this.nodeMarkersGroup);
    this.clearGroup(this.gizmoGroup);
    this.hitMeshes.length = 0;
    this.nodeHitMeshes.length = 0;
    this.handleLookup.clear();
    this.hasActiveGizmo = false;

    let selectedEval: EvaluatedManeuverNode | null = null;

    for (const evNode of view.evaluatedNodes) {
      if (!evNode.preBurnState) continue;
      const pos = localBodyPosToScene(
        evNode.preBurnState.r,
        evNode.preBurnState.bodyId,
        evNode.preBurnState.epochSec,
        ctx
      );
      const isSelected = evNode.node.id === selectedNodeId;
      if (isSelected && evNode.status === 'active') {
        selectedEval = evNode;
      }

      const color =
        evNode.status === 'unreachable_after_impact'
          ? palette.impactColor
          : isSelected
            ? palette.predictedOrbit
            : palette.activeOrbit;

      // Node core ring + sphere
      const markerGroup = new THREE.Group();
      markerGroup.position.copy(pos);

      const core = new THREE.Mesh(
        new THREE.SphereGeometry(0.075, 16, 12),
        new THREE.MeshBasicMaterial({ color })
      );
      const hitSphere = new THREE.Mesh(
        new THREE.SphereGeometry(0.22, 12, 10),
        new THREE.MeshBasicMaterial({ visible: false })
      );
      hitSphere.userData = { nodeId: evNode.node.id };
      this.nodeHitMeshes.push(hitSphere);

      markerGroup.add(core, hitSphere);
      this.nodeMarkersGroup.add(markerGroup);

      if (showLabels) {
        const div = document.createElement('div');
        div.className = 'scene-label label-apside';
        const dvText =
          evNode.dvMagnitude >= 1000
            ? `${(evNode.dvMagnitude / 1000).toFixed(2)} km/s`
            : `${evNode.dvMagnitude.toFixed(0)} m/s`;
        div.textContent = `${evNode.node.label ?? 'Burn'} · ${dvText}`;
        const cssLabel = new CSS2DObject(div);
        cssLabel.position.copy(pos);
        this.group.add(cssLabel);
        this.labels.push({ obj: cssLabel, anchor: pos.clone() });
      }
    }

    // Render 6-axis VNB drag gizmo for selected active node (hidden in Presentation Mode)
    if (selectedEval && selectedEval.preBurnState && selectedEval.vnbBasis && !presentationMode) {
      this.hasActiveGizmo = true;
      const origin = localBodyPosToScene(
        selectedEval.preBurnState.r,
        selectedEval.preBurnState.bodyId,
        selectedEval.preBurnState.epochSec,
        ctx
      );
      this.activeNodeOrigin.copy(origin);
      this.gizmoGroup.position.copy(origin);

      // Center translucent ring
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.26, 0.018, 12, 32),
        new THREE.MeshBasicMaterial({ color: palette.predictedOrbit, transparent: true, opacity: 0.85 })
      );
      this.gizmoGroup.add(ring);

      const bId = selectedEval.preBurnState.bodyId;
      const basisDirs = [
        localBodyDirToScene(selectedEval.vnbBasis.prograde, bId, ctx).normalize(),
        localBodyDirToScene(selectedEval.vnbBasis.normal, bId, ctx).normalize(),
        localBodyDirToScene(selectedEval.vnbBasis.radialOut, bId, ctx).normalize(),
      ];

      const armLen = 0.88;
      const up = new THREE.Vector3(0, 1, 0);

      for (const spec of AXIS_SPECS) {
        const dir = basisDirs[spec.vnbIndex]!.clone().multiplyScalar(spec.sign);
        const color = palette[spec.colorKey];
        const isDraggingThis = activeBurnAxis === spec.axis;

        // Stem line
        const tipPos = dir.clone().multiplyScalar(armLen);
        const stemGeom = new THREE.BufferGeometry().setFromPoints([
          dir.clone().multiplyScalar(0.22),
          tipPos,
        ]);
        const stem = new THREE.Line(
          stemGeom,
          new THREE.LineBasicMaterial({
            color,
            transparent: true,
            opacity: isDraggingThis ? 1 : 0.88,
          })
        );
        this.gizmoGroup.add(stem);

        // Distinct colorblind-safe handle tip geometry
        let tipGeom: THREE.BufferGeometry;
        if (spec.shape === 'cone') {
          tipGeom = new THREE.ConeGeometry(0.11, 0.24, 14);
        } else if (spec.shape === 'pyramid') {
          tipGeom = new THREE.ConeGeometry(0.12, 0.24, 3); // Triangular Normal silhouette
        } else {
          tipGeom = new THREE.CylinderGeometry(0.095, 0.095, 0.16, 16); // Radial disc/cylinder
        }
        const tipMesh = new THREE.Mesh(
          tipGeom,
          new THREE.MeshBasicMaterial({
            color: isDraggingThis ? 0xffffff : color,
          })
        );
        tipMesh.position.copy(tipPos);
        tipMesh.quaternion.setFromUnitVectors(up, dir);
        if (isDraggingThis) tipMesh.scale.setScalar(1.22);
        this.gizmoGroup.add(tipMesh);

        // Enlarged invisible raycast hit-sphere for easy clicking/dragging
        const hit = new THREE.Mesh(
          new THREE.SphereGeometry(0.24, 12, 10),
          new THREE.MeshBasicMaterial({ visible: false })
        );
        hit.position.copy(tipPos);
        this.gizmoGroup.add(hit);
        this.hitMeshes.push(hit);

        this.handleLookup.set(hit, {
          nodeId: selectedEval.node.id,
          axis: spec.axis,
          vnbIndex: spec.vnbIndex,
          sign: spec.sign,
          worldDir: dir.clone(),
        });
      }
    }

    this.updateCameraScale(camera, viewportHeightPx);
  }

  updateCameraScale(camera: THREE.Camera, viewportHeightPx = 720): void {
    if (this.hasActiveGizmo) {
      // Arm length 0.88 -> crisp 68 px screen arm radius (~136 px gizmo span) at every zoom!
      const s = screenConstantScale(this.activeNodeOrigin, camera, viewportHeightPx, 68, 0.88);
      this.gizmoGroup.scale.setScalar(s);
    }
    for (const child of this.nodeMarkersGroup.children) {
      // Core sphere radius 0.075 -> crisp 7.8 px radius (~23 px hit sphere) at every zoom!
      const s = screenConstantScale(child.position, camera, viewportHeightPx, 7.8, 0.075);
      child.scale.setScalar(s);
    }
    for (const lbl of this.labels) {
      const upPx = worldUnitsPerPixel(lbl.anchor, camera, viewportHeightPx) * 22;
      lbl.obj.position.set(lbl.anchor.x, lbl.anchor.y + upPx, lbl.anchor.z);
    }
  }

  dispose(): void {
    for (const lbl of this.labels) {
      lbl.obj.removeFromParent();
      lbl.obj.element.remove();
    }
    this.labels.length = 0;
    this.clearGroup(this.nodeMarkersGroup);
    this.clearGroup(this.gizmoGroup);
    this.hitMeshes.length = 0;
    this.nodeHitMeshes.length = 0;
    this.handleLookup.clear();
  }
}
