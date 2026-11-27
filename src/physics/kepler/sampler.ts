import type {
  CelestialBody,
  NominalAngles,
  StateVector,
  TrajectorySegment,
} from '../types';
import {
  computeHyperbolicRenderHorizon,
  hyperbolicAsymptoteAngle,
  PARABOLIC_EPS,
  stateAtTrueAnomaly,
  stateVectorToElements,
} from './coe';
import { timeSincePeriapsis } from './universal';
import { detectKeplerEvents } from '../events/detector';

const DEFAULT_CLOSED_SAMPLES = 256;
const DEFAULT_OPEN_SAMPLES = 256;
const MAX_CONIC_SAMPLES = 512;

/**
 * Adaptively samples a two-body Keplerian trajectory into a packed Float64Array (stride 7):
 * [t, rx, ry, rz, vx, vy, vz, ...].
 *
 * - Closed orbits (e < 1): uniformly spaced in Eccentric Anomaly E, which is naturally
 *   dense near periapsis and geometrically smooth around the entire ellipse.
 * - Open orbits (e >= 1): truncated cleanly at the Hyperbolic Render Horizon (Phase 1.5 §2.2.4)
 *   with |nu| <= 0.92 * nu_asymptote.
 */
export function sampleKeplerTrajectory(
  initial: StateVector,
  body: CelestialBody,
  options?: {
    maxSamples?: number;
    nominalAngles?: NominalAngles;
    segmentIndex?: number;
    sourceNodeId?: string | null;
  }
): TrajectorySegment {
  const elements = stateVectorToElements(initial, body.mu, options?.nominalAngles);
  const events = detectKeplerEvents(initial, elements, body);
  const e = elements.eccentricity;
  const p = elements.semiLatusRectum;
  const isOpen = e >= 1 - PARABOLIC_EPS;
  const hasImpact = elements.periapsisRadius <= body.radius;

  const sampleCount = Math.max(
    32,
    Math.min(MAX_CONIC_SAMPLES, options?.maxSamples ?? (isOpen ? DEFAULT_OPEN_SAMPLES : DEFAULT_CLOSED_SAMPLES))
  );

  if (!isOpen) {
    // Closed elliptical/circular orbit: sample uniformly in Eccentric Anomaly E in [0, 2*pi]
    const nPoints = sampleCount + 1; // +1 to close the loop cleanly
    const samples = new Float64Array(nPoints * 7);
    const period = elements.periodSec ?? 0;
    const t0Peri = timeSincePeriapsis(e, p, elements.trueAnomaly, body.mu);

    const E0 =
      2 *
      Math.atan2(
        Math.sqrt(1 - e) * Math.sin(elements.trueAnomaly / 2),
        Math.sqrt(1 + e) * Math.cos(elements.trueAnomaly / 2)
      );

    for (let i = 0; i < nPoints; i++) {
      const frac = i / sampleCount;
      const E = E0 + frac * 2 * Math.PI;
      const nu =
        2 * Math.atan2(Math.sqrt(1 + e) * Math.sin(E / 2), Math.sqrt(1 - e) * Math.cos(E / 2));
      const tPeri = timeSincePeriapsis(e, p, nu, body.mu);
      let dt = tPeri - t0Peri;
      if (i === nPoints - 1) {
        dt = period;
      } else if (dt < 0) {
        dt += period;
      }

      const st = stateAtTrueAnomaly(elements, nu, body.mu, initial.epochSec + dt, initial.bodyId);
      const offset = i * 7;
      samples[offset] = st.epochSec;
      samples[offset + 1] = st.r[0];
      samples[offset + 2] = st.r[1];
      samples[offset + 3] = st.r[2];
      samples[offset + 4] = st.v[0];
      samples[offset + 5] = st.v[1];
      samples[offset + 6] = st.v[2];
    }

    return {
      segmentIndex: options?.segmentIndex ?? 0,
      bodyId: initial.bodyId,
      startEpochSec: initial.epochSec,
      endEpochSec: initial.epochSec + period,
      initialState: initial,
      elements,
      samples,
      events,
      sourceNodeId: options?.sourceNodeId ?? null,
      truncatedReason: hasImpact ? 'impact' : undefined,
      isClosed: true,
    };
  }

  // Open trajectory (parabolic / hyperbolic): truncate strictly at Hyperbolic Render Horizon
  const rMax = computeHyperbolicRenderHorizon(body.radius, body.soiRadius, elements.currentRadius);
  const nuAsymptote = hyperbolicAsymptoteAngle(e);
  let nuMax = 0.92 * nuAsymptote;

  const cosNuHorizon = (p / Math.max(elements.periapsisRadius * 1.05, rMax) - 1) / e;
  if (cosNuHorizon > -1 && cosNuHorizon < 1) {
    nuMax = Math.min(nuMax, Math.acos(cosNuHorizon));
  }
  // Ensure spacecraft's current nu is always inside the sampled span
  nuMax = Math.max(nuMax, Math.min(0.95 * nuAsymptote, Math.abs(elements.trueAnomaly) + 0.05));

  const samples = new Float64Array(sampleCount * 7);
  const t0Peri = timeSincePeriapsis(e, p, elements.trueAnomaly, body.mu);
  let startEpoch = initial.epochSec;
  let endEpoch = initial.epochSec;

  for (let i = 0; i < sampleCount; i++) {
    const frac = i / (sampleCount - 1);
    const nu = -nuMax + frac * (2 * nuMax);
    const tPeri = timeSincePeriapsis(e, p, nu, body.mu);
    const epoch = initial.epochSec + (tPeri - t0Peri);
    if (i === 0) startEpoch = epoch;
    if (i === sampleCount - 1) endEpoch = epoch;

    const st = stateAtTrueAnomaly(elements, nu, body.mu, epoch, initial.bodyId);
    const offset = i * 7;
    samples[offset] = st.epochSec;
    samples[offset + 1] = st.r[0];
    samples[offset + 2] = st.r[1];
    samples[offset + 3] = st.r[2];
    samples[offset + 4] = st.v[0];
    samples[offset + 5] = st.v[1];
    samples[offset + 6] = st.v[2];
  }

  return {
    segmentIndex: options?.segmentIndex ?? 0,
    bodyId: initial.bodyId,
    startEpochSec: startEpoch,
    endEpochSec: endEpoch,
    initialState: initial,
    elements,
    samples,
    events,
    sourceNodeId: options?.sourceNodeId ?? null,
    truncatedReason: hasImpact ? 'impact' : 'escape',
    isClosed: false,
  };
}
