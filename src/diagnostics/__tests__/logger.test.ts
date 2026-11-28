import { describe, expect, it } from 'vitest';
import {
  clearDiagnosticLogs,
  formatDiagnosticsLogText,
  getDiagnosticLogs,
  recordDiagnostic,
} from '../logger';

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
});
