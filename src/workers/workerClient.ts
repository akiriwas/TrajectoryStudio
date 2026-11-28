import type { BodyId, BodySystemId, StateVector, TrajectorySegment } from '../physics/types';
import type { DragConfig } from '../physics/propagators/atmosphere';
import type { StructuredAppError } from '../state/types';
import type {
  NumericalWorkerRequest,
  NumericalWorkerResponse,
  WorkerNumericalModelId,
} from './protocol';

export interface NumericalJobCallbacks {
  onSuccess: (segment: TrajectorySegment, elapsedMs: number) => void;
  onError: (error: StructuredAppError) => void;
}

/**
 * Main-thread bridge to the ES Module Numerical Web Worker with stale-job cancellation
 * and automatic crash recovery (ADR-11, FR-17).
 * Handles J2 RK45, CR3BP/N-Body RK45, and 4th-Order Yoshida Symplectic jobs.
 */
export class NumericalWorkerClient {
  private worker: Worker | null = null;
  private latestJobId = 0;
  private activeCallbacks = new Map<number, NumericalJobCallbacks>();

  private ensureWorker(): Worker | null {
    if (typeof Worker === 'undefined') return null;
    if (!this.worker) {
      this.worker = new Worker(new URL('./numericalWorker.ts', import.meta.url), {
        type: 'module',
      });
      this.worker.onmessage = (event: MessageEvent<NumericalWorkerResponse>) => {
        const res = event.data;
        const cb = this.activeCallbacks.get(res.jobId);
        this.activeCallbacks.delete(res.jobId);
        // Drop obsolete results from superseded drags (R-05)
        if (!cb || res.jobId !== this.latestJobId) return;
        if (res.ok) cb.onSuccess(res.segment, res.elapsedMs);
        else cb.onError(res.error);
      };
      this.worker.onerror = (ev) => {
        const cb = this.activeCallbacks.get(this.latestJobId);
        this.activeCallbacks.clear();
        this.worker?.terminate();
        this.worker = null; // Auto-restart on next request
        cb?.onError({
          id: `wrk-crash-${Date.now()}`,
          errorClass: 'application_failure',
          code: 'WORKER_CRASHED',
          message: ev.message || 'Numerical worker encountered an error and restarted.',
          timestampMs: Date.now(),
        });
      };
    }
    return this.worker;
  }

  runNumericalJob(
    params: {
      modelId: WorkerNumericalModelId;
      bodySystemId: BodySystemId;
      bodyId: BodyId;
      initialState: StateVector;
      durationSec: number;
      maxSteps?: number;
      maxSamples?: number;
      dragConfig?: DragConfig;
    },
    callbacks: NumericalJobCallbacks
  ): number {
    const jobId = ++this.latestJobId;
    const worker = this.ensureWorker();
    if (!worker) return jobId;

    this.activeCallbacks.clear();
    this.activeCallbacks.set(jobId, callbacks);

    const req: NumericalWorkerRequest = {
      jobId,
      modelId: params.modelId,
      bodySystemId: params.bodySystemId,
      bodyId: params.bodyId,
      initialState: params.initialState,
      durationSec: params.durationSec,
      maxSteps: params.maxSteps ?? 50_000,
      maxSamples: params.maxSamples ?? 1600,
      dragConfig: params.dragConfig,
    };
    worker.postMessage(req);
    return jobId;
  }

  dispose(): void {
    this.worker?.terminate();
    this.worker = null;
    this.activeCallbacks.clear();
  }
}

export const numericalWorkerClient = new NumericalWorkerClient();
