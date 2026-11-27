import type { StateVector, Vec3 } from '../types';
import { add, cross, dot, norm, normalize, scale, VEC3_Z } from '../math/vec3';
import { assertFiniteState, assertFiniteVec3, PhysicsIntegrityError } from '../validation/sanitize';

export interface VnbBasis {
  /** Prograde unit vector: along instantaneous velocity (v / |v|) */
  readonly prograde: Vec3;
  /** Normal unit vector: along orbital angular momentum ((r x v) / |r x v|) */
  readonly normal: Vec3;
  /** Radial Out (Binormal) unit vector: in-plane, strictly orthogonal to Prograde & Normal (v_hat x n_hat) */
  readonly radialOut: Vec3;
}

/**
 * Constructs the right-handed orthogonal VNB (KSP convention) maneuver basis
 * at a given Cartesian state vector (r, v) in BCI frame.
 * Fallback for purely rectilinear trajectories (r || v) uses inertial +Z to form normal.
 */
export function computeVnbBasis(state: StateVector): VnbBasis {
  assertFiniteState(state, 'computeVnbBasis.state');
  const vMag = norm(state.v);
  if (vMag < 1e-9) {
    throw new PhysicsIntegrityError('Cannot construct VNB basis with zero velocity');
  }

  const prograde = scale(state.v, 1 / vMag);
  const hVec = cross(state.r, state.v);
  const hMag = norm(hVec);

  let normal: Vec3;
  if (hMag > 1e-9) {
    normal = scale(hVec, 1 / hMag);
  } else {
    // Rectilinear fallback: orthogonalize against inertial +Z (or +Y if parallel to +Z)
    const fallbackRef: Vec3 = Math.abs(dot(prograde, VEC3_Z)) < 0.9 ? VEC3_Z : [0, 1, 0];
    normal = normalize(cross(prograde, fallbackRef));
  }

  // Strictly orthogonal in-plane outward binormal: v_hat x n_hat
  const radialOut = normalize(cross(prograde, normal));

  return { prograde, normal, radialOut };
}

/**
 * Converts a delta-v vector expressed in local VNB [prograde, normal, radialOut] (m/s)
 * into BCI Cartesian delta-v (m/s).
 */
export function vnbToBci(dvVnb: Vec3, state: StateVector): Vec3 {
  assertFiniteVec3(dvVnb, 'dvVnb');
  const { prograde, normal, radialOut } = computeVnbBasis(state);
  return [
    dvVnb[0] * prograde[0] + dvVnb[1] * normal[0] + dvVnb[2] * radialOut[0],
    dvVnb[0] * prograde[1] + dvVnb[1] * normal[1] + dvVnb[2] * radialOut[1],
    dvVnb[0] * prograde[2] + dvVnb[1] * normal[2] + dvVnb[2] * radialOut[2],
  ];
}

/**
 * Projects a BCI Cartesian delta-v vector (m/s) into local VNB [prograde, normal, radialOut] (m/s).
 */
export function bciToVnb(dvBci: Vec3, state: StateVector): Vec3 {
  assertFiniteVec3(dvBci, 'dvBci');
  const { prograde, normal, radialOut } = computeVnbBasis(state);
  return [dot(dvBci, prograde), dot(dvBci, normal), dot(dvBci, radialOut)];
}

/**
 * Applies an instantaneous impulsive burn dvVnb ([prograde, normal, radialOut] in m/s)
 * at the given state vector, returning the immediate post-burn StateVector.
 */
export function applyImpulsiveBurn(state: StateVector, dvVnb: Vec3): StateVector {
  const dvBci = vnbToBci(dvVnb, state);
  return assertFiniteState(
    {
      epochSec: state.epochSec,
      bodyId: state.bodyId,
      r: [...state.r] as [number, number, number],
      v: add(state.v, dvBci),
    },
    'applyImpulsiveBurn.result'
  );
}
