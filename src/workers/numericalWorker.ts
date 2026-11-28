import { getBody } from '../physics/constants/bodies';
import { sampleJ2Trajectory } from '../physics/propagators/j2';
import { sampleCr3bpNBodyTrajectory } from '../physics/propagators/cr3bpNbody';
import { PhysicsIntegrityError } from '../physics/validation/sanitize';
import type { NumericalWorkerRequest, NumericalWorkerResponse } from './protocol';

// Signal successful module evaluation & boot to the main thread for crash diagnostics
const bootMsg: NumericalWorkerResponse = { kind: 'boot', timestampMs: Date.now() };
self.postMessage(bootMsg);

self.addEventListener('error', (ev: ErrorEvent) => {
  const diag: NumericalWorkerResponse = {
    kind: 'diagnostic',
    level: 'error',
    code: 'WORKER_UNCAUGHT_ERROR',
    message: ev.message || 'Uncaught error inside numerical worker',
    details: {
      filename: ev.filename,
      lineno: ev.lineno,
      colno: ev.colno,
    },
    stack: ev.error instanceof Error ? ev.error.stack : undefined,
  };
  self.postMessage(diag);
});

self.addEventListener('unhandledrejection', (ev: PromiseRejectionEvent) => {
  const reason = ev.reason;
  const diag: NumericalWorkerResponse = {
    kind: 'diagnostic',
    level: 'error',
    code: 'WORKER_UNHANDLED_REJECTION',
    message: reason instanceof Error ? reason.message : String(reason),
    stack: reason instanceof Error ? reason.stack : undefined,
  };
  self.postMessage(diag);
});

self.onmessage = (event: MessageEvent<NumericalWorkerRequest>) => {
  const req = event.data;
  const startMs = performance.now();

  try {
    let segment;
    if (req.modelId === 'j2_rk45') {
      const body = getBody(req.bodyId);
      segment = sampleJ2Trajectory(req.initialState, body, req.durationSec, {
        maxSteps: req.maxSteps,
        maxSamples: req.maxSamples,
        dragConfig: req.dragConfig,
      });
    } else {
      segment = sampleCr3bpNBodyTrajectory(
        req.initialState,
        req.bodySystemId,
        req.modelId,
        req.durationSec,
        {
          maxSteps: req.maxSteps,
          maxSamples: req.maxSamples,
        }
      );
    }

    const response: NumericalWorkerResponse = {
      kind: 'result',
      jobId: req.jobId,
      ok: true,
      segment,
      elapsedMs: performance.now() - startMs,
    };
    // Zero-copy transfer of Float64Array buffer back to main thread (ADR-11)
    self.postMessage(response, { transfer: [segment.samples.buffer] });
  } catch (err) {
    const response: NumericalWorkerResponse = {
      kind: 'result',
      jobId: req.jobId,
      ok: false,
      error: {
        id: `wrk-${Date.now()}`,
        errorClass: err instanceof PhysicsIntegrityError ? err.errorClass : 'numerical_failure',
        code: err instanceof PhysicsIntegrityError ? err.code : 'WORKER_INTEGRATION_FAILED',
        message: err instanceof Error ? err.message : 'Numerical integration failed in worker.',
        timestampMs: Date.now(),
      },
      stack: err instanceof Error ? err.stack : undefined,
    };
    self.postMessage(response);
  }
};
