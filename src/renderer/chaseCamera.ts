import * as THREE from 'three';

export interface ChaseOccluder {
  readonly center: THREE.Vector3;
  readonly radius: number;
}

export interface OrbitalChaseBasis {
  /** Unit tangent along orbital motion, strictly perpendicular to radialOut. */
  readonly alongTrack: THREE.Vector3;
  /** Unit zenith vector pointing radially outward from the central body through the spacecraft. */
  readonly radialOut: THREE.Vector3;
  /** Unit orbital plane normal (radialOut × alongTrack). */
  readonly crossTrack: THREE.Vector3;
}

const DEFAULT_MARGIN_FACTOR = 1.07;

/**
 * Builds an orthonormal right-handed orbital basis (alongTrack, radialOut, crossTrack)
 * at the spacecraft's current scene position relative to its primary body center.
 */
export function computeOrbitalChaseBasis(
  scPos: THREE.Vector3,
  scVelDir: THREE.Vector3,
  bodyCenter: THREE.Vector3
): OrbitalChaseBasis {
  const radialOut = scPos.clone().sub(bodyCenter);
  if (radialOut.lengthSq() < 1e-10) {
    radialOut.set(0, 1, 0);
  } else {
    radialOut.normalize();
  }

  // Project velocity tangent perpendicular to radialOut
  const alongTrack = scVelDir.clone().addScaledVector(radialOut, -scVelDir.dot(radialOut));
  if (alongTrack.lengthSq() < 1e-8) {
    // Purely radial trajectory fallback: pick any axis orthogonal to radialOut
    const ref = Math.abs(radialOut.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
    alongTrack.crossVectors(ref, radialOut).normalize();
  } else {
    alongTrack.normalize();
  }

  const crossTrack = new THREE.Vector3().crossVectors(radialOut, alongTrack).normalize();
  return { alongTrack, radialOut, crossTrack };
}

/**
 * Computes an ideal trailing, radially-outward, slightly out-of-plane Chase offset
 * expressed in the local orbital basis (x = alongTrack, y = radialOut, z = crossTrack).
 *
 * Because y > 0 (radially outward away from the planet), the default Chase camera always
 * looks past the spacecraft toward the curved planet horizon and is never occluded by the body.
 */
export function computeIdealChaseLocalOffset(
  scPos: THREE.Vector3,
  bodyCenter: THREE.Vector3,
  bodyRadius: number,
  fallbackScaleDist: number
): THREE.Vector3 {
  const rFromBody = scPos.distanceTo(bodyCenter);
  const altitude = Math.max(0.02, rFromBody - bodyRadius);
  const maxByScale = Math.max(0.45, fallbackScaleDist * 0.14);
  const adaptiveDist = Math.max(bodyRadius * 0.42, altitude * 0.58);
  const chaseDist = Math.max(0.32, Math.min(maxByScale, adaptiveDist));

  // Trailing behind (-0.72), radially outward above the horizon (+0.58), slight side angle (+0.36)
  return new THREE.Vector3(-0.72, 0.58, 0.36).normalize().multiplyScalar(chaseDist);
}

/**
 * Converts a Chase offset stored in local orbital basis (alongTrack, radialOut, crossTrack)
 * into a world-space camera position around scPos.
 */
export function localChaseOffsetToWorld(
  scPos: THREE.Vector3,
  basis: OrbitalChaseBasis,
  localOffset: THREE.Vector3,
  target = new THREE.Vector3()
): THREE.Vector3 {
  return target
    .copy(scPos)
    .addScaledVector(basis.alongTrack, localOffset.x)
    .addScaledVector(basis.radialOut, localOffset.y)
    .addScaledVector(basis.crossTrack, localOffset.z);
}

/**
 * Projects a world-space camera position relative to scPos back into the local orbital basis.
 */
export function worldCamToLocalChaseOffset(
  camPos: THREE.Vector3,
  scPos: THREE.Vector3,
  basis: OrbitalChaseBasis,
  target = new THREE.Vector3()
): THREE.Vector3 {
  const rel = camPos.clone().sub(scPos);
  return target.set(
    rel.dot(basis.alongTrack),
    rel.dot(basis.radialOut),
    rel.dot(basis.crossTrack)
  );
}

/**
 * Returns true if the sphere (center, radius) either contains camPos or intersects
 * the open line-of-sight segment between camPos and scPos.
 */
export function isLineOfSightOccluded(
  camPos: THREE.Vector3,
  scPos: THREE.Vector3,
  bodyCenter: THREE.Vector3,
  bodyRadius: number
): boolean {
  if (camPos.distanceTo(bodyCenter) < bodyRadius) return true;
  const seg = camPos.clone().sub(scPos);
  const lenSq = seg.lengthSq();
  if (lenSq < 1e-12) return false;
  const toBody = bodyCenter.clone().sub(scPos);
  const t = Math.max(0, Math.min(1, toBody.dot(seg) / lenSq));
  if (t <= 1e-6) return false; // spacecraft itself is closest point
  const closest = scPos.clone().addScaledVector(seg, t);
  return closest.distanceTo(bodyCenter) < bodyRadius;
}

/**
 * Resolves camera-inside-planet collisions AND planet line-of-sight occlusion in a single
 * closed-form spherical geometry pass, preserving the camera's distance from the spacecraft
 * and its viewing azimuth around the radial axis.
 *
 * Geometry:
 * For a spacecraft at radius r > safeR from bodyCenter and camera at distance d from scPos
 * along unit direction uHat:
 *  - Camera outside safeR requires:  rHat · uHat >= (safeR² - r² - d²) / (2 r d)
 *  - Unobstructed LOS chord (when d > sqrt(r² - safeR²)) requires:
 *                                    rHat · uHat >= -sqrt(r² - safeR²) / r
 * Both bounds meet C¹-smoothly at the tangent horizon d = sqrt(r² - safeR²).
 */
export function resolvePlanetOcclusion(
  camPos: THREE.Vector3,
  scPos: THREE.Vector3,
  occluders: readonly ChaseOccluder[],
  fallbackNormal?: THREE.Vector3,
  marginFactor = DEFAULT_MARGIN_FACTOR
): THREE.Vector3 {
  const out = camPos.clone();

  for (const occ of occluders) {
    if (occ.radius <= 0) continue;
    const safeR = occ.radius * marginFactor;
    const rVec = scPos.clone().sub(occ.center);
    const r = rVec.length();
    const uVec = out.clone().sub(scPos);
    const d = uVec.length();
    if (d < 1e-6) continue;

    const rHat = r > 1e-6 ? rVec.divideScalar(r) : new THREE.Vector3(0, 1, 0);

    // Edge case: spacecraft is at or below the body surface (e.g., sub-orbital impact)
    if (r <= safeR) {
      const camFromBody = out.clone().sub(occ.center);
      if (camFromBody.length() < safeR) {
        if (camFromBody.lengthSq() < 1e-8) {
          camFromBody.copy(rHat);
        } else {
          camFromBody.normalize();
        }
        out.copy(occ.center).addScaledVector(camFromBody, safeR + 0.05);
      }
      continue;
    }

    const uHat = uVec.divideScalar(d);
    const currentCos = uHat.dot(rHat);

    // 1. Minimum cosine to keep camera outside safeR sphere
    const minCosCam = (safeR * safeR - r * r - d * d) / (2 * r * d);

    // 2. Minimum cosine to keep the line-of-sight chord clear of the safeR sphere
    const dTan = Math.sqrt(Math.max(0, r * r - safeR * safeR));
    const minCosLos = d > dTan ? -dTan / r : -1;

    // Small angular clearance buffer (+0.03) so the planet limb never grazes the spacecraft
    const requiredCos = Math.min(0.985, Math.max(minCosCam, minCosLos) + 0.03);

    if (currentCos < requiredCos) {
      const uPerp = uHat.clone().addScaledVector(rHat, -currentCos);
      if (uPerp.lengthSq() < 1e-8) {
        // Camera was collinear with -rHat (dead behind the planet): swing cleanly along orbital normal
        if (fallbackNormal) {
          uPerp.copy(fallbackNormal).addScaledVector(rHat, -fallbackNormal.dot(rHat));
        }
        if (uPerp.lengthSq() < 1e-8) {
          const ref = Math.abs(rHat.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
          uPerp.crossVectors(ref, rHat);
        }
      }
      uPerp.normalize();

      const sinNew = Math.sqrt(Math.max(0, 1 - requiredCos * requiredCos));
      const uNew = rHat
        .clone()
        .multiplyScalar(requiredCos)
        .addScaledVector(uPerp, sinNew)
        .normalize();
      out.copy(scPos).addScaledVector(uNew, d);
    }
  }

  return out;
}
