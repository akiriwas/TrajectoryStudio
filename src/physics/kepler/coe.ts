import type {
  BodyId,
  CoeBuildInput,
  ConicType,
  EditableCoeField,
  NominalAngles,
  OrbitalElements,
  StateVector,
  Vec3,
} from '../types';
import { add, cross, dot, norm, scale, sub, wrapAngle2Pi, wrapAnglePi } from '../math/vec3';
import {
  assertFiniteNumber,
  assertFiniteState,
  assertPositiveNumber,
  PhysicsIntegrityError,
} from '../validation/sanitize';

export const CIRCULAR_EPS = 1e-7;
export const EQUATORIAL_EPS = 1e-7;
export const PARABOLIC_EPS = 1e-6;

/** Maximum asymptote true anomaly for a conic: pi for e <= 1, arccos(-1/e) for e > 1. */
export function hyperbolicAsymptoteAngle(eccentricity: number): number {
  if (eccentricity <= 1) return Math.PI;
  return Math.acos(-1 / eccentricity);
}

/**
 * Computes safe open-orbit render horizon radius (Phase 1.5 §2.2.4):
 * r_max = min(soiRadius, max(25 * bodyRadius, 6 * currentRadius))
 */
export function computeHyperbolicRenderHorizon(
  bodyRadius: number,
  soiRadius: number,
  currentRadius: number
): number {
  const base = Math.max(25 * bodyRadius, 6 * currentRadius);
  return Number.isFinite(soiRadius) ? Math.min(soiRadius, base) : base;
}

/**
 * Clamps true anomaly safely inside the valid branch when e approaches or exceeds 1.0
 * (prevents division-by-zero / negative radius near nu = +/- pi when dragging e -> 1+).
 */
export function clampTrueAnomalyForConic(
  trueAnomalyRad: number,
  eccentricity: number,
  periapsisRadius: number,
  rMax: number
): { trueAnomaly: number; wasClamped: boolean } {
  if (eccentricity < 1 - PARABOLIC_EPS) {
    return { trueAnomaly: wrapAngle2Pi(trueAnomalyRad), wasClamped: false };
  }

  const nuSigned = wrapAnglePi(trueAnomalyRad);
  const nuAsymptote = hyperbolicAsymptoteAngle(eccentricity);
  let maxNu = 0.85 * nuAsymptote;

  // Also ensure r(nu) <= 0.9 * rMax so the spacecraft stays inside the visible render horizon
  const p = periapsisRadius * (1 + eccentricity);
  const safeR = Math.max(periapsisRadius * 1.05, 0.9 * rMax);
  const cosNuHorizon = (p / safeR - 1) / eccentricity;
  if (cosNuHorizon > -1 && cosNuHorizon < 1) {
    const nuHorizon = Math.acos(cosNuHorizon);
    maxNu = Math.min(maxNu, nuHorizon);
  }

  if (Math.abs(nuSigned) > maxNu) {
    const sign = nuSigned >= 0 ? 1 : -1;
    return { trueAnomaly: sign * maxNu, wasClamped: true };
  }
  return { trueAnomaly: nuSigned, wasClamped: false };
}

/**
 * Converts a canonical SI Cartesian StateVector (r, v) in BCI frame to Classical Orbital Elements.
 * Handles circular (e < 1e-7), equatorial (i < 1e-7 or pi - i < 1e-7), parabolic (|e-1| < 1e-6),
 * and hyperbolic (e > 1, a < 0) orbits cleanly with zero NaNs.
 */
export function stateVectorToElements(
  state: StateVector,
  mu: number,
  nominalAngles?: NominalAngles
): OrbitalElements {
  assertFiniteState(state, 'stateVectorToElements.state');
  assertPositiveNumber(mu, 'mu');

  const rVec = state.r;
  const vVec = state.v;
  const rMag = norm(rVec);
  const vMag = norm(vVec);

  const hVec = cross(rVec, vVec);
  const hMag = norm(hVec);
  if (hMag < 1e-9) {
    throw new PhysicsIntegrityError('Rectilinear trajectory with zero angular momentum');
  }

  // Node vector n = K x h = (-hy, hx, 0)
  const nVec: Vec3 = [-hVec[1], hVec[0], 0];
  const nMag = norm(nVec);

  // Eccentricity vector: e = ((v^2 - mu/r)*r - (r.v)*v) / mu
  const rvDot = dot(rVec, vVec);
  const eVec = scale(sub(scale(rVec, vMag * vMag - mu / rMag), scale(vVec, rvDot)), 1 / mu);
  const eMag = norm(eVec);

  const specificEnergy = 0.5 * vMag * vMag - mu / rMag;
  const p = (hMag * hMag) / mu;

  const isCircular = eMag < CIRCULAR_EPS;
  const isParabolic = Math.abs(eMag - 1) < PARABOLIC_EPS;
  const isHyperbolic = eMag >= 1 + PARABOLIC_EPS;

  let conicType: ConicType;
  if (isCircular) conicType = 'circular';
  else if (isParabolic) conicType = 'parabolic';
  else if (isHyperbolic) conicType = 'hyperbolic';
  else conicType = 'elliptic';

  const semiMajorAxis = isParabolic ? Number.POSITIVE_INFINITY : -mu / (2 * specificEnergy);
  const periapsisRadius = p / (1 + eMag);
  const apoapsisRadius = !isParabolic && !isHyperbolic ? p / (1 - eMag) : null;
  const periodSec =
    !isParabolic && !isHyperbolic && semiMajorAxis > 0
      ? 2 * Math.PI * Math.sqrt((semiMajorAxis * semiMajorAxis * semiMajorAxis) / mu)
      : null;
  const vInfinity = isHyperbolic && semiMajorAxis < 0 ? Math.sqrt(-mu / semiMajorAxis) : null;

  // Inclination [0, pi] via atan2 for full 53-bit precision near i = 0 and pi
  const inclination = Math.atan2(nMag, hVec[2]);
  const isEquatorial =
    inclination < EQUATORIAL_EPS || Math.abs(Math.PI - inclination) < EQUATORIAL_EPS;
  const isRetrogradeEquatorial = Math.abs(Math.PI - inclination) < EQUATORIAL_EPS;

  const nomRaan = wrapAngle2Pi(nominalAngles?.raan ?? 0);
  const nomArgp = wrapAngle2Pi(nominalAngles?.argPeriapsis ?? 0);

  const hHat = scale(hVec, 1 / hMag);

  // RAAN (Omega) via atan2
  let raan: number;
  if (!isEquatorial && nMag > 1e-12) {
    raan = wrapAngle2Pi(Math.atan2(nVec[1], nVec[0]));
  } else {
    raan = nomRaan;
  }

  // Argument of Periapsis (omega) via atan2 in orbital plane
  let argPeriapsis: number;
  if (!isCircular && !isEquatorial && nMag > 1e-12) {
    const nHat = scale(nVec, 1 / nMag);
    const mHat = cross(hHat, nHat);
    argPeriapsis = wrapAngle2Pi(Math.atan2(dot(eVec, mHat), dot(eVec, nHat)));
  } else if (!isCircular && isEquatorial) {
    // Equatorial eccentric: preserve exact physical orientation of periapsis via longitude of periapsis
    const lonPeriapsis = wrapAngle2Pi(Math.atan2(eVec[1], eVec[0]));
    argPeriapsis = isRetrogradeEquatorial
      ? wrapAngle2Pi(raan - lonPeriapsis)
      : wrapAngle2Pi(lonPeriapsis - raan);
  } else {
    argPeriapsis = nomArgp;
  }

  // True Anomaly (nu) via atan2 in orbital plane
  let trueAnomaly: number;
  if (!isCircular) {
    const pHat = scale(eVec, 1 / eMag);
    const qHat = cross(hHat, pHat);
    const nuSigned = Math.atan2(dot(rVec, qHat), dot(rVec, pHat));
    if (isParabolic || isHyperbolic) {
      trueAnomaly = nuSigned;
    } else {
      trueAnomaly = wrapAngle2Pi(nuSigned);
    }
  } else if (!isEquatorial && nMag > 1e-12) {
    // Circular inclined: use argument of latitude u minus nominal argp
    const nHat = scale(nVec, 1 / nMag);
    const mHat = cross(hHat, nHat);
    const u = wrapAngle2Pi(Math.atan2(dot(rVec, mHat), dot(rVec, nHat)));
    trueAnomaly = wrapAngle2Pi(u - argPeriapsis);
  } else {
    // Circular equatorial: use true longitude l
    const trueLon = wrapAngle2Pi(Math.atan2(rVec[1], rVec[0]));
    trueAnomaly = isRetrogradeEquatorial
      ? wrapAngle2Pi(raan - trueLon - argPeriapsis)
      : wrapAngle2Pi(trueLon - raan - argPeriapsis);
  }

  // Flight path angle gamma: sin(gamma) = (r . v) / (r * v), cos(gamma) = h / (r * v)
  const flightPathAngle = Math.atan2(rvDot, hMag);
  const escapeSpeed = Math.sqrt((2 * mu) / rMag);

  return {
    conicType,
    semiMajorAxis,
    eccentricity: eMag,
    inclination,
    raan,
    argPeriapsis,
    trueAnomaly,
    periapsisRadius,
    apoapsisRadius,
    semiLatusRectum: p,
    specificEnergy,
    specificAngMom: hMag,
    angularMomentumVec: hVec,
    eccentricityVec: eVec,
    nodeVec: nVec,
    periodSec,
    vInfinity,
    flightPathAngle,
    escapeSpeed,
    currentRadius: rMag,
    currentSpeed: vMag,
    degenerate: {
      isCircular,
      isEquatorial,
    },
  };
}

/**
 * Converts Classical Orbital Elements to an SI Cartesian StateVector in BCI frame.
 * Enforces the hyperbolic invariant (a < 0 for e > 1) and supports periapsisRadius for all conics.
 */
export function elementsToStateVector(
  input: CoeBuildInput,
  mu: number,
  epochSec: number,
  bodyId: BodyId
): StateVector {
  assertPositiveNumber(mu, 'mu');
  assertFiniteNumber(epochSec, 'epochSec');
  assertFiniteNumber(input.eccentricity, 'eccentricity');
  if (input.eccentricity < 0) {
    throw new PhysicsIntegrityError(
      `Eccentricity must be >= 0, got ${input.eccentricity}`,
      'INVALID_COE',
      'user_input'
    );
  }

  const e = input.eccentricity;
  const inc = Math.max(0, Math.min(Math.PI, assertFiniteNumber(input.inclination, 'inclination')));
  const raan = assertFiniteNumber(input.raan, 'raan');
  const argp = assertFiniteNumber(input.argPeriapsis, 'argPeriapsis');
  const nu = assertFiniteNumber(input.trueAnomaly, 'trueAnomaly');

  let p: number;
  if (input.periapsisRadius !== undefined) {
    assertPositiveNumber(input.periapsisRadius, 'periapsisRadius');
    p = input.periapsisRadius * (1 + e);
  } else if (input.semiMajorAxis !== undefined) {
    const a = assertFiniteNumber(input.semiMajorAxis, 'semiMajorAxis');
    if (e < 1 - PARABOLIC_EPS) {
      if (a <= 0) {
        throw new PhysicsIntegrityError(
          `Elliptic orbit (e=${e}) requires semiMajorAxis > 0, got ${a}`,
          'INVALID_COE',
          'user_input'
        );
      }
      p = a * (1 - e * e);
    } else if (e > 1 + PARABOLIC_EPS) {
      if (a >= 0) {
        throw new PhysicsIntegrityError(
          `Hyperbolic orbit (e=${e}) requires semiMajorAxis < 0, got ${a}`,
          'INVALID_COE',
          'user_input'
        );
      }
      p = a * (1 - e * e); // negative * negative = positive
    } else {
      throw new PhysicsIntegrityError(
        'Parabolic orbit (e ~= 1) must be specified via periapsisRadius',
        'INVALID_COE',
        'user_input'
      );
    }
  } else {
    throw new PhysicsIntegrityError(
      'Either semiMajorAxis or periapsisRadius must be provided',
      'INVALID_COE',
      'user_input'
    );
  }

  const denom = 1 + e * Math.cos(nu);
  if (denom <= 1e-9) {
    throw new PhysicsIntegrityError(
      `True anomaly ${nu} rad lies outside valid branch for eccentricity ${e}`,
      'INVALID_TRUE_ANOMALY',
      'user_input'
    );
  }

  const rMag = p / denom;
  const cosNu = Math.cos(nu);
  const sinNu = Math.sin(nu);

  // Perifocal frame (PQW)
  const rP = rMag * cosNu;
  const rQ = rMag * sinNu;
  const vFactor = Math.sqrt(mu / p);
  const vP = -vFactor * sinNu;
  const vQ = vFactor * (e + cosNu);

  // Rotation matrix Q_PQW->BCI = Rz(raan) * Rx(inc) * Rz(argp)
  const cO = Math.cos(raan);
  const sO = Math.sin(raan);
  const cI = Math.cos(inc);
  const sI = Math.sin(inc);
  const cW = Math.cos(argp);
  const sW = Math.sin(argp);

  const px = cO * cW - sO * sW * cI;
  const py = sO * cW + cO * sW * cI;
  const pz = sW * sI;

  const qx = -cO * sW - sO * cW * cI;
  const qy = -sO * sW + cO * cW * cI;
  const qz = cW * sI;

  const rVec: Vec3 = [px * rP + qx * rQ, py * rP + qy * rQ, pz * rP + qz * rQ];
  const vVec: Vec3 = [px * vP + qx * vQ, py * vP + qy * vQ, pz * vP + qz * vQ];

  return assertFiniteState(
    {
      epochSec,
      bodyId,
      r: rVec,
      v: vVec,
    },
    'elementsToStateVector.result'
  );
}

/**
 * Edits a single Classical Orbital Element holding the other 5 fixed, enforcing:
 * - Constant periapsis radius r_p when dragging eccentricity e across 1.0 (Phase 1.5 §2.2.1)
 * - Automatic true-anomaly clamping into valid hyperbolic branch when e -> 1+ near apoapsis
 * - Nominal angle preservation across circular (e=0) and equatorial (i=0) degeneracies
 */
export function editSingleOrbitalElement(
  currentState: StateVector,
  currentNominal: NominalAngles,
  field: EditableCoeField,
  newValue: number,
  mu: number,
  bodyRadius: number,
  soiRadius: number
): {
  state: StateVector;
  nominalAngles: NominalAngles;
  nuWasClamped: boolean;
} {
  const coe = stateVectorToElements(currentState, mu, currentNominal);

  let a = coe.semiMajorAxis;
  let rp = coe.periapsisRadius;
  let e = coe.eccentricity;
  let inc = coe.inclination;
  let raan = coe.raan;
  let argp = coe.argPeriapsis;
  let nu = coe.trueAnomaly;

  let useRp = e >= 1 - PARABOLIC_EPS;
  let nextNominal: NominalAngles = {
    raan: coe.degenerate.isEquatorial ? currentNominal.raan : coe.raan,
    argPeriapsis: coe.degenerate.isCircular ? currentNominal.argPeriapsis : coe.argPeriapsis,
  };

  switch (field) {
    case 'a': {
      a = Math.max(bodyRadius * 0.25, newValue);
      if (e >= 1 - PARABOLIC_EPS) {
        // Guard: semi-major axis positive slider only applies to closed orbits
        e = 0.95;
      }
      rp = a * (1 - e);
      useRp = false;
      break;
    }
    case 'rp': {
      rp = Math.max(bodyRadius * 0.25, newValue);
      useRp = true;
      break;
    }
    case 'e': {
      const targetE = Math.max(0, Math.min(10, newValue));
      // Hold r_p constant when transitioning across or operating near/above e = 1;
      // For purely closed edits where both old and new e < 0.99, hold a constant if r_p remains positive,
      // UNLESS dragging near/past parabolic, where constant r_p guarantees smooth transition!
      if (e >= 0.92 || targetE >= 0.92) {
        useRp = true;
        e = targetE;
      } else {
        e = targetE;
        useRp = false;
        rp = a * (1 - e);
      }
      break;
    }
    case 'i': {
      inc = Math.max(0, Math.min(Math.PI, newValue));
      break;
    }
    case 'raan': {
      raan = wrapAngle2Pi(newValue);
      nextNominal = { ...nextNominal, raan };
      break;
    }
    case 'argp': {
      argp = wrapAngle2Pi(newValue);
      nextNominal = { ...nextNominal, argPeriapsis: argp };
      break;
    }
    case 'nu': {
      nu = newValue;
      break;
    }
  }

  const rMax = computeHyperbolicRenderHorizon(bodyRadius, soiRadius, coe.currentRadius);
  const clamped = clampTrueAnomalyForConic(nu, e, rp, rMax);
  nu = clamped.trueAnomaly;

  const buildInput: CoeBuildInput = useRp
    ? {
        periapsisRadius: rp,
        eccentricity: e,
        inclination: inc,
        raan,
        argPeriapsis: argp,
        trueAnomaly: nu,
      }
    : {
        semiMajorAxis: a,
        eccentricity: e,
        inclination: inc,
        raan,
        argPeriapsis: argp,
        trueAnomaly: nu,
      };

  const state = elementsToStateVector(buildInput, mu, currentState.epochSec, currentState.bodyId);
  return { state, nominalAngles: nextNominal, nuWasClamped: clamped.wasClamped };
}

/**
 * Helper to compute position & velocity on a conic at any true anomaly nu (without changing epoch).
 */
export function stateAtTrueAnomaly(
  elements: OrbitalElements,
  targetNu: number,
  mu: number,
  epochSec: number,
  bodyId: BodyId
): StateVector {
  return elementsToStateVector(
    {
      periapsisRadius: elements.periapsisRadius,
      eccentricity: elements.eccentricity,
      inclination: elements.inclination,
      raan: elements.raan,
      argPeriapsis: elements.argPeriapsis,
      trueAnomaly: targetNu,
    },
    mu,
    epochSec,
    bodyId
  );
}

/**
 * Computes the unit vector pointing toward Periapsis and Apoapsis (if bound) in BCI frame.
 */
export function getOrbitalFrameBasis(elements: OrbitalElements): {
  pHat: Vec3; // toward periapsis
  qHat: Vec3; // +90 deg in orbital plane
  wHat: Vec3; // angular momentum normal (h / |h|)
  nHat: Vec3; // toward ascending node (or +X if equatorial)
} {
  const cO = Math.cos(elements.raan);
  const sO = Math.sin(elements.raan);
  const cI = Math.cos(elements.inclination);
  const sI = Math.sin(elements.inclination);
  const cW = Math.cos(elements.argPeriapsis);
  const sW = Math.sin(elements.argPeriapsis);

  const pHat: Vec3 = [cO * cW - sO * sW * cI, sO * cW + cO * sW * cI, sW * sI];
  const qHat: Vec3 = [-cO * sW - sO * cW * cI, -sO * sW + cO * cW * cI, cW * sI];
  const wHat: Vec3 = [sO * sI, -cO * sI, cI];
  const nHat: Vec3 = [cO, sO, 0];

  return { pHat, qHat, wHat, nHat };
}

export function computePointOnOrbit(elements: OrbitalElements, nu: number): Vec3 {
  const { pHat, qHat } = getOrbitalFrameBasis(elements);
  const r = elements.semiLatusRectum / (1 + elements.eccentricity * Math.cos(nu));
  return add(scale(pHat, r * Math.cos(nu)), scale(qHat, r * Math.sin(nu)));
}
