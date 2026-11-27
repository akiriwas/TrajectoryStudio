import * as THREE from 'three';
import { CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import type { BodyId, BodySystemId } from '../../physics/types';
import type { DerivedSimulationView, OverlayVisibilityConfig } from '../../state/types';
import { CELESTIAL_BODIES, getBody } from '../../physics/constants/bodies';
import {
  getBodyStateInSystemRoot,
  getSystemBodies,
  getSystemRootBody,
  isEclipticSystem,
  sampleBodyOrbitInParent,
} from '../../physics/ephemeris/analytical';
import {
  localBodyPosToScene,
  physicsToScene,
  type SceneScaleContext,
} from '../scale';
import type { SceneThemePalette } from '../themePalette';

function createTag(text: string, accent: string, bg: string, border: string): CSS2DObject {
  const el = document.createElement('div');
  el.textContent = text;
  el.style.padding = '1px 5px';
  el.style.borderRadius = '4px';
  el.style.fontSize = '10px';
  el.style.fontWeight = '600';
  el.style.fontFamily = 'ui-monospace, SFMono-Regular, Menlo, monospace';
  el.style.whiteSpace = 'nowrap';
  el.style.color = accent;
  el.style.background = bg;
  el.style.border = `1px solid ${border}`;
  el.style.pointerEvents = 'none';
  return new CSS2DObject(el);
}

/**
 * Renders secondary celestial bodies, planetary/lunar orbital paths, Moon AN/DN nodes,
 * translucent Sphere of Influence (SOI) shells, and SOI Entry/Exit encounter markers
 * for multi-body systems (`earth_moon`, `solar_system`).
 */
export class MultiBodySystemLayer {
  readonly group = new THREE.Group();
  private readonly dynamicGroup = new THREE.Group();
  private readonly sharedSphereGeom = new THREE.SphereGeometry(1, 28, 20);
  private readonly sharedSoiGeom = new THREE.SphereGeometry(1, 32, 24);
  private readonly sharedNodeGeom = new THREE.OctahedronGeometry(1, 0);

  constructor() {
    this.group.add(this.dynamicGroup);
  }

  private clearDynamic(): void {
    while (this.dynamicGroup.children.length > 0) {
      const obj = this.dynamicGroup.children.pop()!;
      obj.traverse((child) => {
        if (child instanceof THREE.Line || child instanceof THREE.Mesh) {
          if (
            child.geometry !== this.sharedSphereGeom &&
            child.geometry !== this.sharedSoiGeom &&
            child.geometry !== this.sharedNodeGeom
          ) {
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
    palette: SceneThemePalette,
    camera: THREE.Camera
  ): void {
    this.clearDynamic();

    if (systemId === 'earth_only') {
      this.group.visible = false;
      return;
    }
    this.group.visible = true;

    const bodies = getSystemBodies(systemId);
    const rootId = getSystemRootBody(systemId);
    const ecliptic = isEclipticSystem(systemId);
    const isDark = theme === 'dark';
    const labelBg = isDark ? 'rgba(15, 23, 42, 0.85)' : 'rgba(255, 255, 255, 0.92)';
    const labelBorder = isDark ? 'rgba(148, 163, 184, 0.45)' : 'rgba(100, 116, 139, 0.45)';
    const labelText = isDark ? '#e2e8f0' : '#0f172a';

    // 1. Render child body orbits (Moon around Earth; Venus, Earth, Mars, Jupiter around Sun)
    for (const id of bodies) {
      if (id === rootId) continue;
      const body = getBody(id);
      const sampled = sampleBodyOrbitInParent(id, systemId, 160);
      if (!sampled) continue;

      const parentPosAtNow = getBodyStateInSystemRoot(sampled.parentId, ctx.simTimeSec, systemId).r;
      const pts: THREE.Vector3[] = [];
      for (const p of sampled.points) {
        pts.push(
          physicsToScene(
            [parentPosAtNow[0] + p[0], parentPosAtNow[1] + p[1], parentPosAtNow[2] + p[2]],
            ctx
          )
        );
      }
      const orbitGeom = new THREE.BufferGeometry().setFromPoints(pts);
      const orbitMat = new THREE.LineBasicMaterial({
        color: new THREE.Color(isDark ? body.colorDark : body.colorLight),
        transparent: true,
        opacity: isDark ? 0.42 : 0.55,
      });
      const orbitLine = new THREE.Line(orbitGeom, orbitMat);
      orbitLine.frustumCulled = false;
      this.dynamicGroup.add(orbitLine);

      // Phase 1.5 §2.3: In Earth–Moon mode, always render Moon's AN & DN nodes so learners can align planes!
      if (systemId === 'earth_moon' && id === 'moon' && sampled.ascendingNode && sampled.descendingNode) {
        const anScene = physicsToScene(sampled.ascendingNode, ctx);
        const dnScene = physicsToScene(sampled.descendingNode, ctx);

        const nodeLineGeom = new THREE.BufferGeometry().setFromPoints([anScene, dnScene]);
        const nodeLineMat = new THREE.LineDashedMaterial({
          color: palette.nodeLine,
          dashSize: 1.4,
          gapSize: 0.9,
          transparent: true,
          opacity: 0.45,
        });
        const nodeLine = new THREE.Line(nodeLineGeom, nodeLineMat);
        nodeLine.computeLineDistances();
        this.dynamicGroup.add(nodeLine);

        const nodeScale = Math.max(0.55, Math.min(2.2, camera.position.length() * 0.015));
        const anMesh = new THREE.Mesh(
          this.sharedNodeGeom,
          new THREE.MeshBasicMaterial({ color: palette.nodeLine })
        );
        anMesh.position.copy(anScene);
        anMesh.scale.setScalar(nodeScale);
        this.dynamicGroup.add(anMesh);

        const dnMesh = new THREE.Mesh(
          this.sharedNodeGeom,
          new THREE.MeshBasicMaterial({ color: palette.nodeLine })
        );
        dnMesh.position.copy(dnScene);
        dnMesh.scale.setScalar(nodeScale);
        this.dynamicGroup.add(dnMesh);

        if (overlays.labels) {
          const anTag = createTag('Moon AN', '#e879f9', labelBg, labelBorder);
          anTag.position.copy(anScene).add(new THREE.Vector3(0, nodeScale * 1.9, 0));
          this.dynamicGroup.add(anTag);

          const dnTag = createTag('Moon DN', '#e879f9', labelBg, labelBorder);
          dnTag.position.copy(dnScene).add(new THREE.Vector3(0, nodeScale * 1.9, 0));
          this.dynamicGroup.add(dnTag);
        }
      }
    }

    // 2. Render every non-focus celestial body + SOI spheres (including SOI sphere around focused child body!)
    for (const id of bodies) {
      const body = getBody(id);
      const posRoot = getBodyStateInSystemRoot(id, ctx.simTimeSec, systemId).r;
      const posScene = physicsToScene(posRoot, ctx);

      if (id !== ctx.focusBodyId) {
        const physicalRadiusUnits = body.radius / ctx.metersPerUnit;
        // Ensure distant planets remain visible & legible in Solar System overview
        const minVisualRadius =
          systemId === 'solar_system' && ctx.focusBodyId === 'sun'
            ? id === 'jupiter'
              ? 3.2
              : 1.85
            : systemId === 'earth_moon' && id === 'moon'
              ? Math.max(physicalRadiusUnits, 0.55)
              : Math.max(physicalRadiusUnits, 0.35);
        const displayRadius = Math.max(physicalRadiusUnits, minVisualRadius);

        const mat = new THREE.MeshStandardMaterial({
          color: new THREE.Color(isDark ? body.colorDark : body.colorLight),
          emissive: id === 'sun' ? new THREE.Color(0xf59e0b) : new THREE.Color(0x000000),
          emissiveIntensity: id === 'sun' ? 0.9 : 0,
          roughness: 0.72,
          metalness: 0.05,
        });
        const mesh = new THREE.Mesh(this.sharedSphereGeom, mat);
        mesh.position.copy(posScene);
        mesh.scale.setScalar(displayRadius);
        if (ecliptic && id !== 'sun') {
          mesh.rotation.x = body.obliquityRad;
        }
        this.dynamicGroup.add(mesh);

        if (overlays.labels) {
          const tag = createTag(body.name, labelText, labelBg, labelBorder);
          tag.position.copy(posScene).add(new THREE.Vector3(0, displayRadius * 1.45 + 0.4, 0));
          this.dynamicGroup.add(tag);
        }
      }

      // Translucent SOI sphere + equatorial SOI ring for child bodies with finite SOI
      if (overlays.soiSpheres && Number.isFinite(body.soiRadius) && id !== rootId) {
        const soiUnits = body.soiRadius / ctx.metersPerUnit;
        // Don't draw tiny sub-pixel SOI or gigantic 1000-unit SOI when focused on another tiny planet
        if (soiUnits >= 0.35 && soiUnits <= 2200) {
          const soiColor = new THREE.Color(isDark ? '#38bdf8' : '#0284c7');
          const soiMat = new THREE.MeshBasicMaterial({
            color: soiColor,
            transparent: true,
            opacity: isDark ? 0.085 : 0.07,
            depthWrite: false,
            side: THREE.DoubleSide,
          });
          const soiMesh = new THREE.Mesh(this.sharedSoiGeom, soiMat);
          soiMesh.position.copy(posScene);
          soiMesh.scale.setScalar(soiUnits);
          this.dynamicGroup.add(soiMesh);

          // Crisp equatorial SOI boundary ring
          const ringPts: THREE.Vector3[] = [];
          const segs = 72;
          for (let i = 0; i <= segs; i++) {
            const ang = (i / segs) * Math.PI * 2;
            ringPts.push(
              new THREE.Vector3(
                posScene.x + Math.cos(ang) * soiUnits,
                posScene.y,
                posScene.z + Math.sin(ang) * soiUnits
              )
            );
          }
          const ringGeom = new THREE.BufferGeometry().setFromPoints(ringPts);
          const ringMat = new THREE.LineBasicMaterial({
            color: soiColor,
            transparent: true,
            opacity: isDark ? 0.38 : 0.45,
          });
          const ringLine = new THREE.Line(ringGeom, ringMat);
          ringLine.frustumCulled = false;
          this.dynamicGroup.add(ringLine);
        }
      }
    }

    // 3. Render SOI Entry / Exit markers and encounter ghost rings (shows where target body WILL BE at encounter!)
    const markerScale = Math.max(0.28, Math.min(4.2, camera.position.length() * 0.014));
    for (const ev of view.soiEvents) {
      const evPos = localBodyPosToScene(ev.r, ev.bodyId, ev.epochSec, ctx);
      const isEnter = ev.kind === 'soi_enter';
      const evColor = isEnter ? 0x10b981 : 0xf59e0b;

      const marker = new THREE.Mesh(
        this.sharedNodeGeom,
        new THREE.MeshBasicMaterial({ color: evColor })
      );
      marker.position.copy(evPos);
      marker.scale.setScalar(markerScale);
      this.dynamicGroup.add(marker);

      if (overlays.labels) {
        const toBodyId = (ev.metadata?.toBody as BodyId | undefined) ?? ev.bodyId;
        const fromBodyId = (ev.metadata?.fromBody as BodyId | undefined) ?? ev.bodyId;
        const text = isEnter
          ? `SOI In: ${CELESTIAL_BODIES[toBodyId].name}`
          : `SOI Out: ${CELESTIAL_BODIES[fromBodyId].name}`;
        const tag = createTag(text, isEnter ? '#34d399' : '#fbbf24', labelBg, labelBorder);
        tag.position.copy(evPos).add(new THREE.Vector3(0, markerScale * 1.9, 0));
        this.dynamicGroup.add(tag);
      }

      // Draw faint ghost ring of target body's SOI at the encounter epoch when viewing from root body!
      if (isEnter && ctx.focusBodyId === rootId) {
        const targetId = (ev.metadata?.toBody as BodyId | undefined) ?? ev.bodyId;
        const targetBody = getBody(targetId);
        const encBodyRoot = getBodyStateInSystemRoot(targetId, ev.epochSec, systemId).r;
        const encPosScene = physicsToScene(encBodyRoot, ctx);
        const soiUnits = Math.max(1.2, targetBody.soiRadius / ctx.metersPerUnit);

        const ghostPts: THREE.Vector3[] = [];
        for (let i = 0; i <= 48; i++) {
          const ang = (i / 48) * Math.PI * 2;
          ghostPts.push(
            new THREE.Vector3(
              encPosScene.x + Math.cos(ang) * soiUnits,
              encPosScene.y,
              encPosScene.z + Math.sin(ang) * soiUnits
            )
          );
        }
        const gGeom = new THREE.BufferGeometry().setFromPoints(ghostPts);
        const gMat = new THREE.LineDashedMaterial({
          color: 0x10b981,
          dashSize: Math.max(0.4, soiUnits * 0.14),
          gapSize: Math.max(0.25, soiUnits * 0.1),
          transparent: true,
          opacity: 0.55,
        });
        const gLine = new THREE.Line(gGeom, gMat);
        gLine.computeLineDistances();
        gLine.frustumCulled = false;
        this.dynamicGroup.add(gLine);

        // Small ghost dot at encounter body center
        const ghostCenter = new THREE.Mesh(
          this.sharedSphereGeom,
          new THREE.MeshBasicMaterial({
            color: 0x10b981,
            transparent: true,
            opacity: 0.45,
          })
        );
        ghostCenter.position.copy(encPosScene);
        ghostCenter.scale.setScalar(
          Math.max(
            targetBody.radius / ctx.metersPerUnit,
            systemId === 'solar_system' ? 1.4 : 0.45
          )
        );
        this.dynamicGroup.add(ghostCenter);
      }
    }
  }

  dispose(): void {
    this.clearDynamic();
    this.sharedSphereGeom.dispose();
    this.sharedSoiGeom.dispose();
    this.sharedNodeGeom.dispose();
  }
}
