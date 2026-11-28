import * as THREE from 'three';
import { CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import type { DerivedSimulationView } from '../../state/types';
import type { SceneScaleContext } from '../scale';
import { localBodyPosToScene } from '../scale';
import { screenConstantScale, worldUnitsPerPixel } from '../screenScale';
import type { SceneThemePalette } from '../themePalette';
import type { TrajectorySegment } from '../../physics/types';
import { getSystemRootBody } from '../../physics/ephemeris/analytical';

function makeBadge(text: string, colorHex: string, borderHex?: string): CSS2DObject {
  const div = document.createElement('div');
  div.textContent = text;
  div.style.fontFamily = 'ui-monospace, SFMono-Regular, Menlo, monospace';
  div.style.fontSize = '10px';
  div.style.fontWeight = '700';
  div.style.padding = '1px 5px';
  div.style.borderRadius = '4px';
  div.style.background = 'rgba(7, 11, 20, 0.84)';
  div.style.border = `1px solid ${borderHex ?? colorHex}`;
  div.style.color = colorHex;
  div.style.whiteSpace = 'nowrap';
  div.style.pointerEvents = 'none';
  return new CSS2DObject(div);
}

function segmentToPositions(segment: TrajectorySegment, ctx: SceneScaleContext): Float32Array {
  const count = segment.samples.length / 7;
  const arr = new Float32Array(count * 3);
  const tmp = new THREE.Vector3();
  for (let i = 0; i < count; i++) {
    const off = i * 7;
    const t = segment.samples[off]!;
    localBodyPosToScene(
      [segment.samples[off + 1]!, segment.samples[off + 2]!, segment.samples[off + 3]!],
      segment.bodyId,
      t,
      ctx,
      tmp
    );
    arr[i * 3] = tmp.x;
    arr[i * 3 + 1] = tmp.y;
    arr[i * 3 + 2] = tmp.z;
  }
  return arr;
}

export class OrbitLines {
  readonly group = new THREE.Group();

  private readonly segmentGroup = new THREE.Group();
  private readonly escapeArrowStart: THREE.Mesh;
  private readonly escapeArrowEnd: THREE.Mesh;
  private readonly escapeArrowMat: THREE.MeshBasicMaterial;

  private readonly baselineGhostLine: THREE.Line;
  private readonly baselineGhostMat: THREE.LineDashedMaterial;

  private readonly pinnedGroup = new THREE.Group();

  private readonly targetGhostLine: THREE.Line;
  private readonly targetGhostMat: THREE.LineDashedMaterial;
  private readonly multiTargetsGroup = new THREE.Group();
  private targetMarkers: { mesh: THREE.Mesh; radiusPx: number }[] = [];
  private readonly closestApproachLine: THREE.Line;
  private readonly caChaserMarker: THREE.Mesh;
  private readonly caTargetMarker: THREE.Mesh;
  private readonly caBadge: CSS2DObject;
  private readonly caMidpoint = new THREE.Vector3();

  private readonly spacecraftGroup = new THREE.Group();
  private readonly spacecraftCore: THREE.Mesh;
  private readonly spacecraftHalo: THREE.Mesh;
  private readonly spacecraftMat: THREE.MeshBasicMaterial;

  private pickableSegmentLines: THREE.Line[] = [];

  constructor() {
    this.group.add(this.segmentGroup);

    // Directional escape arrowheads for open (parabolic/hyperbolic) trajectories
    const coneGeom = new THREE.ConeGeometry(0.09, 0.24, 12);
    this.escapeArrowMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
    this.escapeArrowStart = new THREE.Mesh(coneGeom, this.escapeArrowMat);
    this.escapeArrowEnd = new THREE.Mesh(coneGeom, this.escapeArrowMat);
    this.escapeArrowStart.visible = false;
    this.escapeArrowEnd.visible = false;
    this.group.add(this.escapeArrowStart, this.escapeArrowEnd);

    // Editing baseline ghost orbit (dashed)
    this.baselineGhostMat = new THREE.LineDashedMaterial({
      color: 0x94a3b8,
      dashSize: 0.18,
      gapSize: 0.12,
      transparent: true,
      opacity: 0.55,
    });
    this.baselineGhostLine = new THREE.Line(new THREE.BufferGeometry(), this.baselineGhostMat);
    this.baselineGhostLine.visible = false;
    this.baselineGhostLine.frustumCulled = false;
    this.group.add(this.baselineGhostLine);

    this.group.add(this.pinnedGroup);

    // Lesson / Rendezvous Target Ghost + Multi-Target Group + KSP-Style Closest Approach Chevrons
    this.targetGhostMat = new THREE.LineDashedMaterial({
      color: 0xa78bfa,
      dashSize: 0.2,
      gapSize: 0.1,
      transparent: true,
      opacity: 0.8,
    });
    this.targetGhostLine = new THREE.Line(new THREE.BufferGeometry(), this.targetGhostMat);
    this.targetGhostLine.visible = false;
    this.targetGhostLine.frustumCulled = false;

    this.closestApproachLine = new THREE.Line(
      new THREE.BufferGeometry(),
      new THREE.LineDashedMaterial({
        color: 0xf472b6,
        dashSize: 0.08,
        gapSize: 0.06,
      })
    );
    this.closestApproachLine.visible = false;

    this.caChaserMarker = new THREE.Mesh(
      new THREE.ConeGeometry(0.065, 0.14, 4),
      new THREE.MeshBasicMaterial({ color: 0xfbbf24 })
    );
    this.caChaserMarker.visible = false;

    this.caTargetMarker = new THREE.Mesh(
      new THREE.ConeGeometry(0.065, 0.14, 4),
      new THREE.MeshBasicMaterial({ color: 0xf472b6 })
    );
    this.caTargetMarker.rotation.x = Math.PI;
    this.caTargetMarker.visible = false;

    this.caBadge = makeBadge('CA', '#f472b6');
    this.caBadge.visible = false;

    this.group.add(
      this.targetGhostLine,
      this.multiTargetsGroup,
      this.closestApproachLine,
      this.caChaserMarker,
      this.caTargetMarker,
      this.caBadge
    );

    // Spacecraft beacon marker (octahedron core + ring halo)
    this.spacecraftMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
    this.spacecraftCore = new THREE.Mesh(new THREE.OctahedronGeometry(0.085, 0), this.spacecraftMat);
    this.spacecraftHalo = new THREE.Mesh(
      new THREE.RingGeometry(0.11, 0.145, 24),
      new THREE.MeshBasicMaterial({
        color: 0xfef08a,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.75,
      })
    );
    this.spacecraftGroup.add(this.spacecraftCore, this.spacecraftHalo);
    this.group.add(this.spacecraftGroup);
  }

  /**
   * Returns orbit segment lines ordered latest-segment-first so raycasting prioritizes
   * predicted post-burn curves when chaining sequential maneuver nodes (Phase 1.5 §4.1).
   */
  getPickableSegmentLines(): THREE.Line[] {
    return this.pickableSegmentLines;
  }

  update(
    view: DerivedSimulationView,
    ctx: SceneScaleContext,
    palette: SceneThemePalette,
    camera: THREE.Camera,
    showLabels = true,
    viewportHeightPx = 720
  ): void {
    // Clear previous segment lines
    while (this.segmentGroup.children.length > 0) {
      const child = this.segmentGroup.children.pop() as THREE.Line;
      child.geometry.dispose();
      (child.material as THREE.Material).dispose();
    }
    this.pickableSegmentLines = [];

    let lastPositions: Float32Array | null = null;
    const lastSeg = view.segments[view.segments.length - 1] ?? view.activeSegment;

    const rootBodyId = getSystemRootBody(ctx.systemId);
    for (const seg of view.segments) {
      const positions = segmentToPositions(seg, ctx);
      if (seg === lastSeg) lastPositions = positions;

      const isPredictedFuture = seg.segmentIndex > view.activeSegmentIndex;
      const isPastSegment = seg.segmentIndex < view.activeSegmentIndex;
      const segImpacts = seg.truncatedReason === 'impact';
      const isChildSoiPatch = ctx.systemId !== 'earth_only' && seg.bodyId !== rootBodyId;

      let color = palette.activeOrbit;
      if (segImpacts) {
        color = palette.impactColor;
      } else if (isChildSoiPatch) {
        color = 0x10b981; // Emerald highlight for child-body SOI encounter/flyby leg
      } else if (isPredictedFuture) {
        color = palette.predictedOrbit;
      } else if (isPastSegment) {
        color = palette.ghostOrbit;
      }

      const geom = new THREE.BufferGeometry();
      geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));

      let line: THREE.Line;
      if (isPredictedFuture && !isChildSoiPatch) {
        const dashScale = Math.max(0.24, ctx.systemId === 'solar_system' ? 2.2 : ctx.systemId === 'earth_moon' ? 0.9 : 0.24);
        const mat = new THREE.LineDashedMaterial({
          color,
          dashSize: dashScale,
          gapSize: dashScale * 0.45,
          transparent: true,
          opacity: 0.95,
        });
        line = new THREE.Line(geom, mat);
        line.computeLineDistances();
      } else {
        const mat = new THREE.LineBasicMaterial({
          color,
          transparent: isPastSegment,
          opacity: isPastSegment ? 0.38 : 1.0,
        });
        line = new THREE.Line(geom, mat);
      }

      line.frustumCulled = false;
      line.userData = { segmentIndex: seg.segmentIndex };
      this.segmentGroup.add(line);
      this.pickableSegmentLines.push(line);
    }

    // Reverse order so raycasting prioritizes latest predicted segment first
    this.pickableSegmentLines.reverse();

    // Escape directional cones on latest segment if open (in single-body hyperbolic views)
    const isOpen = !lastSeg.isClosed && ctx.systemId === 'earth_only';
    const escapeColor =
      lastSeg.truncatedReason === 'impact'
        ? palette.impactColor
        : lastSeg.segmentIndex > view.activeSegmentIndex
          ? palette.predictedOrbit
          : palette.activeOrbit;
    this.escapeArrowMat.color.setHex(escapeColor);
    this.escapeArrowStart.visible = isOpen;
    this.escapeArrowEnd.visible = isOpen;
    if (isOpen && lastPositions && lastPositions.length >= 6) {
      const n = lastPositions.length / 3;
      const pEnd = new THREE.Vector3(
        lastPositions[(n - 1) * 3]!,
        lastPositions[(n - 1) * 3 + 1]!,
        lastPositions[(n - 1) * 3 + 2]!
      );
      const pPrev = new THREE.Vector3(
        lastPositions[(n - 2) * 3]!,
        lastPositions[(n - 2) * 3 + 1]!,
        lastPositions[(n - 2) * 3 + 2]!
      );
      const dirEnd = pEnd.clone().sub(pPrev).normalize();
      this.escapeArrowEnd.position.copy(pEnd);
      this.escapeArrowEnd.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dirEnd);

      const pStart = new THREE.Vector3(lastPositions[0]!, lastPositions[1]!, lastPositions[2]!);
      const pNext = new THREE.Vector3(lastPositions[3]!, lastPositions[4]!, lastPositions[5]!);
      const dirStart = pNext.clone().sub(pStart).normalize();
      this.escapeArrowStart.position.copy(pStart);
      this.escapeArrowStart.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dirStart);
    }

    // Editing baseline ghost orbit
    if (view.baselineGhostSegment) {
      this.baselineGhostLine.visible = true;
      this.baselineGhostMat.color.setHex(palette.ghostOrbit);
      this.baselineGhostMat.opacity = palette.ghostOpacity;
      this.baselineGhostLine.geometry.dispose();
      const gGeom = new THREE.BufferGeometry();
      gGeom.setAttribute(
        'position',
        new THREE.BufferAttribute(segmentToPositions(view.baselineGhostSegment, ctx), 3)
      );
      this.baselineGhostLine.geometry = gGeom;
      this.baselineGhostLine.computeLineDistances();
    } else {
      this.baselineGhostLine.visible = false;
    }

    // Pinned comparison ghosts
    while (this.pinnedGroup.children.length > 0) {
      const child = this.pinnedGroup.children.pop() as THREE.Line;
      child.geometry.dispose();
      (child.material as THREE.Material).dispose();
    }
    for (const pinned of view.pinnedGhostSegments) {
      const gGeom = new THREE.BufferGeometry();
      gGeom.setAttribute('position', new THREE.BufferAttribute(segmentToPositions(pinned.segment, ctx), 3));
      const mat = new THREE.LineDashedMaterial({
        color: palette.ghostOrbit,
        dashSize: 0.16,
        gapSize: 0.1,
        transparent: true,
        opacity: palette.ghostOpacity,
      });
      const line = new THREE.Line(gGeom, mat);
      line.computeLineDistances();
      line.frustumCulled = false;
      this.pinnedGroup.add(line);
    }

    // Static Target Ghost (for non-moving lesson target orbits)
    const hasMovingTargets = view.rendezvousTargetsView.length > 0;
    if (view.targetGhostSegment && !hasMovingTargets) {
      this.targetGhostLine.visible = true;
      this.targetGhostMat.color.setHex(palette.targetOrbit);
      this.targetGhostLine.geometry.dispose();
      const tGeom = new THREE.BufferGeometry();
      tGeom.setAttribute(
        'position',
        new THREE.BufferAttribute(segmentToPositions(view.targetGhostSegment, ctx), 3)
      );
      this.targetGhostLine.geometry = tGeom;
      this.targetGhostLine.computeLineDistances();
    } else {
      this.targetGhostLine.visible = false;
    }

    // Multi-Target Rendezvous Orbits, Live Moving Markers & CSS2D Labels
    while (this.multiTargetsGroup.children.length > 0) {
      const child = this.multiTargetsGroup.children.pop()!;
      child.traverse((obj) => {
        if (obj instanceof THREE.Line || obj instanceof THREE.Mesh) {
          obj.geometry.dispose();
          (obj.material as THREE.Material).dispose();
        } else if (obj instanceof CSS2DObject) {
          obj.element.remove();
        }
      });
    }
    this.targetMarkers = [];

    for (const entry of view.rendezvousTargetsView) {
      const colorCss = entry.snapshot.color ?? '#a78bfa';
      const colorHex = new THREE.Color(colorCss).getHex();

      const tGeom = new THREE.BufferGeometry();
      tGeom.setAttribute(
        'position',
        new THREE.BufferAttribute(segmentToPositions(entry.segment, ctx), 3)
      );
      const tMat = new THREE.LineDashedMaterial({
        color: colorHex,
        dashSize: entry.isActive ? 0.22 : 0.14,
        gapSize: entry.isActive ? 0.08 : 0.12,
        transparent: true,
        opacity: entry.isActive ? 0.92 : 0.55,
      });
      const tLine = new THREE.Line(tGeom, tMat);
      tLine.computeLineDistances();
      tLine.frustumCulled = false;
      this.multiTargetsGroup.add(tLine);

      const marker = new THREE.Mesh(
        new THREE.OctahedronGeometry(1, 0),
        new THREE.MeshBasicMaterial({ color: colorHex })
      );
      const mPos = localBodyPosToScene(
        entry.currentState.r,
        entry.currentState.bodyId,
        entry.currentState.epochSec,
        ctx
      );
      marker.position.copy(mPos);
      if (showLabels) {
        const badge = makeBadge(entry.snapshot.label, colorCss);
        badge.position.set(0, 2.3, 0);
        marker.add(badge);
      }
      this.multiTargetsGroup.add(marker);
      this.targetMarkers.push({ mesh: marker, radiusPx: entry.isActive ? 6.5 : 5.5 });
    }

    // KSP-Style Closest Approach Intercept Markers (Chaser @ CA + Target @ CA + Bridge Line)
    const ca = view.rendezvous?.closestApproach ?? view.closestApproach;
    const caBodyId = view.rendezvous?.bodyId ?? view.activeBodyId;
    if (ca) {
      const p1 = localBodyPosToScene(ca.chaserPos, caBodyId, ca.epochSec, ctx);
      const p2 = localBodyPosToScene(ca.targetPos, caBodyId, ca.epochSec, ctx);

      this.closestApproachLine.visible = true;
      this.closestApproachLine.geometry.dispose();
      this.closestApproachLine.geometry = new THREE.BufferGeometry().setFromPoints([p1, p2]);
      this.closestApproachLine.computeLineDistances();

      this.caChaserMarker.visible = true;
      this.caChaserMarker.position.copy(p1);
      this.caTargetMarker.visible = true;
      this.caTargetMarker.position.copy(p2);

      this.caMidpoint.copy(p1).lerp(p2, 0.5);
      this.caBadge.visible = showLabels;
      if (showLabels) {
        const distKm = ca.distanceMeters / 1000;
        const distStr =
          distKm < 1 ? `${Math.round(ca.distanceMeters)} m` : `${distKm.toFixed(1)} km`;
        this.caBadge.element.textContent = `CA ${distStr}`;
        this.caBadge.position.copy(this.caMidpoint);
      }
    } else {
      this.closestApproachLine.visible = false;
      this.caChaserMarker.visible = false;
      this.caTargetMarker.visible = false;
      this.caBadge.visible = false;
    }

    // Spacecraft marker position + screen-constant sizing
    const scPos = localBodyPosToScene(
      view.currentState.r,
      view.currentState.bodyId,
      view.currentState.epochSec,
      ctx
    );
    this.spacecraftGroup.position.copy(scPos);
    this.updateCameraScale(camera, viewportHeightPx);
    this.spacecraftMat.color.setHex(
      view.isImpactedNow ? palette.impactColor : palette.spacecraftColor
    );
    (this.spacecraftHalo.material as THREE.MeshBasicMaterial).color.setHex(
      view.isImpactedNow ? palette.impactColor : palette.spacecraftColor
    );
  }

  updateCameraScale(camera: THREE.Camera, viewportHeightPx = 720): void {
    // Active spacecraft core (base radius 0.085) -> crisp 7 px radius on screen at every zoom!
    const scScale = screenConstantScale(
      this.spacecraftGroup.position,
      camera,
      viewportHeightPx,
      7,
      0.085
    );
    this.spacecraftGroup.scale.setScalar(scScale);
    this.spacecraftHalo.lookAt(camera.position);

    // Escape arrowheads (base radius 0.09) -> crisp 6.5 px on screen
    if (this.escapeArrowStart.visible) {
      this.escapeArrowStart.scale.setScalar(
        screenConstantScale(this.escapeArrowStart.position, camera, viewportHeightPx, 6.5, 0.09)
      );
    }
    if (this.escapeArrowEnd.visible) {
      this.escapeArrowEnd.scale.setScalar(
        screenConstantScale(this.escapeArrowEnd.position, camera, viewportHeightPx, 6.5, 0.09)
      );
    }

    // Moving rendezvous target markers (unit octahedron radius 1.0)
    for (const entry of this.targetMarkers) {
      entry.mesh.scale.setScalar(
        screenConstantScale(entry.mesh.position, camera, viewportHeightPx, entry.radiusPx, 1)
      );
    }

    // KSP Closest-Approach chevrons (base radius 0.065) -> crisp 5.5 px on screen
    if (this.caChaserMarker.visible) {
      this.caChaserMarker.scale.setScalar(
        screenConstantScale(this.caChaserMarker.position, camera, viewportHeightPx, 5.5, 0.065)
      );
    }
    if (this.caTargetMarker.visible) {
      this.caTargetMarker.scale.setScalar(
        screenConstantScale(this.caTargetMarker.position, camera, viewportHeightPx, 5.5, 0.065)
      );
    }
    if (this.caBadge.visible) {
      const upPx = worldUnitsPerPixel(this.caMidpoint, camera, viewportHeightPx) * 15;
      this.caBadge.position.set(this.caMidpoint.x, this.caMidpoint.y + upPx, this.caMidpoint.z);
    }
  }

  dispose(): void {
    while (this.segmentGroup.children.length > 0) {
      const child = this.segmentGroup.children.pop() as THREE.Line;
      child.geometry.dispose();
      (child.material as THREE.Material).dispose();
    }
    this.escapeArrowStart.geometry.dispose();
    this.escapeArrowMat.dispose();
    this.baselineGhostLine.geometry.dispose();
    this.baselineGhostMat.dispose();
    this.targetGhostLine.geometry.dispose();
    this.targetGhostMat.dispose();
    while (this.multiTargetsGroup.children.length > 0) {
      const child = this.multiTargetsGroup.children.pop()!;
      child.traverse((obj) => {
        if (obj instanceof THREE.Line || obj instanceof THREE.Mesh) {
          obj.geometry.dispose();
          (obj.material as THREE.Material).dispose();
        } else if (obj instanceof CSS2DObject) {
          obj.element.remove();
        }
      });
    }
    this.closestApproachLine.geometry.dispose();
    (this.closestApproachLine.material as THREE.Material).dispose();
    this.caChaserMarker.geometry.dispose();
    (this.caChaserMarker.material as THREE.Material).dispose();
    this.caTargetMarker.geometry.dispose();
    (this.caTargetMarker.material as THREE.Material).dispose();
    this.caBadge.element.remove();
    while (this.pinnedGroup.children.length > 0) {
      const child = this.pinnedGroup.children.pop() as THREE.Line;
      child.geometry.dispose();
      (child.material as THREE.Material).dispose();
    }
    this.spacecraftCore.geometry.dispose();
    this.spacecraftHalo.geometry.dispose();
    this.spacecraftMat.dispose();
    (this.spacecraftHalo.material as THREE.Material).dispose();
  }
}
