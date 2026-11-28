import * as THREE from 'three';
import { CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import type { CelestialBody } from '../../physics/types';
import type { CoeHighlightKey, DerivedSimulationView, OverlayVisibilityConfig } from '../../state/types';
import type { SceneScaleContext } from '../scale';
import { physicsDirToScene, physicsToScene } from '../scale';
import { screenConstantScale, worldUnitsPerPixel } from '../screenScale';
import type { SceneThemePalette } from '../themePalette';
import { getOrbitalFrameBasis } from '../../physics/kepler/coe';
import { add, cross, normalize, scale } from '../../physics/math/vec3';

function makeLabel(text: string, className: string): CSS2DObject {
  const el = document.createElement('div');
  el.className = `scene-label ${className}`;
  el.textContent = text;
  const obj = new CSS2DObject(el);
  obj.visible = false;
  return obj;
}

function buildArcPoints(
  axisA: THREE.Vector3,
  axisB: THREE.Vector3,
  angleRad: number,
  radius: number,
  segments = 40
): THREE.Vector3[] {
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= segments; i++) {
    const theta = (i / segments) * angleRad;
    pts.push(
      axisA
        .clone()
        .multiplyScalar(Math.cos(theta) * radius)
        .addScaledVector(axisB, Math.sin(theta) * radius)
    );
  }
  return pts;
}

function createArrowMesh(color: number): {
  group: THREE.Group;
  line: THREE.Line;
  cone: THREE.Mesh;
  lineMat: THREE.LineBasicMaterial;
  coneMat: THREE.MeshBasicMaterial;
  lastLen: number;
} {
  const group = new THREE.Group();
  const lineMat = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.9 });
  const line = new THREE.Line(new THREE.BufferGeometry(), lineMat);
  const coneMat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.95 });
  const cone = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.18, 12), coneMat);
  group.add(line, cone);
  return { group, line, cone, lineMat, coneMat, lastLen: 0 };
}

function updateArrow(
  arrow: ReturnType<typeof createArrowMesh>,
  origin: THREE.Vector3,
  vec: THREE.Vector3,
  color: number,
  opacity: number
): void {
  const len = vec.length();
  arrow.lastLen = len;
  if (len < 1e-4) {
    arrow.group.visible = false;
    return;
  }
  arrow.group.visible = true;
  arrow.lineMat.color.setHex(color);
  arrow.lineMat.opacity = opacity;
  arrow.coneMat.color.setHex(color);
  arrow.coneMat.opacity = opacity;

  const dir = vec.clone().normalize();
  const tip = origin.clone().add(vec);
  arrow.line.geometry.dispose();
  arrow.line.geometry = new THREE.BufferGeometry().setFromPoints([origin, tip]);

  arrow.cone.position.copy(tip);
  arrow.cone.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
}

function createMarkerDot(color: number, radius = 0.06): THREE.Mesh {
  return new THREE.Mesh(
    new THREE.SphereGeometry(radius, 16, 12),
    new THREE.MeshBasicMaterial({ color })
  );
}

/**
 * Renders all FR-3 3D geometric teaching overlays with Hover/Active Spotlight support:
 * - Equatorial Reference Plane & polar grid
 * - Orbital Plane translucent fill
 * - Vernal Equinox (Υ) reference ray
 * - Line of Nodes (AN / DN)
 * - Line of Apsides (Pe / Ap) + Semi-Major Axis spotlight
 * - Angle Arcs for i, Ω, ω, ν
 * - Physical Vectors: r, v, h, e
 * - Impact Marker
 */
export class GeometricOverlays {
  readonly group = new THREE.Group();

  // Equatorial reference plane
  private readonly eqGroup = new THREE.Group();
  private readonly eqPolarGrid: THREE.PolarGridHelper;
  private readonly eqDisc: THREE.Mesh;
  private readonly eqDiscMat: THREE.MeshBasicMaterial;

  // Orbital plane translucent fill
  private readonly orbPlaneMesh: THREE.Mesh;
  private readonly orbPlaneMat: THREE.MeshBasicMaterial;

  // Reference & geometric lines
  private readonly vernalArrow = createArrowMesh(0xfacc15);
  private readonly nodeLine: THREE.Line;
  private readonly nodeLineMat: THREE.LineDashedMaterial;
  private readonly apsidesLine: THREE.Line;
  private readonly apsidesLineMat: THREE.LineDashedMaterial;
  private readonly semiMajorLine: THREE.Line;
  private readonly semiMajorMat: THREE.LineBasicMaterial;

  // Angle arcs
  private readonly arcI: THREE.Line;
  private readonly arcIMat: THREE.LineBasicMaterial;
  private readonly arcRaan: THREE.Line;
  private readonly arcRaanMat: THREE.LineBasicMaterial;
  private readonly arcArgp: THREE.Line;
  private readonly arcArgpMat: THREE.LineBasicMaterial;
  private readonly arcNu: THREE.Line;
  private readonly arcNuMat: THREE.LineBasicMaterial;

  // Physical vectors
  private readonly vecRArrow = createArrowMesh(0x60a5fa);
  private readonly vecVArrow = createArrowMesh(0x34d399);
  private readonly vecHArrow = createArrowMesh(0xf472b6);
  private readonly vecEArrow = createArrowMesh(0xf97316);

  // Markers
  private readonly peMarker: THREE.Mesh;
  private readonly apMarker: THREE.Mesh;
  private readonly anMarker: THREE.Mesh;
  private readonly dnMarker: THREE.Mesh;
  private readonly impactMarker: THREE.Mesh;

  // CSS2D Labels
  private readonly labelVernal = makeLabel('Υ (0°)', 'label-vernal');
  private readonly labelPe = makeLabel('Pe', 'label-apside');
  private readonly labelAp = makeLabel('Ap', 'label-apside');
  private readonly labelAn = makeLabel('AN', 'label-node');
  private readonly labelDn = makeLabel('DN', 'label-node');
  private readonly labelImpact = makeLabel('Impact', 'label-impact');
  private readonly labelArcI = makeLabel('i', 'label-arc');
  private readonly labelArcRaan = makeLabel('Ω', 'label-arc');
  private readonly labelArcArgp = makeLabel('ω', 'label-arc');
  private readonly labelArcNu = makeLabel('ν', 'label-arc');

  constructor() {
    // Equatorial plane (XZ in Three.js = XY in BCI)
    this.eqPolarGrid = new THREE.PolarGridHelper(1, 12, 5, 72, 0x334155, 0x1e293b);
    this.eqDiscMat = new THREE.MeshBasicMaterial({
      color: 0x1e293b,
      transparent: true,
      opacity: 0.14,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.eqDisc = new THREE.Mesh(new THREE.CircleGeometry(1, 72), this.eqDiscMat);
    this.eqDisc.rotation.x = -Math.PI / 2;
    this.eqGroup.add(this.eqDisc, this.eqPolarGrid);
    this.group.add(this.eqGroup);

    // Orbital plane translucent fill
    this.orbPlaneMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.08,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.orbPlaneMesh = new THREE.Mesh(new THREE.BufferGeometry(), this.orbPlaneMat);
    this.group.add(this.orbPlaneMesh);

    // Lines
    this.group.add(this.vernalArrow.group);

    this.nodeLineMat = new THREE.LineDashedMaterial({
      color: 0xc084fc,
      dashSize: 0.15,
      gapSize: 0.1,
      transparent: true,
      opacity: 0.85,
    });
    this.nodeLine = new THREE.Line(new THREE.BufferGeometry(), this.nodeLineMat);
    this.group.add(this.nodeLine);

    this.apsidesLineMat = new THREE.LineDashedMaterial({
      color: 0xfb923c,
      dashSize: 0.15,
      gapSize: 0.1,
      transparent: true,
      opacity: 0.85,
    });
    this.apsidesLine = new THREE.Line(new THREE.BufferGeometry(), this.apsidesLineMat);
    this.group.add(this.apsidesLine);

    this.semiMajorMat = new THREE.LineBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.95,
    });
    this.semiMajorLine = new THREE.Line(new THREE.BufferGeometry(), this.semiMajorMat);
    this.group.add(this.semiMajorLine);

    // Angle Arcs
    this.arcIMat = new THREE.LineBasicMaterial({ color: 0xf472b6, transparent: true, opacity: 0.9 });
    this.arcI = new THREE.Line(new THREE.BufferGeometry(), this.arcIMat);
    this.arcRaanMat = new THREE.LineBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0.9 });
    this.arcRaan = new THREE.Line(new THREE.BufferGeometry(), this.arcRaanMat);
    this.arcArgpMat = new THREE.LineBasicMaterial({ color: 0xfb923c, transparent: true, opacity: 0.9 });
    this.arcArgp = new THREE.Line(new THREE.BufferGeometry(), this.arcArgpMat);
    this.arcNuMat = new THREE.LineBasicMaterial({ color: 0x34d399, transparent: true, opacity: 0.9 });
    this.arcNu = new THREE.Line(new THREE.BufferGeometry(), this.arcNuMat);
    this.group.add(this.arcI, this.arcRaan, this.arcArgp, this.arcNu);

    // Vectors
    this.group.add(
      this.vecRArrow.group,
      this.vecVArrow.group,
      this.vecHArrow.group,
      this.vecEArrow.group
    );

    // Markers
    this.peMarker = createMarkerDot(0xfb923c, 0.065);
    this.apMarker = createMarkerDot(0xfb923c, 0.065);
    this.anMarker = createMarkerDot(0xc084fc, 0.06);
    this.dnMarker = createMarkerDot(0xc084fc, 0.055);
    this.impactMarker = createMarkerDot(0xf43f5e, 0.085);
    this.group.add(this.peMarker, this.apMarker, this.anMarker, this.dnMarker, this.impactMarker);

    // Labels
    this.group.add(
      this.labelVernal,
      this.labelPe,
      this.labelAp,
      this.labelAn,
      this.labelDn,
      this.labelImpact,
      this.labelArcI,
      this.labelArcRaan,
      this.labelArcArgp,
      this.labelArcNu
    );
  }

  update(
    view: DerivedSimulationView,
    body: CelestialBody,
    ctx: SceneScaleContext,
    overlays: OverlayVisibilityConfig,
    spotlight: CoeHighlightKey | null,
    palette: SceneThemePalette
  ): void {
    const coe = view.elements;
    const invS = 1 / ctx.metersPerUnit;
    const isOpen = coe.eccentricity >= 1 - 1e-6;
    const refScale = Math.max(
      2.2,
      Math.min(18, (coe.apoapsisRadius ?? Math.max(coe.periapsisRadius * 4, coe.currentRadius * 1.4)) * invS)
    );

    const { pHat, qHat, wHat, nHat } = getOrbitalFrameBasis(coe);
    const pScene = physicsDirToScene(pHat).normalize();
    const qScene = physicsDirToScene(qHat).normalize();
    const wScene = physicsDirToScene(wHat).normalize();
    const nScene = physicsDirToScene(nHat).normalize();
    const xScene = new THREE.Vector3(1, 0, 0); // Vernal Equinox (+X_BCI)
    const yEqScene = new THREE.Vector3(0, 0, -1); // +Y_BCI
    const origin = new THREE.Vector3(0, 0, 0);

    const showLabels = overlays.labels;

    // 1. Equatorial Reference Plane (spotlighted on i or raan)
    const eqSpotlight = spotlight === 'i' || spotlight === 'raan';
    this.eqGroup.visible = overlays.equatorialPlane || eqSpotlight;
    const eqRadius = Math.max(2.4, refScale * 1.18);
    this.eqGroup.scale.setScalar(eqRadius);
    this.eqDiscMat.color.setHex(palette.equatorialFill);
    this.eqDiscMat.opacity = eqSpotlight ? 0.24 : 0.11;

    // 2. Orbital Plane translucent fill (closed orbits only; spotlighted on i, argp, a)
    const orbSpotlight = spotlight === 'i' || spotlight === 'argp' || spotlight === 'a';
    this.orbPlaneMesh.visible = !isOpen && (overlays.orbitalPlane || orbSpotlight);
    if (this.orbPlaneMesh.visible) {
      const sampleCount = view.activeSegment.samples.length / 7;
      const verts: number[] = [];
      const tmp = new THREE.Vector3();
      const prev = new THREE.Vector3();
      for (let i = 0; i < sampleCount; i++) {
        const off = i * 7;
        physicsToScene(
          [
            view.activeSegment.samples[off + 1]!,
            view.activeSegment.samples[off + 2]!,
            view.activeSegment.samples[off + 3]!,
          ],
          ctx,
          tmp
        );
        if (i > 0) {
          verts.push(0, 0, 0, prev.x, prev.y, prev.z, tmp.x, tmp.y, tmp.z);
        }
        prev.copy(tmp);
      }
      this.orbPlaneMesh.geometry.dispose();
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
      this.orbPlaneMesh.geometry = g;
      this.orbPlaneMat.color.setHex(palette.orbitalPlaneFill);
      this.orbPlaneMat.opacity = orbSpotlight ? 0.19 : 0.075;
    }

    // 3. Vernal Equinox Reference Ray (+X_BCI)
    const vernalSpot = spotlight === 'raan';
    const showVernal = overlays.vernalEquinox || vernalSpot;
    if (showVernal) {
      const len = eqRadius * 0.94;
      updateArrow(this.vernalArrow, origin, xScene.clone().multiplyScalar(len), palette.vernalEquinox, vernalSpot ? 1 : 0.78);
      this.labelVernal.position.copy(xScene).multiplyScalar(len + 0.22);
      this.labelVernal.visible = showLabels || vernalSpot;
    } else {
      this.vernalArrow.group.visible = false;
      this.labelVernal.visible = false;
    }

    // 4. Line of Nodes (AN / DN) — hidden if equatorial
    const anEv = view.activeSegment.events.find((e) => e.kind === 'asc_node');
    const dnEv = view.activeSegment.events.find((e) => e.kind === 'desc_node');
    const nodeSpot = spotlight === 'raan' || spotlight === 'i' || spotlight === 'argp';
    const showNodes = !coe.degenerate.isEquatorial && (overlays.lineOfNodes || nodeSpot);

    if (showNodes && (anEv || dnEv)) {
      const anPos = anEv
        ? physicsToScene(anEv.r, ctx)
        : nScene.clone().multiplyScalar(refScale * 0.9);
      const dnPos = dnEv
        ? physicsToScene(dnEv.r, ctx)
        : nScene.clone().multiplyScalar(-refScale * 0.9);
      this.nodeLine.visible = true;
      this.nodeLineMat.color.setHex(palette.nodeLine);
      this.nodeLineMat.opacity = nodeSpot ? 1 : 0.72;
      this.nodeLine.geometry.dispose();
      this.nodeLine.geometry = new THREE.BufferGeometry().setFromPoints([dnPos, anPos]);
      this.nodeLine.computeLineDistances();

      this.anMarker.visible = Boolean(anEv);
      if (anEv) {
        this.anMarker.position.copy(anPos);
        (this.anMarker.material as THREE.MeshBasicMaterial).color.setHex(palette.nodeLine);
        this.labelAn.position.copy(anPos).add(new THREE.Vector3(0, 0.2, 0));
        this.labelAn.visible = showLabels || nodeSpot;
      } else {
        this.labelAn.visible = false;
      }

      this.dnMarker.visible = Boolean(dnEv);
      if (dnEv) {
        this.dnMarker.position.copy(dnPos);
        (this.dnMarker.material as THREE.MeshBasicMaterial).color.setHex(palette.nodeLine);
        this.labelDn.position.copy(dnPos).add(new THREE.Vector3(0, -0.22, 0));
        this.labelDn.visible = showLabels;
      } else {
        this.labelDn.visible = false;
      }
    } else {
      this.nodeLine.visible = false;
      this.anMarker.visible = false;
      this.dnMarker.visible = false;
      this.labelAn.visible = false;
      this.labelDn.visible = false;
    }

    // 5. Line of Apsides (Pe / Ap) + Semi-Major Axis highlight
    const peEv = view.activeSegment.events.find((e) => e.kind === 'periapsis');
    const apEv = view.activeSegment.events.find((e) => e.kind === 'apoapsis');
    const apsidesSpot = spotlight === 'a' || spotlight === 'e' || spotlight === 'argp' || spotlight === 'nu';
    const showApsides = !coe.degenerate.isCircular && (overlays.lineOfApsides || apsidesSpot);

    if (showApsides && peEv) {
      const pePos = physicsToScene(peEv.r, ctx);
      this.peMarker.visible = true;
      this.peMarker.position.copy(pePos);
      (this.peMarker.material as THREE.MeshBasicMaterial).color.setHex(palette.apsidesLine);
      const peAltKm = Math.round((coe.periapsisRadius - body.radius) / 1000);
      this.labelPe.element.textContent = `Pe ${peAltKm.toLocaleString()} km`;
      this.labelPe.position.copy(pePos).add(new THREE.Vector3(0, 0.22, 0));
      this.labelPe.visible = showLabels || apsidesSpot;

      if (apEv && coe.apoapsisRadius !== null) {
        const apPos = physicsToScene(apEv.r, ctx);
        this.apMarker.visible = true;
        this.apMarker.position.copy(apPos);
        (this.apMarker.material as THREE.MeshBasicMaterial).color.setHex(palette.apsidesLine);
        const apAltKm = Math.round((coe.apoapsisRadius - body.radius) / 1000);
        this.labelAp.element.textContent = `Ap ${apAltKm.toLocaleString()} km`;
        this.labelAp.position.copy(apPos).add(new THREE.Vector3(0, 0.22, 0));
        this.labelAp.visible = showLabels || apsidesSpot;

        this.apsidesLine.visible = true;
        this.apsidesLineMat.color.setHex(palette.apsidesLine);
        this.apsidesLineMat.opacity = apsidesSpot ? 0.95 : 0.6;
        this.apsidesLine.geometry.dispose();
        this.apsidesLine.geometry = new THREE.BufferGeometry().setFromPoints([pePos, apPos]);
        this.apsidesLine.computeLineDistances();

        // Spotlight Semi-Major Axis (center of ellipse to Apoapsis) when hovering 'a'
        if (spotlight === 'a') {
          const centerPos = pePos.clone().add(apPos).multiplyScalar(0.5);
          this.semiMajorLine.visible = true;
          this.semiMajorMat.color.setHex(palette.activeOrbit);
          this.semiMajorLine.geometry.dispose();
          this.semiMajorLine.geometry = new THREE.BufferGeometry().setFromPoints([centerPos, apPos]);
        } else {
          this.semiMajorLine.visible = false;
        }
      } else {
        this.apMarker.visible = false;
        this.labelAp.visible = false;
        this.apsidesLine.visible = true;
        this.apsidesLineMat.color.setHex(palette.apsidesLine);
        this.apsidesLine.geometry.dispose();
        this.apsidesLine.geometry = new THREE.BufferGeometry().setFromPoints([origin, pePos]);
        this.apsidesLine.computeLineDistances();
        this.semiMajorLine.visible = false;
      }
    } else {
      this.peMarker.visible = false;
      this.apMarker.visible = false;
      this.apsidesLine.visible = false;
      this.semiMajorLine.visible = false;
      this.labelPe.visible = false;
      this.labelAp.visible = false;
    }

    // 6. Impact Marker
    const impactEv = view.activeSegment.events.find((e) => e.kind === 'impact');
    if (impactEv) {
      const impPos = physicsToScene(impactEv.r, ctx);
      this.impactMarker.visible = true;
      this.impactMarker.position.copy(impPos);
      (this.impactMarker.material as THREE.MeshBasicMaterial).color.setHex(palette.impactColor);
      this.labelImpact.position.copy(impPos).add(new THREE.Vector3(0, 0.22, 0));
      this.labelImpact.visible = true;
    } else {
      this.impactMarker.visible = false;
      this.labelImpact.visible = false;
    }

    // 7. Pedagogical Angle Arcs (i, Ω, ω, ν)
    const arcBaseR = Math.max(1.22, Math.min(refScale * 0.42, (coe.periapsisRadius * invS) * 0.78));

    // Inclination arc (i): drawn in plane perpendicular to Line of Nodes, from Equatorial to Orbital plane
    const showArcI = !coe.degenerate.isEquatorial && (overlays.angleArcs || spotlight === 'i');
    if (showArcI) {
      const eqPerpBci = cross([0, 0, 1], nHat); // in equatorial plane, +90 deg from AN
      const eqPerpScene = physicsDirToScene(normalize(eqPerpBci)).normalize();
      const upScene = new THREE.Vector3(0, 1, 0);
      const rI = arcBaseR * 1.12;
      const pts = buildArcPoints(eqPerpScene, upScene, coe.inclination, rI, 32);
      this.arcI.visible = true;
      this.arcIMat.color.setHex(palette.arcI);
      this.arcIMat.opacity = spotlight === 'i' ? 1 : 0.72;
      this.arcI.geometry.dispose();
      this.arcI.geometry = new THREE.BufferGeometry().setFromPoints(pts);

      const mid = pts[Math.floor(pts.length / 2)]!;
      this.labelArcI.position.copy(mid).multiplyScalar(1.12);
      this.labelArcI.visible = showLabels || spotlight === 'i';
    } else {
      this.arcI.visible = false;
      this.labelArcI.visible = false;
    }

    // RAAN arc (Ω): in equatorial plane from Vernal Equinox (+X) to Ascending Node (nHat)
    const showArcRaan =
      !coe.degenerate.isEquatorial && coe.raan > 0.02 && (overlays.angleArcs || spotlight === 'raan');
    if (showArcRaan) {
      const rO = arcBaseR * 1.25;
      const pts = buildArcPoints(xScene, yEqScene, coe.raan, rO, 48);
      this.arcRaan.visible = true;
      this.arcRaanMat.color.setHex(palette.arcRaan);
      this.arcRaanMat.opacity = spotlight === 'raan' ? 1 : 0.72;
      this.arcRaan.geometry.dispose();
      this.arcRaan.geometry = new THREE.BufferGeometry().setFromPoints(pts);

      const mid = pts[Math.floor(pts.length / 2)]!;
      this.labelArcRaan.position.copy(mid).multiplyScalar(1.12);
      this.labelArcRaan.visible = showLabels || spotlight === 'raan';
    } else {
      this.arcRaan.visible = false;
      this.labelArcRaan.visible = false;
    }

    // Argument of Periapsis arc (ω): in orbital plane from Ascending Node to Periapsis
    const showArcArgp =
      !coe.degenerate.isCircular &&
      !coe.degenerate.isEquatorial &&
      coe.argPeriapsis > 0.02 &&
      (overlays.angleArcs || spotlight === 'argp');
    if (showArcArgp) {
      const mHatBci = cross(wHat, nHat);
      const mScene = physicsDirToScene(normalize(mHatBci)).normalize();
      const rW = arcBaseR * 0.96;
      const pts = buildArcPoints(nScene, mScene, coe.argPeriapsis, rW, 48);
      this.arcArgp.visible = true;
      this.arcArgpMat.color.setHex(palette.arcArgp);
      this.arcArgpMat.opacity = spotlight === 'argp' ? 1 : 0.72;
      this.arcArgp.geometry.dispose();
      this.arcArgp.geometry = new THREE.BufferGeometry().setFromPoints(pts);

      const mid = pts[Math.floor(pts.length / 2)]!;
      this.labelArcArgp.position.copy(mid).multiplyScalar(1.13);
      this.labelArcArgp.visible = showLabels || spotlight === 'argp';
    } else {
      this.arcArgp.visible = false;
      this.labelArcArgp.visible = false;
    }

    // True Anomaly arc (ν): in orbital plane from Periapsis (pHat) to Spacecraft
    const showArcNu =
      !coe.degenerate.isCircular &&
      Math.abs(coe.trueAnomaly) > 0.02 &&
      (overlays.angleArcs || spotlight === 'nu');
    if (showArcNu) {
      const rNu = arcBaseR * 0.8;
      const pts = buildArcPoints(pScene, qScene, coe.trueAnomaly, rNu, 48);
      this.arcNu.visible = true;
      this.arcNuMat.color.setHex(palette.arcNu);
      this.arcNuMat.opacity = spotlight === 'nu' ? 1 : 0.75;
      this.arcNu.geometry.dispose();
      this.arcNu.geometry = new THREE.BufferGeometry().setFromPoints(pts);

      const mid = pts[Math.floor(pts.length / 2)]!;
      this.labelArcNu.position.copy(mid).multiplyScalar(1.15);
      this.labelArcNu.visible = showLabels || spotlight === 'nu';
    } else {
      this.arcNu.visible = false;
      this.labelArcNu.visible = false;
    }

    // 8. Physical Vectors: Position r, Velocity v, Angular Momentum h, Eccentricity e
    const scScenePos = physicsToScene(view.currentState.r, ctx);
    const showRV = overlays.vectorsRV || spotlight === 'nu';
    if (showRV) {
      updateArrow(this.vecRArrow, origin, scScenePos, palette.vecR, spotlight === 'nu' ? 0.95 : 0.65);

      const vDir = physicsDirToScene(normalize(view.currentState.v)).normalize();
      const vLen = Math.max(0.45, Math.min(2.2, (coe.currentSpeed / 7500) * 0.85));
      updateArrow(this.vecVArrow, scScenePos, vDir.multiplyScalar(vLen), palette.vecV, 0.95);
    } else {
      this.vecRArrow.group.visible = false;
      this.vecVArrow.group.visible = false;
    }

    const showH = overlays.vectorsHE || spotlight === 'i';
    if (showH) {
      const hLen = Math.max(1.6, refScale * 0.55);
      updateArrow(this.vecHArrow, origin, wScene.clone().multiplyScalar(hLen), palette.vecH, spotlight === 'i' ? 1 : 0.8);
    } else {
      this.vecHArrow.group.visible = false;
    }

    const showE = !coe.degenerate.isCircular && (overlays.vectorsHE || spotlight === 'e');
    if (showE) {
      const eLen = Math.max(1.25, Math.min(refScale * 0.85, 1.2 + coe.eccentricity * 1.4));
      const eDir = physicsDirToScene(normalize(add(coe.eccentricityVec, scale(pHat, 1e-12)))).normalize();
      updateArrow(this.vecEArrow, origin, eDir.multiplyScalar(eLen), palette.vecE, spotlight === 'e' ? 1 : 0.85);
    } else {
      this.vecEArrow.group.visible = false;
    }
  }

  /**
   * Maintains screen-constant pixel sizes for Pe/Ap/AN/DN/Impact dots, vector arrowheads,
   * and snug pixel-constant vertical offsets for their CSS2D badges across all zoom levels.
   */
  updateCameraScale(camera: THREE.Camera, viewportHeightPx = 720): void {
    const scaleDot = (
      mesh: THREE.Mesh,
      baseRadius: number,
      targetPx: number,
      label?: CSS2DObject,
      labelSign = 1
    ) => {
      if (!mesh.visible) return;
      mesh.scale.setScalar(
        screenConstantScale(mesh.position, camera, viewportHeightPx, targetPx, baseRadius)
      );
      if (label && label.visible) {
        const upPx = worldUnitsPerPixel(mesh.position, camera, viewportHeightPx) * 15 * labelSign;
        label.position.set(mesh.position.x, mesh.position.y + upPx, mesh.position.z);
      }
    };

    scaleDot(this.peMarker, 0.065, 5.5, this.labelPe, 1);
    scaleDot(this.apMarker, 0.065, 5.5, this.labelAp, 1);
    scaleDot(this.anMarker, 0.06, 5.0, this.labelAn, 1);
    scaleDot(this.dnMarker, 0.055, 5.0, this.labelDn, -1);
    scaleDot(this.impactMarker, 0.085, 6.5, this.labelImpact, 1);

    for (const arrow of [
      this.vernalArrow,
      this.vecRArrow,
      this.vecVArrow,
      this.vecHArrow,
      this.vecEArrow,
    ]) {
      if (!arrow.group.visible || arrow.lastLen < 1e-4) continue;
      // Target 4.8 px cone radius (~15.5 px cone height), capped cleanly at 35% of shaft length
      const desiredScale = screenConstantScale(
        arrow.cone.position,
        camera,
        viewportHeightPx,
        4.8,
        0.055
      );
      const maxScaleForShaft = (arrow.lastLen * 0.35) / 0.18;
      arrow.cone.scale.setScalar(Math.min(desiredScale, maxScaleForShaft));
    }
  }

  dispose(): void {
    this.eqDisc.geometry.dispose();
    this.eqDiscMat.dispose();
    this.orbPlaneMesh.geometry.dispose();
    this.orbPlaneMat.dispose();
    this.nodeLine.geometry.dispose();
    this.nodeLineMat.dispose();
    this.apsidesLine.geometry.dispose();
    this.apsidesLineMat.dispose();
    this.semiMajorLine.geometry.dispose();
    this.semiMajorMat.dispose();
    this.arcI.geometry.dispose();
    this.arcIMat.dispose();
    this.arcRaan.geometry.dispose();
    this.arcRaanMat.dispose();
    this.arcArgp.geometry.dispose();
    this.arcArgpMat.dispose();
    this.arcNu.geometry.dispose();
    this.arcNuMat.dispose();
    for (const a of [this.vernalArrow, this.vecRArrow, this.vecVArrow, this.vecHArrow, this.vecEArrow]) {
      a.line.geometry.dispose();
      a.lineMat.dispose();
      a.cone.geometry.dispose();
      a.coneMat.dispose();
    }
    for (const m of [this.peMarker, this.apMarker, this.anMarker, this.dnMarker, this.impactMarker]) {
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
    }
  }
}
