import * as THREE from 'three';

const DEG_TO_RAD = Math.PI / 180;
const MIN_CAMERA_DIST = 1e-4;
const MIN_SCALE = 1e-5;

/**
 * Computes exact Three.js world units per CSS screen pixel at a 3D world position
 * for a PerspectiveCamera, so symbolic 3D markers maintain constant apparent size
 * on screen regardless of zoom distance (from meters-scale RPO to Solar System scale).
 */
export function worldUnitsPerPixel(
  worldPos: THREE.Vector3,
  camera: THREE.Camera,
  viewportHeightPx: number
): number {
  const safeHeight = Math.max(1, viewportHeightPx);
  const dist = Math.max(MIN_CAMERA_DIST, camera.position.distanceTo(worldPos));
  const fovDeg =
    camera instanceof THREE.PerspectiveCamera && Number.isFinite(camera.fov)
      ? camera.fov
      : 45;
  const visibleHeightAtPos = 2 * dist * Math.tan((fovDeg * DEG_TO_RAD) * 0.5);
  return visibleHeightAtPos / safeHeight;
}

/**
 * Computes the uniform Three.js mesh scale required so a marker mesh with geometry
 * radius/extent `meshBaseSize` renders at `targetPx` CSS pixels on screen at `worldPos`.
 */
export function screenConstantScale(
  worldPos: THREE.Vector3,
  camera: THREE.Camera,
  viewportHeightPx: number,
  targetPx: number,
  meshBaseSize = 1
): number {
  const safeBase = Math.max(1e-6, meshBaseSize);
  const unitsPerPx = worldUnitsPerPixel(worldPos, camera, viewportHeightPx);
  return Math.max(MIN_SCALE, (targetPx * unitsPerPx) / safeBase);
}
