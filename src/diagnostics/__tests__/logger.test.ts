import { describe, expect, it } from 'vitest';
import {
  clearDiagnosticLogs,
  formatDiagnosticsLogText,
  getDiagnosticLogs,
  recordDiagnostic,
} from '../logger';
import {
  clearPerfSnapshots,
  flushPerfWindow,
  formatPerfLogText,
  getPerfSnapshots,
  recordPerfFrame,
  recordPerfSample,
} from '../perfLogger';

describe('Diagnostics Ring-Buffer Logger', () => {
  it('records structured worker crash events and formats readable log output with details and stack', () => {
    clearDiagnosticLogs();
    recordDiagnostic({
      level: 'error',
      source: 'worker_client',
      code: 'WORKER_CRASHED',
      message: 'Simulated worker failure',
      details: { workerBooted: false, modelId: 'j2_rk45' },
      stack: 'Error: boom\n    at numericalWorker.ts:12:5',
    });

    const logs = getDiagnosticLogs();
    expect(logs.length).toBe(1);
    expect(logs[0]!.code).toBe('WORKER_CRASHED');

    const formatted = formatDiagnosticsLogText(logs);
    expect(formatted).toContain('TrajectoryStudio Diagnostics Log');
    expect(formatted).toContain('[ERROR] [worker_client] WORKER_CRASHED: Simulated worker failure');
    expect(formatted).toContain('"workerBooted":false');
    expect(formatted).toContain('at numericalWorker.ts:12:5');
  });

  it('aggregates performance samples per window and formats readable perf logs', () => {
    clearPerfSnapshots();
    recordPerfSample('panel.groundTrackCompute', 0.4);
    recordPerfSample('panel.groundTrackCompute', 0.6);
    recordPerfFrame(12.5, {
      physicsModelId: 'keplerian',
      bodySystemId: 'earth_only',
      ledgerCount: 2,
      hasRpoTarget: true,
      isPlaying: true,
      proxViewMode: false,
      groundTrackOpen: true,
    });
    const snap = flushPerfWindow();
    expect(snap).not.toBeNull();
    expect(getPerfSnapshots().length).toBe(1);
    expect(snap!.metrics['panel.groundTrackCompute']?.count).toBe(2);
    expect(snap!.metrics['panel.groundTrackCompute']?.avgMs).toBeCloseTo(0.5, 2);

    const text = formatPerfLogText();
    expect(text).toContain('TrajectoryStudio Performance Profile Log');
    expect(text).toContain('burns=2 rpo=yes playing=yes');
    expect(text).toContain('panel.groundTrackCompute');
  });
});
