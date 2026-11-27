import * as THREE from 'three';
import type { BodyId, Vec3 } from '../physics/types';
import { getBody } from '../physics/constants/bodies';

export interface SceneScaleContext {
  readonly metersPerUnit: number;
  readonly originMeters: Vec3;
}

/**
 * Creates a body-relative scale context (1 scene unit = body.radius) so LEO (~1.05) to
 * Moon (~60.3) remain cleanly within IEEE-754 Float32 GPU precision with zero jitter.
 */
export function createScaleContext(bodyId: BodyId, originMeters: Vec3 = [0, 0, 0]): SceneScaleContext {
  const body = getBody(bodyId);
  return {
    metersPerUnit: body.radius,
    originMeters,
  };
}

/**
 * Right-handed transform from Physics BCI/ECI (X=Vernal Equinox, Z=North Pole)
 * to Three.js Scene Space (X=Right, Y=Up/North Pole, Z=-Y_BCI).
 * Determinant = +1: prograde counterclockwise orbits viewed from North Pole stay counterclockwise.
 */
export function physicsToScene(v: Vec3, ctx: SceneScaleContext, target = new THREE.Vector3()): THREE.Vector3 {
  const invS = 1 / ctx.metersPerUnit;
  const dx = v[0] - ctx.originMeters[0];
  const dy = v[1] - ctx.originMeters[1];
  const dz = v[2] - ctx.originMeters[2];
  return target.set(dx * invS, dz * invS, -dy * invS);
}

/**
 * Right-handed direction transform (no origin shift, optional unit scaling).
 */
export function physicsDirToScene(v: Vec3, target = new THREE.Vector3()): THREE.Vector3 {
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
