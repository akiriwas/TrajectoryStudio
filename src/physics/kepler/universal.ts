import type { StateVector } from '../types';
import { addScaled, dot, norm } from '../math/vec3';
import { stumpffC, stumpffS } from '../math/stumpff';
import { assertFiniteState, assertPositiveNumber, PhysicsIntegrityError } from '../validation/sanitize';

const CHI_TOL = 1e-12;
const MAX_ITERS = 64;

/**
 * Propagate a two-body Keplerian state vector forward or backward by dtSec (SI seconds)
 * using the Universal Variable formulation (Lagrange f, g coefficients + Stumpff C, S).
 * Singularity-free across circular, elliptic, near-parabolic, and hyperbolic orbits.
 */
export function propagateUniversal(
  initial: StateVector,
  dtSec: number,
  mu: number
): StateVector {
  assertFiniteState(initial, 'propagateUniversal.initial');
  assertPositiveNumber(mu, 'mu');

  if (!Number.isFinite(dtSec)) {
    throw new PhysicsIntegrityError(`Non-finite dtSec: ${dtSec}`);
  }
  if (Math.abs(dtSec) < 1e-15) {
    return {
      epochSec: initial.epochSec + dtSec,
      bodyId: initial.bodyId,
      r: [...initial.r] as [number, number, number],
      v: [...initial.v] as [number, number, number],
    };
  }

  const r0 = norm(initial.r);
  const v0 = norm(initial.v);
  const vr0 = dot(initial.r, initial.v) / r0;
  const sqrtMu = Math.sqrt(mu);

  // Reciprocal semi-major axis: alpha = 1 / a (>0 elliptic, =0 parabolic, <0 hyperbolic)
  const alpha = 2 / r0 - (v0 * v0) / mu;

  // For bound elliptic orbits, reduce dt modulo orbital period T for fast, ultra-precise convergence
  let dtEff = dtSec;
  if (alpha > 1e-12) {
    const a = 1 / alpha;
    const period = 2 * Math.PI * Math.sqrt((a * a * a) / mu);
    if (Number.isFinite(period) && period > 0 && Math.abs(dtEff) > period * 0.5) {
      dtEff = ((dtEff % period) + period * 1.5) % period - period * 0.5;
    }
  }

  const target = sqrtMu * dtEff;
  const r0Vr0OverSqrtMu = (r0 * vr0) / sqrtMu;
  const oneMinusAlphaR0 = 1 - alpha * r0;

  const evalF = (chi: number): { f: number; df: number; c: number; s: number; z: number } => {
    const chi2 = chi * chi;
    const z = alpha * chi2;
    const c = stumpffC(z);
    const s = stumpffS(z);
    const f =
      r0Vr0OverSqrtMu * chi2 * c +
      oneMinusAlphaR0 * chi2 * chi * s +
      r0 * chi -
      target;
    const df =
      r0Vr0OverSqrtMu * chi * (1 - z * s) +
      oneMinusAlphaR0 * chi2 * c +
      r0;
    return { f, df, c, s, z };
  };

  // Initial guess chi0 (Curtis Ch. 3)
  let chi: number;
  if (alpha > 1e-12) {
    // Elliptic
    chi = sqrtMu * Math.abs(alpha) * dtEff;
  } else if (alpha < -1e-12) {
    // Hyperbolic (Curtis Eq. 3.66)
    const a = 1 / alpha; // negative
    const signDt = dtEff >= 0 ? 1 : -1;
    const denom = dot(initial.r, initial.v) + signDt * Math.sqrt(-mu * a) * (1 - r0 * alpha);
    const logArg = (-2 * mu * alpha * dtEff) / (Math.abs(denom) > 1e-12 ? denom : signDt);
    if (logArg > 1) {
      chi = signDt * Math.sqrt(-a) * Math.log(logArg);
    } else {
      chi = signDt * Math.sqrt(-a);
    }
  } else {
    // Near-parabolic
    chi = target / r0;
  }

  if (!Number.isFinite(chi)) {
    chi = target / r0;
  }

  // Safeguarded Newton-Raphson with dynamic bracket tracking
  // Note: F'(chi) = r(chi) > 0 everywhere, so F(chi) is strictly monotonically increasing!
  let lo = Number.NEGATIVE_INFINITY;
  let hi = Number.POSITIVE_INFINITY;
  let c = 0.5;
  let s = 1 / 6;
  let converged = false;

  for (let iter = 0; iter < MAX_ITERS; iter++) {
    const res = evalF(chi);
    c = res.c;
    s = res.s;

    if (res.f < 0) {
      if (chi > lo) lo = chi;
    } else {
      if (chi < hi) hi = chi;
    }

    const scaleTol = Math.max(1, Math.abs(chi));
    if (Math.abs(res.f) < CHI_TOL * Math.max(r0, Math.abs(target))) {
      converged = true;
      break;
    }

    let nextChi: number;
    if (Number.isFinite(res.df) && res.df > 1e-15) {
      const ratio = res.f / res.df;
      if (Math.abs(ratio) < CHI_TOL * scaleTol) {
        chi -= ratio;
        const finalRes = evalF(chi);
        c = finalRes.c;
        s = finalRes.s;
        converged = true;
        break;
      }
      nextChi = chi - ratio;
    } else {
      nextChi = Number.NaN;
    }

    // If Newton step escapes bracket or becomes non-finite, bisect or expand bracket safely
    if (!Number.isFinite(nextChi) || nextChi <= lo || nextChi >= hi) {
      if (Number.isFinite(lo) && Number.isFinite(hi)) {
        nextChi = 0.5 * (lo + hi);
      } else if (res.f < 0) {
        nextChi = chi + Math.max(1, Math.abs(chi));
      } else {
        nextChi = chi - Math.max(1, Math.abs(chi));
      }
    }
    chi = nextChi;
  }

  if (!converged) {
    // Final bracket bisection safeguard
    if (!Number.isFinite(lo) || !Number.isFinite(hi)) {
      let step = Math.max(1, Math.abs(chi) || 1);
      while (!Number.isFinite(lo) || !Number.isFinite(hi)) {
        const res = evalF(chi);
        if (res.f < 0) {
          lo = chi;
          chi += step;
        } else {
          hi = chi;
          chi -= step;
        }
        step *= 2;
        if (step > 1e18) {
          throw new PhysicsIntegrityError('Universal Kepler solver failed to bracket root');
        }
      }
    }
    for (let i = 0; i < 80; i++) {
      chi = 0.5 * (lo + hi);
      const res = evalF(chi);
      c = res.c;
      s = res.s;
      if (res.f < 0) lo = chi;
      else hi = chi;
      if (hi - lo < CHI_TOL * Math.max(1, Math.abs(chi))) break;
    }
  }

  const chi2 = chi * chi;
  const chi3 = chi2 * chi;

  // Lagrange f and g
  const f = 1 - (chi2 / r0) * c;
  const g = dtEff - (chi3 / sqrtMu) * s;

  const rNew = addScaled(
    [initial.r[0] * f, initial.r[1] * f, initial.r[2] * f],
    initial.v,
    g
  );
  const rMag = norm(rNew);
  if (rMag <= 0 || !Number.isFinite(rMag)) {
    throw new PhysicsIntegrityError('Universal Kepler propagation produced degenerate radius');
  }

  const z = alpha * chi2;
  const fDot = (sqrtMu / (rMag * r0)) * (z * s - 1) * chi;
  const gDot = 1 - (chi2 / rMag) * c;

  const vNew = addScaled(
    [initial.r[0] * fDot, initial.r[1] * fDot, initial.r[2] * fDot],
    initial.v,
    gDot
  );

  return assertFiniteState(
    {
      epochSec: initial.epochSec + dtSec,
      bodyId: initial.bodyId,
      r: rNew,
      v: vNew,
    },
    'propagateUniversal.result'
  );
}

/**
 * Analytical time since periapsis passage (seconds) for any conic (elliptic, parabolic, hyperbolic).
 * For elliptic orbits, nu is normalized to [0, 2*pi) and returns t in [0, T).
 * For parabolic/hyperbolic orbits, nu is in (-nu_inf, +nu_inf) and returns signed t around periapsis (t=0).
 */
export function timeSincePeriapsis(
  eccentricity: number,
  semiLatusRectum: number,
  trueAnomalyRad: number,
  mu: number
): number {
  assertPositiveNumber(semiLatusRectum, 'semiLatusRectum');
  assertPositiveNumber(mu, 'mu');

  const e = eccentricity;
  if (e < 1 - 1e-6) {
    const a = semiLatusRectum / (1 - e * e);
    const n = Math.sqrt(mu / (a * a * a));
    const nu = ((trueAnomalyRad % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI);
    const E = 2 * Math.atan2(Math.sqrt(1 - e) * Math.sin(nu / 2), Math.sqrt(1 + e) * Math.cos(nu / 2));
    const EPos = E < 0 ? E + 2 * Math.PI : E;
    const M = EPos - e * Math.sin(EPos);
    return M / n;
  }

  if (Math.abs(e - 1) <= 1e-6) {
    // Barker's equation
    const D = Math.tan(trueAnomalyRad / 2);
    const rp = semiLatusRectum / 2;
    return Math.sqrt((2 * rp * rp * rp) / mu) * (D + (D * D * D) / 3);
  }

  // Hyperbolic (e > 1)
  const aAbs = semiLatusRectum / (e * e - 1);
  const n = Math.sqrt(mu / (aAbs * aAbs * aAbs));
  const tanhHalfH = Math.sqrt((e - 1) / (e + 1)) * Math.tan(trueAnomalyRad / 2);
  if (Math.abs(tanhHalfH) >= 1) {
    return Number.NaN;
  }
  const H = 2 * Math.atanh(tanhHalfH);
  const Mh = e * Math.sinh(H) - H;
  return Mh / n;
}

/**
 * Computes next future time offset dt >= 0 (seconds) from current trueAnomaly to targetNu.
 * For open orbits (e >= 1), returns null if targetNu is in the past or outside (-nu_inf, +nu_inf).
 */
export function timeToNextTrueAnomaly(
  eccentricity: number,
  semiLatusRectum: number,
  currentNuRad: number,
  targetNuRad: number,
  mu: number
): number | null {
  const tNow = timeSincePeriapsis(eccentricity, semiLatusRectum, currentNuRad, mu);
  const tTarget = timeSincePeriapsis(eccentricity, semiLatusRectum, targetNuRad, mu);
  if (!Number.isFinite(tNow) || !Number.isFinite(tTarget)) {
    return null;
  }

  if (eccentricity < 1 - 1e-6) {
    const a = semiLatusRectum / (1 - eccentricity * eccentricity);
    const period = 2 * Math.PI * Math.sqrt((a * a * a) / mu);
    let dt = tTarget - tNow;
    while (dt < 0) dt += period;
    while (dt >= period) dt -= period;
    return dt;
  }

  const dt = tTarget - tNow;
  return dt >= 0 ? dt : null;
}
