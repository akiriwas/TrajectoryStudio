import * as THREE from 'three';
import type { BodyId, BodySystemId, Vec3 } from '../physics/types';
import { CELESTIAL_BODIES, getBody } from '../physics/constants/bodies';
import {
  getBodyStateInSystemRoot,
  getSystemRootBody,
  isEclipticSystem,
} from '../physics/ephemeris/analytical';
import { equatorialToEcliptic } from '../physics/frames/transforms';
import { CR3BP_EARTH_MOON } from '../physics/frames/corotating';
import { add, rotateZ } from '../physics/math/vec3';

export interface SceneScaleContext {
  readonly metersPerUnit: number;
  readonly originMeters: Vec3;
  readonly systemId: BodySystemId;
  readonly focusBodyId: BodyId;
  readonly simTimeSec: number;
  readonly cameraFrame: 'inertial' | 'corotating';
}

/** Scale for Heliocentric Solar System overview: 1 scene unit = 2e9 m (1 AU ≈ 74.8 units, Jupiter ≈ 389 units). */
export const SOLAR_OVERVIEW_METERS_PER_UNIT = 2e9;

/**
 * Creates a body-relative scale context (1 scene unit = body.radius) for single-body views.
 */
export function createScaleContext(
  bodyId: BodyId,
  originMeters: Vec3 = [0, 0, 0]
): SceneScaleContext {
  const body = getBody(bodyId);
  return {
    metersPerUnit: body.radius,
    originMeters,
    systemId: 'earth_only',
    focusBodyId: bodyId,
    simTimeSec: 0,
    cameraFrame: 'inertial',
  };
}

/**
 * Floating-origin scale context for multi-body systems (Phase 2 §5.1, R-03):
 * - Focusing on Sun in Solar System uses 2e9 m/unit with origin at Sun.
 * - Focusing on any planet or Moon shifts the floating origin directly to that body's exact
 *   Float64 position at simTimeSec and scales to 1 unit = focusBody.radius -> zero Float32 jitter!
 * - In Co-Rotating CR3BP mode, coordinates rotate by -omega_syn * t so Earth, Moon, and L1–L5 stay stationary!
 */
export function createSystemScaleContext(
  systemId: BodySystemId,
  focusBodyId: BodyId,
  simTimeSec: number,
  cameraFrame: 'inertial' | 'corotating' = 'inertial'
): SceneScaleContext {
  if (systemId === 'earth_only') {
    return {
      metersPerUnit: getBody(focusBodyId).radius,
      originMeters: [0, 0, 0],
      systemId,
      focusBodyId,
      simTimeSec,
      cameraFrame: 'inertial',
    };
  }

  if (systemId === 'solar_system' && focusBodyId === 'sun') {
    return {
      metersPerUnit: SOLAR_OVERVIEW_METERS_PER_UNIT,
      originMeters: [0, 0, 0],
      systemId,
      focusBodyId,
      simTimeSec,
      cameraFrame: 'inertial',
    };
  }

  // Co-Rotating Earth-Moon CR3BP frame: Earth stays at [0,0,0] (when focus='earth') and Moon stays fixed at +X = D!
  if (systemId === 'earth_moon_cr3bp' && cameraFrame === 'corotating') {
    const focusPosRot: Vec3 =
      focusBodyId === 'moon' ? [CR3BP_EARTH_MOON.distanceMeters, 0, 0] : [0, 0, 0];
    return {
      metersPerUnit: getBody(focusBodyId).radius,
      originMeters: focusPosRot,
      systemId,
      focusBodyId,
      simTimeSec,
      cameraFrame: 'corotating',
    };
  }

  const focusPos = getBodyStateInSystemRoot(focusBodyId, simTimeSec, systemId).r;
  return {
    metersPerUnit: getBody(focusBodyId).radius,
    originMeters: focusPos,
    systemId,
    focusBodyId,
    simTimeSec,
    cameraFrame: 'inertial',
  };
}

/**
 * Right-handed transform from Physics BCI/Ecliptic (X=Vernal Equinox, Z=North Pole)
 * to Three.js Scene Space (X=Right, Y=Up/North Pole, Z=-Y_BCI).
 * Determinant = +1: prograde counterclockwise orbits viewed from North Pole stay counterclockwise.
 */
export function physicsToScene(
  v: Vec3,
  ctx: SceneScaleContext,
  target = new THREE.Vector3()
): THREE.Vector3 {
  const invS = 1 / ctx.metersPerUnit;
  const dx = v[0] - ctx.originMeters[0];
  const dy = v[1] - ctx.originMeters[1];
  const dz = v[2] - ctx.originMeters[2];
  return target.set(dx * invS, dz * invS, -dy * invS);
}

/**
 * Maps a position vector `localPos` expressed in `bodyId`'s local BCI frame at `sampleEpochSec`
 * into the current floating-origin Three.js scene space.
 * - When focused on the system root (Earth or Sun), every segment renders in exact unbroken
 *   system-root inertial space.
 * - When focused on a child body (Moon, Mars, Jupiter, etc.), segments belonging to `focusBodyId`
 *   render directly in `focusBodyId`'s local frame around the origin for crystal-clear flyby inspection.
 */
export function localBodyPosToScene(
  localPos: Vec3,
  bodyId: BodyId,
  sampleEpochSec: number,
  ctx: SceneScaleContext,
  target = new THREE.Vector3()
): THREE.Vector3 {
  if (ctx.systemId === 'earth_only') {
    return physicsToScene(localPos, ctx, target);
  }

  // Co-Rotating Earth-Moon CR3BP: rotate Earth-centered position by -omega_syn * sampleEpochSec!
  // Because Earth-centered r_Moon(t) = (D cos(wt), D sin(wt), 0), rotating by -wt pins Earth at (0,0,0)
  // and Moon at (+D, 0, 0), making L1–L5 stationary and revealing Halo/Lyapunov/Tadpole loops cleanly!
  if (ctx.systemId === 'earth_moon_cr3bp' && ctx.cameraFrame === 'corotating') {
    const bodyRoot = getBodyStateInSystemRoot(bodyId, sampleEpochSec, ctx.systemId).r;
    const rEarthCentered = add(bodyRoot, localPos);
    const rRotEarthCentered = rotateZ(rEarthCentered, -CR3BP_EARTH_MOON.omegaSyn * sampleEpochSec);
    return physicsToScene(rRotEarthCentered, ctx, target);
  }

  const root = getSystemRootBody(ctx.systemId);
  const rOrient =
    isEclipticSystem(ctx.systemId) && bodyId !== root
      ? equatorialToEcliptic(localPos, CELESTIAL_BODIES[bodyId].obliquityRad)
      : localPos;

  // Child-body focus: render trajectories belonging to the focused child directly relative to it
  if (ctx.focusBodyId !== root && bodyId === ctx.focusBodyId) {
    const invS = 1 / ctx.metersPerUnit;
    return target.set(rOrient[0] * invS, rOrient[2] * invS, -rOrient[1] * invS);
  }

  const bodyRoot = getBodyStateInSystemRoot(bodyId, sampleEpochSec, ctx.systemId).r;
  const rRoot = add(bodyRoot, rOrient);
  return physicsToScene(rRoot, ctx, target);
}

/**
 * Maps a direction vector `localDir` expressed in `bodyId`'s local BCI frame into
 * Three.js scene space (applying Equatorial -> Ecliptic rotation in Solar System mode).
 */
export function localBodyDirToScene(
  localDir: Vec3,
  bodyId: BodyId,
  ctx: SceneScaleContext,
  target = new THREE.Vector3()
): THREE.Vector3 {
  const root = getSystemRootBody(ctx.systemId);
  const dOrient =
    isEclipticSystem(ctx.systemId) && bodyId !== root
      ? equatorialToEcliptic(localDir, CELESTIAL_BODIES[bodyId].obliquityRad)
      : localDir;
  return target.set(dOrient[0], dOrient[2], -dOrient[1]);
}

/**
 * Right-handed direction transform (no origin shift, optional unit scaling).
 */
export function physicsDirToScene(
  v: Vec3,
  target = new THREE.Vector3()
): THREE.Vector3 {
  return target.set(v[0], v[2], -v[1]);
}

/**
 * Inverse transform from Three.js Scene Space back to Physics BCI meters.
 */
export function sceneToPhysics(p: THREE.Vector3, ctx: SceneScaleContext): Vec3 {
  const s = ctx.metersPerUnit;
  return [
    p.x * s + ctx.originMeters[0],
    -p.z * s + ctx.originMeters[1],
    p.y * s + ctx.originMeters[2],
  ];
}
