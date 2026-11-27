import type { Vec3 } from '../types';

export const VEC3_ZERO: Vec3 = [0, 0, 0];
export const VEC3_X: Vec3 = [1, 0, 0];
export const VEC3_Y: Vec3 = [0, 1, 0];
export const VEC3_Z: Vec3 = [0, 0, 1];

export function add(a: Vec3, b: Vec3): Vec3 {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

export function sub(a: Vec3, b: Vec3): Vec3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

export function scale(a: Vec3, s: number): Vec3 {
  return [a[0] * s, a[1] * s, a[2] * s];
}

export function addScaled(a: Vec3, b: Vec3, s: number): Vec3 {
  return [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
}

export function dot(a: Vec3, b: Vec3): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

export function cross(a: Vec3, b: Vec3): Vec3 {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

export function normSq(a: Vec3): number {
  return a[0] * a[0] + a[1] * a[1] + a[2] * a[2];
}

export function norm(a: Vec3): number {
  return Math.hypot(a[0], a[1], a[2]);
}

export function distance(a: Vec3, b: Vec3): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

export function normalize(a: Vec3): Vec3 {
  const n = norm(a);
  if (n === 0 || !Number.isFinite(n)) {
    return [0, 0, 0];
  }
  return [a[0] / n, a[1] / n, a[2] / n];
}

export function angleBetween(a: Vec3, b: Vec3): number {
  const na = norm(a);
  const nb = norm(b);
  if (na === 0 || nb === 0) return 0;
  const cosTheta = Math.max(-1, Math.min(1, dot(a, b) / (na * nb)));
  return Math.acos(cosTheta);
}

/** Rotate vector around +Z axis by angle theta (radians, right-handed). */
export function rotateZ(v: Vec3, theta: number): Vec3 {
  const c = Math.cos(theta);
  const s = Math.sin(theta);
  return [v[0] * c - v[1] * s, v[0] * s + v[1] * c, v[2]];
}

/** Rotate vector around +X axis by angle theta (radians, right-handed). */
export function rotateX(v: Vec3, theta: number): Vec3 {
  const c = Math.cos(theta);
  const s = Math.sin(theta);
  return [v[0], v[1] * c - v[2] * s, v[1] * s + v[2] * c];
}

export function isFiniteVec3(v: Vec3): boolean {
  return Number.isFinite(v[0]) && Number.isFinite(v[1]) && Number.isFinite(v[2]);
}

export function wrapAngle2Pi(angleRad: number): number {
  const twoPi = 2 * Math.PI;
  let wrapped = angleRad % twoPi;
  if (wrapped < 0) wrapped += twoPi;
  // Snap tiny floating-point jitter near 0 / 2*pi cleanly to 0 so angles never flicker between 0.0° and 360.0°
  if (wrapped < 1e-11 || wrapped >= twoPi - 1e-11) {
    return 0;
  }
  return wrapped;
}

export function wrapAnglePi(angleRad: number): number {
  const w = wrapAngle2Pi(angleRad);
  return w > Math.PI ? w - 2 * Math.PI : w;
}
