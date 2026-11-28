import type { BodyId, BodySystemId, StateVector, TrajectorySegment } from '../physics/types';
import type { DragConfig } from '../physics/propagators/atmosphere';
import type { StructuredAppError } from '../state/types';
import { recordDiagnostic } from '../diagnostics/logger';
import NumericalWorker from './numericalWorker?worker';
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
 * Main-thread bridge to the ES Module Numerical Web Worker with stale-job cancellation,
 * structured diagnostic logging (`logs/trajectory-studio.log` in dev + downloadable client log),
 * and automatic crash recovery (ADR-11, FR-17).
 * Handles J2 RK45, CR3BP/N-Body RK45, and 4th-Order Yoshida Symplectic jobs.
 */
export class NumericalWorkerClient {
  private worker: Worker | null = null;
  private workerBooted = false;
  private workerUrl = '';
  private latestJobId = 0;
  private lastRequest: NumericalWorkerRequest | null = null;
  private activeCallbacks = new Map<number, NumericalJobCallbacks>();

  private ensureWorker(): Worker | null {
    if (typeof Worker === 'undefined') return null;
    if (!this.worker) {
      this.workerUrl = 'numericalWorker?worker';
      this.workerBooted = false;
      this.worker = new NumericalWorker();

      this.worker.onmessage = (event: MessageEvent<NumericalWorkerResponse>) => {
        const res = event.data;
        if (res.kind === 'boot') {
          this.workerBooted = true;
          recordDiagnostic({
            level: 'info',
            source: 'numerical_worker',
            code: 'WORKER_BOOTED',
            message: 'Numerical module worker initialized cleanly.',
            details: { workerUrl: this.workerUrl },
          });
          return;
        }
        if (res.kind === 'diagnostic') {
          recordDiagnostic({
            level: res.level,
            source: 'numerical_worker',
            code: res.code,
            message: res.message,
            details: { ...res.details, lastRequest: this.lastRequest },
            stack: res.stack,
          });
          return;
        }

        const cb = this.activeCallbacks.get(res.jobId);
        this.activeCallbacks.delete(res.jobId);
        // Drop obsolete results from superseded drags (R-05)
        if (!cb || res.jobId !== this.latestJobId) return;
        if (res.ok) {
          if (res.elapsedMs > 1500) {
            recordDiagnostic({
              level: 'warn',
              source: 'worker_client',
              code: 'WORKER_SLOW_JOB',
              message: `Numerical worker job #${res.jobId} took ${res.elapsedMs.toFixed(0)} ms.`,
              details: { lastRequest: this.lastRequest, elapsedMs: res.elapsedMs },
            });
          }
          cb.onSuccess(res.segment, res.elapsedMs);
        } else {
          recordDiagnostic({
            level: 'error',
            source: 'numerical_worker',
            code: res.error.code,
            message: res.error.message,
            details: { jobId: res.jobId, lastRequest: this.lastRequest },
            stack: res.stack,
          });
          cb.onError(res.error);
        }
      };

      this.worker.onmessageerror = (ev) => {
        recordDiagnostic({
          level: 'error',
          source: 'worker_client',
          code: 'WORKER_MESSAGE_ERROR',
          message: 'Failed to deserialize message from numerical worker.',
          details: {
            eventType: ev.type,
            workerBooted: this.workerBooted,
            lastRequest: this.lastRequest,
          },
        });
      };

      this.worker.onerror = (ev) => {
        const errEvt = ev as ErrorEvent;
        const message =
          errEvt.message ||
          (this.workerBooted
            ? 'Numerical worker encountered an error and restarted.'
            : 'Numerical worker failed to load/compile (check logs/trajectory-studio.log or Download Log).');

        recordDiagnostic({
          level: 'error',
          source: 'worker_client',
          code: 'WORKER_CRASHED',
          message,
          details: {
            eventType: ev.type,
            workerBooted: this.workerBooted,
            workerUrl: this.workerUrl,
            filename: errEvt.filename || null,
            lineno: errEvt.lineno || null,
            colno: errEvt.colno || null,
            latestJobId: this.latestJobId,
            lastRequest: this.lastRequest,
          },
          stack: errEvt.error instanceof Error ? errEvt.error.stack : undefined,
        });

        const cb = this.activeCallbacks.get(this.latestJobId);
        this.activeCallbacks.clear();
        this.worker?.terminate();
        this.worker = null; // Auto-restart on next request
        this.workerBooted = false;
        cb?.onError({
          id: `wrk-crash-${Date.now()}`,
          errorClass: 'application_failure',
          code: 'WORKER_CRASHED',
          message,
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
    this.lastRequest = req;
    worker.postMessage(req);
    return jobId;
  }

  dispose(): void {
    this.worker?.terminate();
    this.worker = null;
    this.workerBooted = false;
    this.activeCallbacks.clear();
  }
}

export const numericalWorkerClient = new NumericalWorkerClient();
