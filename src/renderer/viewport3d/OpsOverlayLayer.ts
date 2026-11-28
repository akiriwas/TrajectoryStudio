import * as THREE from 'three';
import { CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import type { BodySystemId } from '../../physics/types';
import type { DerivedSimulationView, OverlayVisibilityConfig } from '../../state/types';
import { CELESTIAL_BODIES } from '../../physics/constants/bodies';
import { getBodyStateInSystemRoot } from '../../physics/ephemeris/analytical';
import { CR3BP_EARTH_MOON } from '../../physics/frames/corotating';
import { rotateZ } from '../../physics/math/vec3';
import {
  localBodyPosToScene,
  physicsDirToScene,
  physicsToScene,
  type SceneScaleContext,
} from '../scale';
import { screenConstantScale, worldUnitsPerPixel } from '../screenScale';

function makeOpsTag(text: string, color: string, bg: string, border: string): CSS2DObject {
  const el = document.createElement('div');
  el.textContent = text;
  el.style.padding = '1px 5px';
  el.style.borderRadius = '4px';
  el.style.fontSize = '10px';
  el.style.fontWeight = '600';
  el.style.fontFamily = 'ui-monospace, SFMono-Regular, Menlo, monospace';
  el.style.whiteSpace = 'nowrap';
  el.style.color = color;
  el.style.background = bg;
  el.style.border = `1px solid ${border}`;
  el.style.pointerEvents = 'none';
  return new CSS2DObject(el);
}

/**
 * Renders LEO & Lunar Mission Operations 3D overlays:
 * 1. Earth & Moon Cylindrical Umbra Shadow volumes + Terminator rings + Sun direction ray.
 * 2. Ground Station dish marker (rotating with Earth GMST), horizon visibility cone,
 *    and live Line-of-Sight link beam (emerald green in view, red dashed when occluded/below horizon).
 */
export class OpsOverlayLayer {
  readonly group = new THREE.Group();
  private readonly dynamicGroup = new THREE.Group();
  private readonly sharedUnitCyl = new THREE.CylinderGeometry(1, 1, 1, 36, 1, true);
  private readonly sharedPinGeom = new THREE.SphereGeometry(1, 16, 12);
  private activePin: {
    mesh: THREE.Mesh;
    label?: CSS2DObject;
    anchor: THREE.Vector3;
    upDir: THREE.Vector3;
  } | null = null;

  constructor() {
    this.group.add(this.dynamicGroup);
  }

  private clearDynamic(): void {
    this.activePin = null;
    while (this.dynamicGroup.children.length > 0) {
      const obj = this.dynamicGroup.children.pop()!;
      obj.traverse((child) => {
        if (child instanceof THREE.Mesh || child instanceof THREE.Line) {
          if (child.geometry !== this.sharedUnitCyl && child.geometry !== this.sharedPinGeom) {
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
    systemId: BodySystemId,
    view: DerivedSimulationView,
    ctx: SceneScaleContext,
    overlays: OverlayVisibilityConfig,
    theme: 'dark' | 'light',
    camera: THREE.Camera,
    viewportHeightPx = 720
  ): void {
    this.clearDynamic();
    if (systemId === 'solar_system') {
      this.group.visible = false;
      return;
    }
    this.group.visible = true;

    const isDark = theme === 'dark';
    const labelBg = isDark ? 'rgba(15, 23, 42, 0.88)' : 'rgba(255, 255, 255, 0.94)';
    const labelBorder = isDark ? 'rgba(148, 163, 184, 0.45)' : 'rgba(100, 116, 139, 0.45)';
    const corot = systemId === 'earth_moon_cr3bp' && ctx.cameraFrame === 'corotating';
    const rotAngle = corot ? -CR3BP_EARTH_MOON.omegaSyn * ctx.simTimeSec : 0;

    // 1. 3D Earth & Moon Umbra Shadow Cylinders
    if (overlays.earthShadow && view.eclipse) {
      const sunDirOriented =
        rotAngle === 0
          ? view.eclipse.sunDirBci
          : rotateZ(view.eclipse.sunDirBci, rotAngle);
      const sunSceneDir = physicsDirToScene(sunDirOriented).normalize();
      const antiSunDir = sunSceneDir.clone().negate();
      const up = new THREE.Vector3(0, 1, 0);
      const qAlign = new THREE.Quaternion().setFromUnitVectors(up, antiSunDir);

      // Earth umbra cylinder
      const earthCenter = physicsToScene([0, 0, 0], ctx);
      const earthRadUnits = CELESTIAL_BODIES.earth.radius / ctx.metersPerUnit;
      const earthShadowLen =
        systemId === 'earth_only' ? Math.max(12, earthRadUnits * 14) : earthRadUnits * 70;

      const shadowMat = new THREE.MeshBasicMaterial({
        color: isDark ? 0x312e81 : 0x475569,
        transparent: true,
        opacity: isDark ? 0.24 : 0.16,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const earthShadow = new THREE.Mesh(this.sharedUnitCyl, shadowMat);
      earthShadow.scale.set(earthRadUnits, earthShadowLen, earthRadUnits);
      earthShadow.quaternion.copy(qAlign);
      earthShadow.position
        .copy(earthCenter)
        .addScaledVector(antiSunDir, earthShadowLen * 0.5);
      this.dynamicGroup.add(earthShadow);

      // Golden Sun direction indicator arrow
      const sunArrowLen = earthRadUnits * 3.2;
      const sunTip = earthCenter.clone().addScaledVector(sunSceneDir, sunArrowLen);
      const sunLine = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints([
          earthCenter.clone().addScaledVector(sunSceneDir, earthRadUnits * 1.15),
          sunTip,
        ]),
        new THREE.LineBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0.85 })
      );
      this.dynamicGroup.add(sunLine);
      if (overlays.labels) {
        const sunTag = makeOpsTag('☀ Sun', '#facc15', labelBg, labelBorder);
        sunTag.position.copy(sunTip).addScaledVector(sunSceneDir, 0.35);
        this.dynamicGroup.add(sunTag);
      }

      // Moon umbra cylinder in Earth–Moon / CR3BP modes
      if (systemId === 'earth_moon' || systemId === 'earth_moon_cr3bp') {
        const moonPosRaw = getBodyStateInSystemRoot('moon', ctx.simTimeSec, systemId).r;
        const moonPos = rotAngle === 0 ? moonPosRaw : rotateZ(moonPosRaw, rotAngle);
        const moonCenter = physicsToScene(moonPos, ctx);
        const moonRadUnits = CELESTIAL_BODIES.moon.radius / ctx.metersPerUnit;
        const moonShadowLen = moonRadUnits * 14;
        const moonShadow = new THREE.Mesh(
          this.sharedUnitCyl,
          new THREE.MeshBasicMaterial({
            color: isDark ? 0x312e81 : 0x475569,
            transparent: true,
            opacity: isDark ? 0.28 : 0.18,
            side: THREE.DoubleSide,
            depthWrite: false,
          })
        );
        moonShadow.scale.set(moonRadUnits, moonShadowLen, moonRadUnits);
        moonShadow.quaternion.copy(qAlign);
        moonShadow.position
          .copy(moonCenter)
          .addScaledVector(antiSunDir, moonShadowLen * 0.5);
        this.dynamicGroup.add(moonShadow);
      }
    }

    // 2. Ground Station Dish Marker, Visibility Cone & Line-of-Sight Link Beam
    const tracking = view.stationTracking;
    if (tracking) {
      const look = tracking.activeLook;
      const stPosBci =
        rotAngle === 0 ? look.stationPosBci : rotateZ(look.stationPosBci, rotAngle);
      const stUpBci =
        rotAngle === 0 ? look.stationUpBci : rotateZ(look.stationUpBci, rotAngle);
      const stScene = physicsToScene(stPosBci, ctx);
      const upScene = physicsDirToScene(stUpBci).normalize();
      const scScene = localBodyPosToScene(
        view.currentState.r,
        view.currentState.bodyId,
        view.currentState.epochSec,
        ctx
      );

      const linkColorHex = look.inView ? 0x10b981 : look.isLunarOcculted ? 0xf43f5e : 0x94a3b8;
      const linkCss = look.inView ? '#34d399' : look.isLunarOcculted ? '#fb7185' : '#94a3b8';

      // Station marker pin on Earth surface (screen-constant 5.5 px radius)
      const pinMesh = new THREE.Mesh(
        this.sharedPinGeom,
        new THREE.MeshBasicMaterial({ color: linkColorHex })
      );
      pinMesh.position.copy(stScene);
      this.dynamicGroup.add(pinMesh);

      // Subtle horizon elevation mask cone in LEO / Earth-focused view
      if (ctx.focusBodyId === 'earth' && systemId === 'earth_only') {
        const coneHeight = Math.min(2.6, Math.max(0.65, stScene.distanceTo(scScene) * 0.55));
        const halfAngleRad = ((90 - look.station.minElevationDeg) * Math.PI) / 180;
        const coneRadius = Math.min(3.5, coneHeight * Math.tan(Math.min(1.42, halfAngleRad)));
        const coneGeom = new THREE.ConeGeometry(coneRadius, coneHeight, 32, 1, true);
        // Flip cone so apex sits at station surface and opens outward along upScene
        coneGeom.rotateX(Math.PI);
        coneGeom.translate(0, coneHeight * 0.5, 0);
        const coneMat = new THREE.MeshBasicMaterial({
          color: look.inView ? 0x10b981 : 0x38bdf8,
          transparent: true,
          opacity: look.inView ? 0.14 : 0.07,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        const coneMesh = new THREE.Mesh(coneGeom, coneMat);
        coneMesh.position.copy(stScene);
        coneMesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), upScene);
        this.dynamicGroup.add(coneMesh);
      }

      // Live Line-of-Sight Link Beam from Station -> Spacecraft
      const beamGeom = new THREE.BufferGeometry().setFromPoints([stScene, scScene]);
      if (look.inView) {
        const beam = new THREE.Line(
          beamGeom,
          new THREE.LineBasicMaterial({
            color: 0x10b981,
            transparent: true,
            opacity: 0.9,
          })
        );
        beam.frustumCulled = false;
        this.dynamicGroup.add(beam);
      } else {
        const dist = stScene.distanceTo(scScene);
        const beam = new THREE.Line(
          beamGeom,
          new THREE.LineDashedMaterial({
            color: linkColorHex,
            dashSize: Math.max(0.08, dist * 0.03),
            gapSize: Math.max(0.06, dist * 0.025),
            transparent: true,
            opacity: look.isLunarOcculted ? 0.72 : 0.32,
          })
        );
        beam.computeLineDistances();
        beam.frustumCulled = false;
        this.dynamicGroup.add(beam);
      }

      let pinTag: CSS2DObject | undefined;
      if (overlays.labels) {
        const statusSuffix = look.inView
          ? ` · ${look.elevationDeg.toFixed(0)}°`
          : look.isLunarOcculted
            ? ' · Lunar Blackout'
            : '';
        pinTag = makeOpsTag(
          `📡 ${look.station.shortName}${statusSuffix}`,
          linkCss,
          labelBg,
          labelBorder
        );
        pinTag.position.copy(stScene);
        this.dynamicGroup.add(pinTag);
      }

      this.activePin = {
        mesh: pinMesh,
        label: pinTag,
        anchor: stScene.clone(),
        upDir: upScene.clone(),
      };
    }

    this.updateCameraScale(camera, viewportHeightPx);
  }

  updateCameraScale(camera: THREE.Camera, viewportHeightPx = 720): void {
    if (!this.group.visible || !this.activePin) return;
    const { mesh, label, anchor, upDir } = this.activePin;
    mesh.scale.setScalar(screenConstantScale(anchor, camera, viewportHeightPx, 5.5, 1));
    if (label) {
      const offsetUnits = worldUnitsPerPixel(anchor, camera, viewportHeightPx) * 15;
      label.position.copy(anchor).addScaledVector(upDir, offsetUnits);
    }
  }

  dispose(): void {
    this.clearDynamic();
    this.sharedUnitCyl.dispose();
    this.sharedPinGeom.dispose();
  }
}
