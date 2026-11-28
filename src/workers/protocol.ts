import type { BodyId, BodySystemId, StateVector, TrajectorySegment } from '../physics/types';
import type { DragConfig } from '../physics/propagators/atmosphere';
import type { StructuredAppError } from '../state/types';

export type WorkerNumericalModelId = 'j2_rk45' | 'nbody_rk45' | 'nbody_yoshida';

export interface NumericalWorkerRequest {
  readonly jobId: number;
  readonly modelId: WorkerNumericalModelId;
  readonly bodySystemId: BodySystemId;
  readonly bodyId: BodyId;
  readonly initialState: StateVector;
  readonly durationSec: number;
  readonly maxSteps: number;
  readonly maxSamples: number;
  readonly dragConfig?: DragConfig;
}

export type NumericalWorkerResponse =
  | {
      readonly kind: 'boot';
      readonly timestampMs: number;
    }
  | {
      readonly kind: 'diagnostic';
      readonly level: 'warn' | 'error';
      readonly code: string;
      readonly message: string;
      readonly details?: Readonly<Record<string, unknown>>;
      readonly stack?: string;
    }
  | {
      readonly kind?: 'result';
      readonly jobId: number;
      readonly ok: true;
      readonly segment: TrajectorySegment;
      readonly elapsedMs: number;
    }
  | {
      readonly kind?: 'result';
      readonly jobId: number;
      readonly ok: false;
      readonly error: StructuredAppError;
      readonly stack?: string;
    };
