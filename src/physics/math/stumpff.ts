/**
 * Stumpff Functions C(z) and S(z) for Universal Variable Kepler Propagation.
 * Uses exact trig/hyperbolic branches for |z| >= 1e-6 and 7-term Taylor series
 * for |z| < 1e-6 to avoid catastrophic cancellation near parabolic trajectories (z = 0).
 */

export function stumpffC(z: number): number {
  if (z > 1e-6) {
    const s = Math.sqrt(z);
    return (1 - Math.cos(s)) / z;
  }
  if (z < -1e-6) {
    const s = Math.sqrt(-z);
    return (Math.cosh(s) - 1) / -z;
  }
  // Taylor series: 1/2! - z/4! + z^2/6! - z^3/8! + z^4/10! - z^5/12!
  return (
    0.5 -
    z / 24 +
    (z * z) / 720 -
    (z * z * z) / 40320 +
    (z * z * z * z) / 3628800 -
    (z * z * z * z * z) / 479001600
  );
}

export function stumpffS(z: number): number {
  if (z > 1e-6) {
    const s = Math.sqrt(z);
    return (s - Math.sin(s)) / (s * s * s);
  }
  if (z < -1e-6) {
    const s = Math.sqrt(-z);
    return (Math.sinh(s) - s) / (s * s * s);
  }
  // Taylor series: 1/3! - z/5! + z^2/7! - z^3/9! + z^4/11! - z^5/13!
  return (
    1 / 6 -
    z / 120 +
    (z * z) / 5040 -
    (z * z * z) / 362880 +
    (z * z * z * z) / 39916800 -
    (z * z * z * z * z) / 6227020800
  );
}
