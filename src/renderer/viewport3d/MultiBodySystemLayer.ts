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
import { computeLagrangePoints, CR3BP_EARTH_MOON } from '../../physics/frames/corotating';
import { primeMeridianAngle } from '../../physics/frames/transforms';
import { rotateZ } from '../../physics/math/vec3';
import {
  localBodyPosToScene,
  physicsToScene,
  type SceneScaleContext,
} from '../scale';
import { screenConstantScale, worldUnitsPerPixel } from '../screenScale';
import { drawMoonEquirectangularSurface } from '../lunarSurface';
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
  private readonly moonTextures: Partial<Record<'dark' | 'light', THREE.CanvasTexture>> = {};

  private getMoonTexture(theme: 'dark' | 'light'): THREE.CanvasTexture {
    const existing = this.moonTextures[theme];
    if (existing) return existing;
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 256;
    const ctx = canvas.getContext('2d')!;
    drawMoonEquirectangularSurface(ctx, 0, 0, 512, 256, theme);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.needsUpdate = true;
    this.moonTextures[theme] = tex;
    return tex;
  }
  private scaledMarkers: {
    mesh: THREE.Mesh;
    radiusPx: number;
    label?: CSS2DObject;
    labelOffsetPx: number;
    anchor: THREE.Vector3;
  }[] = [];

  constructor() {
    this.group.add(this.dynamicGroup);
  }

  private clearDynamic(): void {
    this.scaledMarkers = [];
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
    camera: THREE.Camera,
    viewportHeightPx = 720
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

        const anMesh = new THREE.Mesh(
          this.sharedNodeGeom,
          new THREE.MeshBasicMaterial({ color: palette.nodeLine })
        );
        anMesh.position.copy(anScene);
        this.dynamicGroup.add(anMesh);

        const dnMesh = new THREE.Mesh(
          this.sharedNodeGeom,
          new THREE.MeshBasicMaterial({ color: palette.nodeLine })
        );
        dnMesh.position.copy(dnScene);
        this.dynamicGroup.add(dnMesh);

        let anTag: CSS2DObject | undefined;
        let dnTag: CSS2DObject | undefined;
        if (overlays.labels) {
          anTag = createTag('Moon AN', '#e879f9', labelBg, labelBorder);
          anTag.position.copy(anScene);
          this.dynamicGroup.add(anTag);

          dnTag = createTag('Moon DN', '#e879f9', labelBg, labelBorder);
          dnTag.position.copy(dnScene);
          this.dynamicGroup.add(dnTag);
        }
        this.scaledMarkers.push(
          { mesh: anMesh, radiusPx: 7.8, label: anTag, labelOffsetPx: 18, anchor: anScene.clone() },
          { mesh: dnMesh, radiusPx: 7.8, label: dnTag, labelOffsetPx: 18, anchor: dnScene.clone() }
        );
      }
    }

    // 2. Render every non-focus celestial body + SOI spheres (including SOI sphere around focused child body!)
    for (const id of bodies) {
      const body = getBody(id);
      const posRootRaw = getBodyStateInSystemRoot(id, ctx.simTimeSec, systemId).r;
      const posRoot =
        systemId === 'earth_moon_cr3bp' && ctx.cameraFrame === 'corotating'
          ? rotateZ(posRootRaw, -CR3BP_EARTH_MOON.omegaSyn * ctx.simTimeSec)
          : posRootRaw;
      const posScene = physicsToScene(posRoot, ctx);

      if (id !== ctx.focusBodyId) {
        const physicalRadiusUnits = body.radius / ctx.metersPerUnit;
        // Ensure distant planets remain visible & legible in Solar System overview
        const minVisualRadius =
          systemId === 'solar_system' && ctx.focusBodyId === 'sun'
            ? id === 'jupiter'
              ? 3.2
              : 1.85
            : (systemId === 'earth_moon' || systemId === 'earth_moon_cr3bp') && id === 'moon'
              ? Math.max(physicalRadiusUnits, 0.72)
              : Math.max(physicalRadiusUnits, 0.35);
        const displayRadius = Math.max(physicalRadiusUnits, minVisualRadius);

        const isMoon = id === 'moon';
        const mat = new THREE.MeshStandardMaterial({
          color: isMoon ? new THREE.Color(0xffffff) : new THREE.Color(isDark ? body.colorDark : body.colorLight),
          map: isMoon ? this.getMoonTexture(theme) : null,
          emissive: id === 'sun' ? new THREE.Color(0xf59e0b) : new THREE.Color(0x000000),
          emissiveIntensity: id === 'sun' ? 0.9 : 0,
          roughness: isMoon ? 0.94 : 0.72,
          metalness: isMoon ? 0.02 : 0.05,
        });
        const mesh = new THREE.Mesh(this.sharedSphereGeom, mat);
        mesh.position.copy(posScene);
        mesh.scale.setScalar(displayRadius);
        if (ecliptic && id !== 'sun') {
          mesh.rotation.x = body.obliquityRad;
        }
        if (isMoon) {
          mesh.rotation.y = primeMeridianAngle(body, ctx.simTimeSec);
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
    for (const ev of view.soiEvents) {
      const evPos = localBodyPosToScene(ev.r, ev.bodyId, ev.epochSec, ctx);
      const isEnter = ev.kind === 'soi_enter';
      const evColor = isEnter ? 0x10b981 : 0xf59e0b;

      const marker = new THREE.Mesh(
        this.sharedNodeGeom,
        new THREE.MeshBasicMaterial({ color: evColor })
      );
      marker.position.copy(evPos);
      this.dynamicGroup.add(marker);

      let evTag: CSS2DObject | undefined;
      if (overlays.labels) {
        const toBodyId = (ev.metadata?.toBody as BodyId | undefined) ?? ev.bodyId;
        const fromBodyId = (ev.metadata?.fromBody as BodyId | undefined) ?? ev.bodyId;
        const text = isEnter
          ? `SOI In: ${CELESTIAL_BODIES[toBodyId].name}`
          : `SOI Out: ${CELESTIAL_BODIES[fromBodyId].name}`;
        evTag = createTag(text, isEnter ? '#34d399' : '#fbbf24', labelBg, labelBorder);
        evTag.position.copy(evPos);
        this.dynamicGroup.add(evTag);
      }
      this.scaledMarkers.push({
        mesh: marker,
        radiusPx: 7.8,
        label: evTag,
        labelOffsetPx: 18,
        anchor: evPos.clone(),
      });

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

    // 4. Render Analytical Lagrange Points L1–L5 & Earth–Moon Synodic Axis in CR3BP mode (M4c)
    if (systemId === 'earth_moon_cr3bp' && overlays.lagrangePoints) {
      const sys = CR3BP_EARTH_MOON;
      const lPoints = computeLagrangePoints(sys);
      const xEarthBary = -sys.muStar * sys.distanceMeters;
      const theta = ctx.cameraFrame === 'corotating' ? 0 : sys.omegaSyn * ctx.simTimeSec;

      // Subtle Earth-Moon synodic axis line (through L3 - Earth - L1 - Moon - L2)
      const l3 = lPoints.find((p) => p.id === 'L3')!;
      const l2 = lPoints.find((p) => p.id === 'L2')!;
      const toEarthCenteredScene = (posBaryRot: readonly [number, number, number]) => {
        const relEarthRot: [number, number, number] = [
          posBaryRot[0] - xEarthBary,
          posBaryRot[1],
          posBaryRot[2],
        ];
        const oriented = theta === 0 ? relEarthRot : rotateZ(relEarthRot, theta);
        return physicsToScene(oriented, ctx);
      };

      const synLineGeom = new THREE.BufferGeometry().setFromPoints([
        toEarthCenteredScene(l3.posRotMeters),
        toEarthCenteredScene(l2.posRotMeters),
      ]);
      const synLineMat = new THREE.LineDashedMaterial({
        color: isDark ? 0x64748b : 0x94a3b8,
        dashSize: 1.5,
        gapSize: 1.0,
        transparent: true,
        opacity: 0.45,
      });
      const synLine = new THREE.Line(synLineGeom, synLineMat);
      synLine.computeLineDistances();
      this.dynamicGroup.add(synLine);

      // Equilateral triangle guides for L4 and L5
      const earthScene = toEarthCenteredScene([xEarthBary, 0, 0]);
      const moonScene = toEarthCenteredScene([(1 - sys.muStar) * sys.distanceMeters, 0, 0]);
      for (const lp of lPoints) {
        const lpScene = toEarthCenteredScene(lp.posRotMeters);
        const isStable = lp.stability === 'stable';
        const colorHex = isStable ? 0x10b981 : 0xf59e0b;
        const textHex = isStable ? '#34d399' : '#fbbf24';

        const mesh = new THREE.Mesh(
          this.sharedNodeGeom,
          new THREE.MeshBasicMaterial({ color: colorHex })
        );
        mesh.position.copy(lpScene);
        this.dynamicGroup.add(mesh);

        if (isStable) {
          const triGeom = new THREE.BufferGeometry().setFromPoints([
            earthScene,
            lpScene,
            moonScene,
          ]);
          const triMat = new THREE.LineDashedMaterial({
            color: 0x10b981,
            dashSize: 1.2,
            gapSize: 1.0,
            transparent: true,
            opacity: 0.25,
          });
          const triLine = new THREE.Line(triGeom, triMat);
          triLine.computeLineDistances();
          this.dynamicGroup.add(triLine);
        }

        let lpTag: CSS2DObject | undefined;
        if (overlays.labels) {
          lpTag = createTag(lp.label, textHex, labelBg, labelBorder);
          lpTag.position.copy(lpScene);
          this.dynamicGroup.add(lpTag);
        }
        this.scaledMarkers.push({
          mesh,
          radiusPx: 8.5,
          label: lpTag,
          labelOffsetPx: 20,
          anchor: lpScene.clone(),
        });
      }
    }

    this.updateCameraScale(camera, viewportHeightPx);
  }

  updateCameraScale(camera: THREE.Camera, viewportHeightPx = 720): void {
    if (!this.group.visible) return;
    for (const item of this.scaledMarkers) {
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
    this.moonTextures.dark?.dispose();
    this.moonTextures.light?.dispose();
    this.sharedSphereGeom.dispose();
    this.sharedSoiGeom.dispose();
    this.sharedNodeGeom.dispose();
  }
}
