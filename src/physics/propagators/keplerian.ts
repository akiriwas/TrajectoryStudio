import type {
  CelestialBody,
  NominalAngles,
  Propagator,
  PropagatorCapabilities,
  StateVector,
  TrajectorySegment,
} from '../types';
import { getBody } from '../constants/bodies';
import { propagateUniversal } from '../kepler/universal';
import { sampleKeplerTrajectory } from '../kepler/sampler';

export const KEPLERIAN_CAPABILITIES: PropagatorCapabilities = {
  id: 'keplerian',
  isAsync: false,
  supportsManeuvers: true,
  supportsCoeEditing: true,
  supportsBackwardTime: true,
  supportsMultiBody: false,
  maxSafeTimeWarp: 100_000,
  validitySummary:
    'Exact analytical two-body point-mass gravity (Universal Variable Lagrange f,g). Ignores J2 oblateness, drag, and third-body perturbations.',
};

export const keplerianPropagator: Propagator = {
  capabilities: KEPLERIAN_CAPABILITIES,

  propagateState(initial: StateVector, targetEpochSec: number): StateVector {
    const body = getBody(initial.bodyId);
    return propagateUniversal(initial, targetEpochSec - initial.epochSec, body.mu);
  },

  sampleTrajectory(
    initial: StateVector,
    body: CelestialBody,
    options?: {
      maxSamples?: number;
      nominalAngles?: NominalAngles;
    }
  ): TrajectorySegment {
    return sampleKeplerTrajectory(initial, body, options);
  },
};
