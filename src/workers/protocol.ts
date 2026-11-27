import type { BodyId, StateVector, TrajectorySegment } from '../physics/types';
import type { StructuredAppError } from '../state/types';

export interface NumericalWorkerRequest {
  readonly jobId: number;
  readonly modelId: 'j2_rk45';
  readonly bodyId: BodyId;
  readonly initialState: StateVector;
  readonly durationSec: number;
  readonly maxSteps: number;
  readonly maxSamples: number;
}

export type NumericalWorkerResponse =
  | {
      readonly jobId: number;
      readonly ok: true;
      readonly segment: TrajectorySegment;
      readonly elapsedMs: number;
    }
  | {
      readonly jobId: number;
      readonly ok: false;
      readonly error: StructuredAppError;
    };
