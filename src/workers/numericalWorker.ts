import { getBody } from '../physics/constants/bodies';
import { sampleJ2Trajectory } from '../physics/propagators/j2';
import { sampleCr3bpNBodyTrajectory } from '../physics/propagators/cr3bpNbody';
import { PhysicsIntegrityError } from '../physics/validation/sanitize';
import type { NumericalWorkerRequest, NumericalWorkerResponse } from './protocol';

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
      jobId: req.jobId,
      ok: true,
      segment,
      elapsedMs: performance.now() - startMs,
    };
    // Zero-copy transfer of Float64Array buffer back to main thread (ADR-11)
    self.postMessage(response, { transfer: [segment.samples.buffer] });
  } catch (err) {
    const response: NumericalWorkerResponse = {
      jobId: req.jobId,
      ok: false,
      error: {
        id: `wrk-${Date.now()}`,
        errorClass: err instanceof PhysicsIntegrityError ? err.errorClass : 'numerical_failure',
        code: err instanceof PhysicsIntegrityError ? err.code : 'WORKER_INTEGRATION_FAILED',
        message: err instanceof Error ? err.message : 'Numerical integration failed in worker.',
        timestampMs: Date.now(),
      },
    };
    self.postMessage(response);
  }
};
