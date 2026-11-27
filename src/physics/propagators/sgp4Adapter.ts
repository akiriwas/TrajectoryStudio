import * as satellite from 'satellite.js';
import type {
  CelestialBody,
  PropagatorCapabilities,
  StateVector,
  TrajectorySegment,
  Vec3,
} from '../types';
import { J2000_UNIX_MS } from '../constants/bodies';
import { assertFiniteState, PhysicsIntegrityError } from '../validation/sanitize';
import { stateVectorToElements } from '../kepler/coe';
import { detectKeplerEvents } from '../events/detector';
import { parseTleText } from '../validation/tleParser';

export interface TleInputRecord {
  readonly name: string;
  readonly line1: string;
  readonly line2: string;
}

export const SGP4_CAPABILITIES: PropagatorCapabilities = {
  id: 'sgp4',
  isAsync: false,
  supportsManeuvers: false,
  supportsCoeEditing: false,
  supportsBackwardTime: true,
  supportsMultiBody: false,
  maxSafeTimeWarp: 10_000,
  validitySummary:
    'Vallado SGP4/SDP4 analytical/semi-analytical propagator for NORAD TLE mean elements (TEME frame). Click "Convert to Sandbox Orbit" to extract osculating (r, v) for COE editing or maneuvers.',
};

/**
 * Propagates a TLE record via SGP4 at exact offset `tsinceMin` minutes from TLE epoch,
 * returning native TEME position (m) and velocity (m/s).
 * Used directly for Vallado Spacetrack Report #3 verification benchmarks (< 10 m).
 */
export function propagateSgp4TemeMinutes(
  tle: TleInputRecord,
  tsinceMin: number
): { r: Vec3; v: Vec3 } {
  const satrec = satellite.twoline2satrec(tle.line1, tle.line2);
  if (satrec.error !== 0) {
    throw new PhysicsIntegrityError(
      `SGP4 initialization failed (code ${satrec.error}).`,
      'SGP4_INIT_ERROR',
      'user_input'
    );
  }

  const pv = satellite.sgp4(satrec, tsinceMin);
  if (!pv || typeof pv.position === 'boolean' || typeof pv.velocity === 'boolean') {
    throw new PhysicsIntegrityError(
      'Satellite orbital decay or SGP4 validity limit reached at this epoch.',
      'TLE_DECAYED',
      'model_limitation'
    );
  }

  const r: Vec3 = [pv.position.x * 1000, pv.position.y * 1000, pv.position.z * 1000];
  const v: Vec3 = [pv.velocity.x * 1000, pv.velocity.y * 1000, pv.velocity.z * 1000];
  return { r, v };
}

/**
 * Propagates a TLE record via SGP4 to `targetEpochSec` (SI seconds from J2000.0).
 * Returns SI meters & m/s in Earth-centered inertial (TEME-aligned ECI).
 */
export function propagateSgp4State(tle: TleInputRecord, targetEpochSec: number): StateVector {
  const satrec = satellite.twoline2satrec(tle.line1, tle.line2);
  if (satrec.error !== 0) {
    throw new PhysicsIntegrityError(
      `SGP4 initialization failed (code ${satrec.error}).`,
      'SGP4_INIT_ERROR',
      'user_input'
    );
  }

  const date = new Date(J2000_UNIX_MS + targetEpochSec * 1000);
  const pv = satellite.propagate(satrec, date);
  if (!pv || !pv.position || !pv.velocity || typeof pv.position === 'boolean' || typeof pv.velocity === 'boolean') {
    throw new PhysicsIntegrityError(
      'Satellite orbital decay or SGP4 validity limit reached at this epoch.',
      'TLE_DECAYED',
      'model_limitation'
    );
  }

  return assertFiniteState(
    {
      epochSec: targetEpochSec,
      bodyId: 'earth',
      r: [pv.position.x * 1000, pv.position.y * 1000, pv.position.z * 1000],
      v: [pv.velocity.x * 1000, pv.velocity.y * 1000, pv.velocity.z * 1000],
    },
    'propagateSgp4State.result'
  );
}

/**
 * Samples one orbital period of an SGP4-propagated TLE starting at `startEpochSec`
 * into a standard packed Float64Array TrajectorySegment.
 */
export function sampleSgp4Trajectory(
  tle: TleInputRecord,
  startEpochSec: number,
  body: CelestialBody,
  sampleCount = 240
): TrajectorySegment {
  const parsed = parseTleText(`${tle.name}\n${tle.line1}\n${tle.line2}`);
  const meanPeriodSec = parsed.ok
    ? 86_400 / parsed.record.meanMotionRevPerDay
    : 5_600;

  const initialState = propagateSgp4State(tle, startEpochSec);
  const elements = stateVectorToElements(initialState, body.mu);
  const events = detectKeplerEvents(initialState, elements, body);

  const count = Math.max(48, Math.min(512, sampleCount));
  const samples = new Float64Array((count + 1) * 7);
  let actualEndEpoch = startEpochSec;
  let truncatedReason: TrajectorySegment['truncatedReason'];
  let written = 0;

  for (let i = 0; i <= count; i++) {
    const t = startEpochSec + (i / count) * meanPeriodSec;
    try {
      const st = propagateSgp4State(tle, t);
      const off = written * 7;
      samples[off] = st.epochSec;
      samples[off + 1] = st.r[0];
      samples[off + 2] = st.r[1];
      samples[off + 3] = st.r[2];
      samples[off + 4] = st.v[0];
      samples[off + 5] = st.v[1];
      samples[off + 6] = st.v[2];
      actualEndEpoch = st.epochSec;
      written++;
    } catch {
      truncatedReason = 'impact';
      break;
    }
  }

  return {
    segmentIndex: 0,
    bodyId: 'earth',
    startEpochSec,
    endEpochSec: actualEndEpoch,
    initialState,
    elements,
    samples: written === count + 1 ? samples : samples.slice(0, written * 7),
    events,
    sourceNodeId: null,
    truncatedReason,
    isClosed: !truncatedReason,
  };
}
