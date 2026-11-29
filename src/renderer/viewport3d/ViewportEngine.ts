import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { CSS2DRenderer } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import type { StoreApi } from 'zustand';
import type { TrajectoryStoreState } from '../../state/store';
import { computeDerivedView, getMemoizedPatchedConicsChain } from '../../state/selectors';
import { getBody } from '../../physics/constants/bodies';
import { findNextPassageEpochOnSegment } from '../../physics/maneuvers/ledger';
import { sampleRelativeTrajectory } from '../../physics/rendezvous/lvlh';
import {
  createSystemScaleContext,
  localBodyDirToScene,
  localBodyPosToScene,
  physicsDirToScene,
  sceneToPhysics,
} from '../scale';
import { getScenePalette } from '../themePalette';
import { BodyMesh } from './BodyMesh';
import { MultiBodySystemLayer } from './MultiBodySystemLayer';
import { OpsOverlayLayer } from './OpsOverlayLayer';
import { OrbitLines } from './OrbitLines';
import { GeometricOverlays } from './GeometricOverlays';
import { ManeuverGizmo, type GizmoHandleInfo } from './ManeuverGizmo';
import { ProximityLvlhLayer } from './ProximityLvlhLayer';
import {
  computeIdealChaseLocalOffset,
  computeOrbitalChaseBasis,
  localChaseOffsetToWorld,
  resolvePlanetOcclusion,
  worldCamToLocalChaseOffset,
  type ChaseOccluder,
  type OrbitalChaseBasis,
} from '../chaseCamera';
import { getOrbitalFrameBasis } from '../../physics/kepler/coe';
import { getSystemRootBody, isEclipticSystem } from '../../physics/ephemeris/analytical';
import type { CameraPresetId, DerivedSimulationView } from '../../state/types';
import type { Vec3 } from '../../physics/types';
import { measurePerf, recordPerfFrame, recordPerfSample } from '../../diagnostics/perfLogger';

function createStarfield(): THREE.Points {
  const count = 1400;
  const positions = new Float32Array(count * 3);
  let seed = 1337;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0xffffffff;
  };
  for (let i = 0; i < count; i++) {
    const u = rand() * 2 - 1;
    const phi = rand() * Math.PI * 2;
    const r = 180 + rand() * 140;
    const s = Math.sqrt(1 - u * u);
    positions[i * 3] = r * s * Math.cos(phi);
    positions[i * 3 + 1] = r * u;
    positions[i * 3 + 2] = r * s * Math.sin(phi);
  }
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const mat = new THREE.PointsMaterial({
    color: 0xe2e8f0,
    size: 0.45,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0.65,
    depthWrite: false,
  });
  return new THREE.Points(geom, mat);
}

interface ActiveGizmoDrag {
  readonly handle: GizmoHandleInfo;
  readonly startPointerX: number;
  readonly startPointerY: number;
  readonly screenAxisX: number;
  readonly screenAxisY: number;
  readonly initialDvVnb: Vec3;
  readonly movedPastThreshold: boolean;
}

/**
 * Self-contained Imperative Three.js Viewport Engine.
 * Runs outside React's reconciler, subscribing directly to the canonical Zustand store
 * for 60 FPS playback, zero-GC orbiting, click-to-place maneuver nodes, and 6-axis VNB drag gizmos.
 */
export class ViewportEngine {
  private readonly container: HTMLElement;
  private readonly store: StoreApi<TrajectoryStoreState>;
  private readonly scene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly labelRenderer: CSS2DRenderer;
  private readonly controls: OrbitControls;
  private readonly ambientLight: THREE.AmbientLight;
  private readonly sunLight: THREE.DirectionalLight;
  private readonly starfield: THREE.Points;
  private readonly bodyMesh = new BodyMesh();
  private readonly multiBodyLayer = new MultiBodySystemLayer();
  private readonly opsLayer = new OpsOverlayLayer();
  private readonly orbitLines = new OrbitLines();
  private readonly overlays = new GeometricOverlays();
  private readonly maneuverGizmo = new ManeuverGizmo();
  private readonly proximityLvlhLayer = new ProximityLvlhLayer();
  private readonly raycaster = new THREE.Raycaster();

  private readonly resizeObserver: ResizeObserver;
  private readonly unsubscribe: () => void;
  private rafId: number | null = null;
  private lastFrameMs = 0;
  private lastCameraPresetNonce = -1;
  private cameraTargetLerp: { pos: THREE.Vector3; target: THREE.Vector3 } | null = null;
  private chaseLocalOffset: THREE.Vector3 | null = null;
  private lastChaseScPos: THREE.Vector3 | null = null;
  private isUserOrbiting = false;
  private lastUserInteractionMs = 0;
  private latestDerivedView: DerivedSimulationView | null = null;
  private activeDrag: ActiveGizmoDrag | null = null;
  private pointerDownPos: { x: number; y: number } | null = null;
  private viewportHeightPx = 720;
  private disposed = false;

  constructor(container: HTMLElement, store: StoreApi<TrajectoryStoreState>) {
    this.container = container;
    this.store = store;

    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);
    this.viewportHeightPx = height;

    this.camera = new THREE.PerspectiveCamera(45, width / height, 0.05, 800);
    this.camera.position.set(5.6, 4.1, 6.2);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    this.labelRenderer = new CSS2DRenderer();
    this.labelRenderer.setSize(width, height);
    this.labelRenderer.domElement.style.position = 'absolute';
    this.labelRenderer.domElement.style.top = '0';
    this.labelRenderer.domElement.style.left = '0';
    this.labelRenderer.domElement.style.pointerEvents = 'none';
    container.appendChild(this.labelRenderer.domElement);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.minDistance = 1.12;
    this.controls.maxDistance = 180;
    this.controls.addEventListener('start', () => {
      this.cameraTargetLerp = null;
      this.isUserOrbiting = true;
      this.lastUserInteractionMs = performance.now();
    });
    this.controls.addEventListener('end', () => {
      this.isUserOrbiting = false;
      this.lastUserInteractionMs = performance.now();
    });

    // Lighting
    this.ambientLight = new THREE.AmbientLight(0x94a3b8, 0.9);
    this.sunLight = new THREE.DirectionalLight(0xffffff, 1.6);
    this.sunLight.position.set(12, 6, 8);
    this.scene.add(this.ambientLight, this.sunLight);

    // Scene objects
    this.starfield = createStarfield();
    this.scene.add(this.starfield);
    this.scene.add(this.bodyMesh.group);
    this.scene.add(this.multiBodyLayer.group);
    this.scene.add(this.opsLayer.group);
    this.scene.add(this.orbitLines.group);
    this.scene.add(this.overlays.group);
    this.scene.add(this.maneuverGizmo.group);
    this.scene.add(this.proximityLvlhLayer.group);

    // Pointer interaction for VNB gizmo dragging & click-on-orbit node placement
    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);

    // WebGL context loss resilience (FR-17)
    dom.addEventListener('webglcontextlost', this.handleContextLost, false);
    dom.addEventListener('webglcontextrestored', this.handleContextRestored, false);

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);

    this.unsubscribe = store.subscribe(() => {
      this.syncSceneFromStore();
    });

    this.syncSceneFromStore();
    this.lastFrameMs = performance.now();
    this.loop(this.lastFrameMs);
  }

  private getPointerNdc(e: PointerEvent): THREE.Vector2 {
    const rect = this.renderer.domElement.getBoundingClientRect();
    return new THREE.Vector2(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1
    );
  }

  private onPointerDown = (e: PointerEvent): void => {
    if (e.button !== 0) return;
    const state = this.store.getState();
    if (state.viewport.presentationMode) return;

    this.pointerDownPos = { x: e.clientX, y: e.clientY };

    const ndc = this.getPointerNdc(e);
    this.raycaster.setFromCamera(ndc, this.camera);

    // 1. Priority: Raycast active 6-axis VNB gizmo handles (closest-to-camera wins)
    const handleHits = this.raycaster.intersectObjects(this.maneuverGizmo.getHandleHitMeshes(), false);
    if (handleHits.length > 0) {
      const hitObj = handleHits[0]!.object;
      const handle = this.maneuverGizmo.getHandleInfo(hitObj);
      const node = state.doc.maneuverLedger.find((n) => n.id === handle?.nodeId);
      if (handle && node) {
        e.stopPropagation();
        this.controls.enabled = false;

        // Project node origin and handle tip to screen pixels for intuitive KSP-style axis drag
        const rect = this.renderer.domElement.getBoundingClientRect();
        const originWorld = this.maneuverGizmo.getActiveGizmoOrigin();
        const tipWorld = originWorld.clone().add(handle.worldDir);
        const p0 = originWorld.project(this.camera);
        const p1 = tipWorld.project(this.camera);
        const sx = ((p1.x - p0.x) * rect.width) / 2;
        const sy = (-(p1.y - p0.y) * rect.height) / 2;
        const sLen = Math.hypot(sx, sy);

        this.activeDrag = {
          handle,
          startPointerX: e.clientX,
          startPointerY: e.clientY,
          screenAxisX: sLen > 1e-3 ? sx / sLen : 1,
          screenAxisY: sLen > 1e-3 ? sy / sLen : 0,
          initialDvVnb: [...node.dvVnb] as [number, number, number],
          movedPastThreshold: false,
        };
        state.beginTransaction(`Drag ${handle.axis}`, undefined, handle.axis);
        this.renderer.domElement.style.cursor = 'grabbing';
        return;
      }
    }
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (this.activeDrag) {
      const dx = e.clientX - this.activeDrag.startPointerX;
      const dy = e.clientY - this.activeDrag.startPointerY;
      const distPx = Math.hypot(dx, dy);

      if (!this.activeDrag.movedPastThreshold && distPx < 4) {
        return;
      }
      if (!this.activeDrag.movedPastThreshold) {
        this.activeDrag = { ...this.activeDrag, movedPastThreshold: true };
      }

      // Project pointer delta onto handle's 2D screen-space axis
      const projPx = dx * this.activeDrag.screenAxisX + dy * this.activeDrag.screenAxisY;
      const fineScale = e.shiftKey ? 0.1 : 1.0;
      const deltaDv =
        Math.sign(projPx) * fineScale * 0.45 * Math.pow(Math.abs(projPx), 1.55) * this.activeDrag.handle.sign;

      const nextDv: [number, number, number] = [
        this.activeDrag.initialDvVnb[0],
        this.activeDrag.initialDvVnb[1],
        this.activeDrag.initialDvVnb[2],
      ];
      nextDv[this.activeDrag.handle.vnbIndex] += deltaDv;

      this.store.getState().dispatch({
        type: 'UPDATE_MANEUVER_NODE',
        id: this.activeDrag.handle.nodeId,
        dvVnb: nextDv,
      });
      return;
    }

    // Hover cursor feedback on gizmo handles or node markers
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (
      e.clientX < rect.left ||
      e.clientX > rect.right ||
      e.clientY < rect.top ||
      e.clientY > rect.bottom
    ) {
      return;
    }
    const ndc = this.getPointerNdc(e);
    this.raycaster.setFromCamera(ndc, this.camera);
    const overHandle =
      this.raycaster.intersectObjects(this.maneuverGizmo.getHandleHitMeshes(), false).length > 0;
    const overNode =
      !overHandle &&
      this.raycaster.intersectObjects(this.maneuverGizmo.getNodeHitMeshes(), false).length > 0;
    this.renderer.domElement.style.cursor = overHandle ? 'grab' : overNode ? 'pointer' : '';
  };

  private onPointerUp = (e: PointerEvent): void => {
    if (this.activeDrag) {
      this.controls.enabled = true;
      this.renderer.domElement.style.cursor = '';
      this.store.getState().commitTransaction();
      this.activeDrag = null;
      this.pointerDownPos = null;
      return;
    }

    if (!this.pointerDownPos) return;
    const moveDist = Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y);
    this.pointerDownPos = null;

    // Distinguish click (<= 4 px) from camera orbit drag
    if (moveDist > 4) return;

    const state = this.store.getState();
    if (state.viewport.presentationMode || !this.latestDerivedView) return;

    const ndc = this.getPointerNdc(e);
    this.raycaster.setFromCamera(ndc, this.camera);

    // 1. Clicking an existing maneuver node selects it
    const nodeHits = this.raycaster.intersectObjects(this.maneuverGizmo.getNodeHitMeshes(), false);
    if (nodeHits.length > 0) {
      const nodeId = nodeHits[0]!.object.userData?.nodeId as string | undefined;
      if (nodeId) {
        state.selectNode(nodeId);
        return;
      }
    }

    // 2. Clicking on an orbit curve places a new maneuver node (latest-segment priority!)
    const camDist = this.camera.position.length();
    this.raycaster.params.Line.threshold = Math.max(0.08, camDist * 0.022);
    const segHits = this.raycaster.intersectObjects(this.orbitLines.getPickableSegmentLines(), false);
    if (segHits.length > 0) {
      const hit = segHits[0]!;
      const segIdx = hit.object.userData?.segmentIndex as number | undefined;
      const seg = this.latestDerivedView.segments.find((s) => s.segmentIndex === segIdx);
      if (seg) {
        const segBody = getBody(seg.bodyId);
        const ctx = createSystemScaleContext(
          state.doc.bodySystemId,
          state.viewport.focusBodyId,
          state.viewport.simTimeSec,
          state.viewport.cameraFrame
        );
        const clickPosBci = sceneToPhysics(hit.point, ctx);
        const minEpoch = Math.max(state.viewport.simTimeSec, seg.initialState.epochSec);
        const nextEpoch = findNextPassageEpochOnSegment(seg, clickPosBci, minEpoch, segBody);
        if (nextEpoch !== null) {
          state.dispatch({
            type: 'ADD_MANEUVER_NODE',
            burnEpochSec: nextEpoch,
          });
        }
      }
    }
  };

  private handleContextLost = (event: Event): void => {
    event.preventDefault();
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  };

  private handleContextRestored = (): void => {
    if (!this.disposed && this.rafId === null) {
      this.lastFrameMs = performance.now();
      this.loop(this.lastFrameMs);
    }
  };

  private handleResize(): void {
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    this.viewportHeightPx = height;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    this.labelRenderer.setSize(width, height);
  }

  private getChaseFrameContext(view: DerivedSimulationView): {
    scPos: THREE.Vector3;
    primaryBodyCenter: THREE.Vector3;
    primaryBodyRadius: number;
    basis: OrbitalChaseBasis;
    occluders: ChaseOccluder[];
  } {
    const { doc, viewport } = this.store.getState();
    const ctx = createSystemScaleContext(
      doc.bodySystemId,
      viewport.focusBodyId,
      viewport.simTimeSec,
      viewport.cameraFrame
    );
    const scPos = localBodyPosToScene(
      view.currentState.r,
      view.currentState.bodyId,
      view.currentState.epochSec,
      ctx
    );
    const vDir = localBodyDirToScene(
      view.currentState.v,
      view.currentState.bodyId,
      ctx
    ).normalize();

    const isSolarOverview = doc.bodySystemId === 'solar_system' && viewport.focusBodyId === 'sun';
    const focusVisualRadius = isSolarOverview ? 4.2 : 1.0;
    const focusCenter = new THREE.Vector3(0, 0, 0);

    const occluders: ChaseOccluder[] = [{ center: focusCenter, radius: focusVisualRadius }];
    let primaryBodyCenter = focusCenter;
    let primaryBodyRadius = focusVisualRadius;

    if (view.currentState.bodyId !== viewport.focusBodyId) {
      const scBodyCenter = localBodyPosToScene(
        [0, 0, 0],
        view.currentState.bodyId,
        view.currentState.epochSec,
        ctx
      );
      const scBodyRadius = Math.max(
        0.04,
        getBody(view.currentState.bodyId).radius / ctx.metersPerUnit
      );
      occluders.push({ center: scBodyCenter, radius: scBodyRadius });
      primaryBodyCenter = scBodyCenter;
      primaryBodyRadius = scBodyRadius;
    }

    const basis = computeOrbitalChaseBasis(scPos, vDir, primaryBodyCenter);
    return { scPos, primaryBodyCenter, primaryBodyRadius, basis, occluders };
  }

  private applyCameraPreset(preset: CameraPresetId): void {
    const state = this.store.getState();
    const { doc, viewport } = state;
    const ctx = createSystemScaleContext(
      doc.bodySystemId,
      viewport.focusBodyId,
      viewport.simTimeSec,
      viewport.cameraFrame
    );
    const view = computeDerivedView(
      doc,
      viewport.simTimeSec,
      viewport.editingBaselineGhost,
      viewport.numericalSegmentCache
    );
    const coe = view.elements;
    const rootId = getSystemRootBody(doc.bodySystemId);

    let dist: number;
    if (viewport.proxViewMode && this.proximityLvlhLayer.group.visible) {
      dist = this.proximityLvlhLayer.getRecommendedCameraDistance();
    } else if (doc.bodySystemId === 'solar_system' && viewport.focusBodyId === 'sun') {
      // Frame inner/outer Solar System encounters cleanly (Mars ~114 units, Jupiter ~389 units)
      const hasOuterTarget =
        view.soiEvents.some((e) => e.metadata?.toBody === 'jupiter') ||
        coe.currentRadius > 2.2e11;
      dist = hasOuterTarget ? 540 : 210;
    } else if (
      (doc.bodySystemId === 'earth_moon' || doc.bodySystemId === 'earth_moon_cr3bp') &&
      viewport.focusBodyId === 'earth'
    ) {
      // Frame Earth + entire Moon orbit (~60.3 Earth radii) + all 5 Lagrange points (L1–L5) cleanly
      dist = doc.bodySystemId === 'earth_moon_cr3bp' ? 215 : 158;
    } else if (doc.bodySystemId !== 'earth_only' && viewport.focusBodyId !== rootId) {
      // Child body focus (Moon, Mars, Jupiter, etc.): frame the hyperbolic flyby / L1-L2 Halo close-up!
      if (doc.bodySystemId === 'earth_moon_cr3bp' && viewport.focusBodyId === 'moon') {
        dist = 112; // Frames Moon + L1 + L2 + full 3D Northern Halo / Lyapunov loop crisply!
      } else {
        const focusSeg = view.segments.find((s) => s.bodyId === viewport.focusBodyId);
        const focusRpUnits = focusSeg
          ? focusSeg.elements.periapsisRadius / ctx.metersPerUnit
          : 4;
        dist = Math.max(8, Math.min(48, focusRpUnits * 3.8));
      }
    } else {
      dist = Math.max(
        4.5,
        Math.min(
          40,
          ((coe.apoapsisRadius ?? Math.max(coe.periapsisRadius * 4, coe.currentRadius * 1.8)) /
            ctx.metersPerUnit) *
            2.2
        )
      );
    }

    const nextPos = new THREE.Vector3();
    const nextTarget = new THREE.Vector3(0, 0, 0);

    if (preset !== 'chase') {
      this.chaseLocalOffset = null;
      this.lastChaseScPos = null;
    }

    switch (preset) {
      case 'free':
        nextPos.set(dist * 0.72, dist * 0.54, dist * 0.78);
        break;
      case 'equatorial':
        nextPos.set(0, 0.15 * (dist / 8), dist * 1.15);
        break;
      case 'polar':
        nextPos.set(0, dist * 1.25, 0.01 * dist);
        break;
      case 'orbital_normal': {
        const { wHat } = getOrbitalFrameBasis(coe);
        const wScene = physicsDirToScene(wHat).normalize();
        nextPos.copy(wScene).multiplyScalar(dist * 1.22);
        break;
      }
      case 'chase': {
        if (viewport.proxViewMode && this.proximityLvlhLayer.group.visible) {
          nextTarget.set(0, 0, 0);
          nextPos.set(dist * 0.6, dist * 0.45, dist * 0.75);
          break;
        }
        const chaseCtx = this.getChaseFrameContext(view);
        const idealLocal = computeIdealChaseLocalOffset(
          chaseCtx.scPos,
          chaseCtx.primaryBodyCenter,
          chaseCtx.primaryBodyRadius,
          dist
        );
        const rawPos = localChaseOffsetToWorld(chaseCtx.scPos, chaseCtx.basis, idealLocal);
        const safePos = resolvePlanetOcclusion(
          rawPos,
          chaseCtx.scPos,
          chaseCtx.occluders,
          chaseCtx.basis.crossTrack
        );
        this.chaseLocalOffset = worldCamToLocalChaseOffset(safePos, chaseCtx.scPos, chaseCtx.basis);
        this.lastChaseScPos = chaseCtx.scPos.clone();
        nextTarget.copy(chaseCtx.scPos);
        nextPos.copy(safePos);
        break;
      }
    }

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (prefersReducedMotion) {
      this.camera.position.copy(nextPos);
      this.controls.target.copy(nextTarget);
      this.controls.update();
      this.cameraTargetLerp = null;
    } else {
      this.cameraTargetLerp = { pos: nextPos, target: nextTarget };
    }
  }

  private syncSceneFromStore(): void {
    if (this.disposed) return;
    measurePerf('viewport.syncScene', () => this.syncSceneFromStoreInner());
  }

  private syncSceneFromStoreInner(): void {
    const state = this.store.getState();
    const { doc, viewport } = state;
    const focusBody = getBody(viewport.focusBodyId);
    const ctx = createSystemScaleContext(
      doc.bodySystemId,
      viewport.focusBodyId,
      viewport.simTimeSec,
      viewport.cameraFrame
    );
    const palette = getScenePalette(viewport.theme);

    // Dynamically adjust frustum & zoom limits for Earth-only, Earth–Moon/CR3BP, and Solar System scales
    const desiredFar =
      doc.bodySystemId === 'solar_system'
        ? 14000
        : doc.bodySystemId === 'earth_moon' || doc.bodySystemId === 'earth_moon_cr3bp'
          ? 2400
          : 800;
    if (this.camera.far !== desiredFar) {
      this.camera.far = desiredFar;
      this.camera.updateProjectionMatrix();
    }
    this.controls.maxDistance =
      doc.bodySystemId === 'solar_system' && viewport.focusBodyId === 'sun'
        ? 2200
        : doc.bodySystemId === 'earth_moon' || doc.bodySystemId === 'earth_moon_cr3bp'
          ? 420
          : 220;
    this.starfield.scale.setScalar(
      doc.bodySystemId === 'solar_system'
        ? 12
        : doc.bodySystemId === 'earth_moon' || doc.bodySystemId === 'earth_moon_cr3bp'
          ? 2.5
          : 1
    );

    if (!(this.scene.background instanceof THREE.Color) || this.scene.background.getHex() !== palette.background) {
      this.scene.background = new THREE.Color(palette.background);
    }
    this.starfield.visible = palette.showStars;
    this.ambientLight.color.setHex(palette.ambientLight);
    this.ambientLight.intensity = palette.ambientIntensity;
    this.sunLight.intensity = palette.sunLightIntensity;

    const view = computeDerivedView(
      doc,
      viewport.simTimeSec,
      viewport.editingBaselineGhost,
      viewport.numericalSegmentCache,
      viewport.activeStationId,
      viewport.activeTargetId,
      viewport.rendezvousLookaheadOrbits
    );
    this.latestDerivedView = view;

    // Align directional Sun lighting with real solar vector when Earth/Moon Shadow overlay is enabled
    if (viewport.overlays.earthShadow && view.eclipse) {
      const sunScene = physicsDirToScene(view.eclipse.sunDirBci).normalize();
      this.sunLight.position.copy(sunScene).multiplyScalar(24);
    } else {
      this.sunLight.position.set(12, 6, 8);
    }

    // Check if Floating-Origin 3D Target LVLH Proximity Mode is active (1 scene unit = 1 km around Target!)
    const activeTargetEntry =
      view.rendezvousTargetsView.find((t) => t.isActive) ?? view.rendezvousTargetsView[0] ?? null;
    const isProx3D =
      viewport.proxViewMode &&
      activeTargetEntry !== null &&
      (doc.physicsModelId === 'keplerian' || doc.physicsModelId === 'patched_conics');

    if (isProx3D) {
      const patchedChain =
        doc.physicsModelId === 'patched_conics' ? getMemoizedPatchedConicsChain(doc) : undefined;
      const relSeries = sampleRelativeTrajectory({
        chaserInitial: doc.initialState,
        chaserLedger: doc.maneuverLedger,
        targetId: activeTargetEntry.snapshot.id,
        targetLabel: activeTargetEntry.snapshot.label,
        targetInitial: activeTargetEntry.snapshot.state,
        simTimeSec: viewport.simTimeSec,
        lookaheadOrbits: viewport.rendezvousLookaheadOrbits,
        bodySystemId: doc.bodySystemId,
        physicsModelId: doc.physicsModelId,
        patchedChain,
        closestApproachEpochSec: view.rendezvous?.closestApproach.epochSec ?? null,
      });

      this.bodyMesh.group.visible = false;
      this.multiBodyLayer.group.visible = false;
      this.opsLayer.group.visible = false;
      this.orbitLines.group.visible = false;
      this.overlays.group.visible = false;
      this.maneuverGizmo.group.visible = false;

      this.controls.minDistance = 0.08; // 80 meters docking zoom!
      this.controls.maxDistance = 600;
      this.proximityLvlhLayer.update(
        relSeries,
        viewport.theme,
        viewport.overlays.labels,
        this.camera,
        this.viewportHeightPx
      );

      if (viewport.cameraPresetNonce !== this.lastCameraPresetNonce) {
        this.lastCameraPresetNonce = viewport.cameraPresetNonce;
        if (this.lastCameraPresetNonce > 0) {
          this.applyCameraPreset(viewport.cameraPreset);
        }
      }
      return;
    }

    // Restore standard planet/multi-body 3D view
    this.proximityLvlhLayer.update(null, viewport.theme, false, this.camera, this.viewportHeightPx);
    this.bodyMesh.group.visible = true;
    this.orbitLines.group.visible = true;
    this.maneuverGizmo.group.visible = true;
    this.controls.minDistance = viewport.cameraPreset === 'chase' ? 0.18 : 1.12;

    if (viewport.cameraPresetNonce !== this.lastCameraPresetNonce) {
      this.lastCameraPresetNonce = viewport.cameraPresetNonce;
      if (this.lastCameraPresetNonce > 0) {
        this.applyCameraPreset(viewport.cameraPreset);
      }
    }

    const spotlight = viewport.activeElement ?? viewport.hoveredElement;
    const isSolarOverview = doc.bodySystemId === 'solar_system' && viewport.focusBodyId === 'sun';
    const applyObliquity = isEclipticSystem(doc.bodySystemId) && viewport.focusBodyId !== 'sun';
    const sunOverviewScale = isSolarOverview ? 4.2 : 1;

    this.bodyMesh.update(focusBody, viewport.simTimeSec, viewport.theme, palette, {
      applyObliquity,
      visualRadiusScale: sunOverviewScale,
    });
    measurePerf('viewport.multiBodyLayer', () =>
      this.multiBodyLayer.update(
        doc.bodySystemId,
        view,
        ctx,
        viewport.overlays,
        viewport.theme,
        palette,
        this.camera,
        this.viewportHeightPx
      )
    );
    measurePerf('viewport.opsLayer', () =>
      this.opsLayer.update(
        doc.bodySystemId,
        view,
        ctx,
        viewport.overlays,
        viewport.theme,
        this.camera,
        this.viewportHeightPx
      )
    );
    measurePerf('viewport.orbitLines', () =>
      this.orbitLines.update(
        view,
        ctx,
        palette,
        this.camera,
        viewport.overlays.labels,
        this.viewportHeightPx
      )
    );

    // Show body-centered COE geometric overlays when focused on the spacecraft's active body (not in CR3BP Co-Rotating view)
    const showLocalCoeOverlays =
      doc.bodySystemId === 'earth_only' ||
      (viewport.focusBodyId === view.activeBodyId &&
        !isSolarOverview &&
        !(doc.bodySystemId === 'earth_moon_cr3bp' && viewport.cameraFrame === 'corotating'));
    this.overlays.group.visible = showLocalCoeOverlays;
    if (showLocalCoeOverlays) {
      measurePerf('viewport.overlays', () => {
        this.overlays.update(view, focusBody, ctx, viewport.overlays, spotlight, palette);
        this.overlays.updateCameraScale(this.camera, this.viewportHeightPx);
      });
    }

    measurePerf('viewport.maneuverGizmo', () =>
      this.maneuverGizmo.update(
        view,
        viewport.selectedNodeId,
        viewport.activeBurnAxis,
        viewport.overlays.labels,
        viewport.presentationMode,
        ctx,
        palette,
        this.camera,
        this.viewportHeightPx
      )
    );
  }

  private loop = (nowMs: number): void => {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.loop);

    const frameStartMs = performance.now();
    const dtSec = Math.max(0, (nowMs - this.lastFrameMs) / 1000);
    this.lastFrameMs = nowMs;

    const state = this.store.getState();
    if (state.viewport.isPlaying && !state.activeTransaction) {
      measurePerf('store.advanceClock', () => state.advanceClock(dtSec));
    }

    let controlsUpdated = false;
    const isPlanetChaseActive =
      state.viewport.cameraPreset === 'chase' &&
      !this.proximityLvlhLayer.group.visible &&
      this.latestDerivedView !== null;

    if (this.cameraTargetLerp) {
      // Keep Chase lerp target locked onto moving spacecraft & swing cleanly around planet
      let activeChaseCtx: ReturnType<ViewportEngine['getChaseFrameContext']> | null = null;
      if (isPlanetChaseActive && this.chaseLocalOffset && this.latestDerivedView) {
        activeChaseCtx = this.getChaseFrameContext(this.latestDerivedView);
        const rawPos = localChaseOffsetToWorld(
          activeChaseCtx.scPos,
          activeChaseCtx.basis,
          this.chaseLocalOffset
        );
        const safePos = resolvePlanetOcclusion(
          rawPos,
          activeChaseCtx.scPos,
          activeChaseCtx.occluders,
          activeChaseCtx.basis.crossTrack
        );
        this.cameraTargetLerp.target.copy(activeChaseCtx.scPos);
        this.cameraTargetLerp.pos.copy(safePos);
        this.lastChaseScPos = activeChaseCtx.scPos.clone();
      }
      const alpha = Math.min(1, dtSec * 7.5);
      this.camera.position.lerp(this.cameraTargetLerp.pos, alpha);
      this.controls.target.lerp(this.cameraTargetLerp.target, alpha);
      if (activeChaseCtx) {
        const sweptSafe = resolvePlanetOcclusion(
          this.camera.position,
          activeChaseCtx.scPos,
          activeChaseCtx.occluders,
          activeChaseCtx.basis.crossTrack
        );
        this.camera.position.copy(sweptSafe);
      }
      if (
        this.camera.position.distanceTo(this.cameraTargetLerp.pos) < 0.02 &&
        this.controls.target.distanceTo(this.cameraTargetLerp.target) < 0.02
      ) {
        this.camera.position.copy(this.cameraTargetLerp.pos);
        this.controls.target.copy(this.cameraTargetLerp.target);
        this.cameraTargetLerp = null;
      }
    } else if (isPlanetChaseActive && this.latestDerivedView) {
      const chaseCtx = this.getChaseFrameContext(this.latestDerivedView);
      if (!this.chaseLocalOffset) {
        this.chaseLocalOffset = computeIdealChaseLocalOffset(
          chaseCtx.scPos,
          chaseCtx.primaryBodyCenter,
          chaseCtx.primaryBodyRadius,
          6
        );
      }

      const userInteracting =
        this.isUserOrbiting || nowMs - this.lastUserInteractionMs < 400;

      if (userInteracting) {
        // Carry user's orbit/zoom smoothly with the moving spacecraft, while preventing planet occlusion
        if (this.lastChaseScPos) {
          const delta = chaseCtx.scPos.clone().sub(this.lastChaseScPos);
          this.controls.target.add(delta);
          this.camera.position.add(delta);
        } else {
          this.controls.target.copy(chaseCtx.scPos);
        }
        this.controls.update();
        controlsUpdated = true;
        const safeCam = resolvePlanetOcclusion(
          this.camera.position,
          chaseCtx.scPos,
          chaseCtx.occluders,
          chaseCtx.basis.crossTrack
        );
        this.camera.position.copy(safeCam);
        this.chaseLocalOffset = worldCamToLocalChaseOffset(
          safeCam,
          chaseCtx.scPos,
          chaseCtx.basis
        );
      } else {
        // Ride smoothly in the spacecraft's rotating orbital frame — planet never blocks the view!
        const desiredCam = localChaseOffsetToWorld(
          chaseCtx.scPos,
          chaseCtx.basis,
          this.chaseLocalOffset
        );
        const safeCam = resolvePlanetOcclusion(
          desiredCam,
          chaseCtx.scPos,
          chaseCtx.occluders,
          chaseCtx.basis.crossTrack
        );
        this.controls.target.copy(chaseCtx.scPos);
        this.camera.position.copy(safeCam);
      }
      this.lastChaseScPos = chaseCtx.scPos.clone();
    }

    if (!controlsUpdated) {
      this.controls.update();
    }
    this.orbitLines.updateCameraScale(this.camera, this.viewportHeightPx);
    this.overlays.updateCameraScale(this.camera, this.viewportHeightPx);
    this.maneuverGizmo.updateCameraScale(this.camera, this.viewportHeightPx);
    this.multiBodyLayer.updateCameraScale(this.camera, this.viewportHeightPx);
    this.opsLayer.updateCameraScale(this.camera, this.viewportHeightPx);
    this.proximityLvlhLayer.updateCameraScale(this.camera, this.viewportHeightPx);
    const renderT0 = performance.now();
    this.renderer.render(this.scene, this.camera);
    this.labelRenderer.render(this.scene, this.camera);
    recordPerfSample('viewport.webglRender', performance.now() - renderT0);

    const latest = this.store.getState();
    recordPerfFrame(performance.now() - frameStartMs, {
      physicsModelId: latest.doc.physicsModelId,
      bodySystemId: latest.doc.bodySystemId,
      ledgerCount: latest.doc.maneuverLedger.length,
      hasRpoTarget:
        (latest.doc.rendezvousTargets?.length ?? 0) > 0 ||
        Boolean(latest.doc.targetGhost?.renderMovingTarget),
      isPlaying: latest.viewport.isPlaying,
      proxViewMode: latest.viewport.proxViewMode,
      groundTrackOpen: latest.viewport.groundTrackOpen,
    });
  };

  dispose(): void {
    this.disposed = true;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.unsubscribe();
    this.resizeObserver.disconnect();
    const dom = this.renderer.domElement;
    dom.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    dom.removeEventListener('webglcontextlost', this.handleContextLost);
    dom.removeEventListener('webglcontextrestored', this.handleContextRestored);
    this.controls.dispose();
    this.bodyMesh.dispose();
    this.multiBodyLayer.dispose();
    this.opsLayer.dispose();
    this.orbitLines.dispose();
    this.overlays.dispose();
    this.maneuverGizmo.dispose();
    this.proximityLvlhLayer.dispose();
    this.starfield.geometry.dispose();
    (this.starfield.material as THREE.Material).dispose();
    this.renderer.dispose();
    dom.remove();
    this.labelRenderer.domElement.remove();
  }
}
