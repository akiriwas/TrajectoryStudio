export type DiagnosticLevel = 'info' | 'warn' | 'error';

export type DiagnosticSource = 'worker_client' | 'numerical_worker' | 'app';

export interface DiagnosticLogEntry {
  readonly timestampIso: string;
  readonly level: DiagnosticLevel;
  readonly source: DiagnosticSource;
  readonly code: string;
  readonly message: string;
  readonly details?: Readonly<Record<string, unknown>>;
  readonly stack?: string;
}

const STORAGE_KEY = 'trajectoryStudio.diagnosticsLog.v1';
const MAX_ENTRIES = 250;

let memoryEntries: DiagnosticLogEntry[] = loadStoredEntries();

function loadStoredEntries(): DiagnosticLogEntry[] {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as DiagnosticLogEntry[]).slice(-MAX_ENTRIES) : [];
  } catch {
    return [];
  }
}

function persistEntries(): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(memoryEntries));
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

function exposeGlobalHandle(): void {
  if (typeof window === 'undefined') return;
  (window as unknown as Record<string, unknown>).__TRAJECTORY_DIAGNOSTICS__ = {
    getEntries: () => [...memoryEntries],
    formatText: formatDiagnosticsLogText,
    download: downloadDiagnosticsLog,
    clear: clearDiagnosticLogs,
  };
}

exposeGlobalHandle();

/**
 * Records a structured diagnostic event into the in-browser persistent ring buffer
 * and (when running under Vite dev server) streams it to `logs/trajectory-studio.log`.
 */
export function recordDiagnostic(entry: Omit<DiagnosticLogEntry, 'timestampIso'>): DiagnosticLogEntry {
  const full: DiagnosticLogEntry = {
    timestampIso: new Date().toISOString(),
    ...entry,
  };

  memoryEntries = [...memoryEntries.slice(-(MAX_ENTRIES - 1)), full];
  persistEntries();

  if (typeof console !== 'undefined') {
    const prefix = `[TrajectoryStudio:${full.source}:${full.code}]`;
    if (full.level === 'error') {
      console.error(prefix, full.message, full.details ?? '', full.stack ?? '');
    } else if (full.level === 'warn') {
      console.warn(prefix, full.message, full.details ?? '');
    }
  }

  // Forward to Vite dev-server file logger (`logs/trajectory-studio.log`) when running locally
  const isDev =
    typeof import.meta !== 'undefined' &&
    Boolean((import.meta as unknown as { env?: { DEV?: boolean } }).env?.DEV);
  if (isDev && typeof fetch === 'function' && typeof window !== 'undefined') {
    try {
      void fetch('/__dev/diagnostics-log', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(full),
        keepalive: true,
      }).catch(() => {
        // Ignore if preview/static server does not expose dev middleware
      });
    } catch {
      // Ignore fetch errors
    }
  }

  return full;
}

export function getDiagnosticLogs(): readonly DiagnosticLogEntry[] {
  return memoryEntries;
}

export function clearDiagnosticLogs(): void {
  memoryEntries = [];
  persistEntries();
}

export function formatDiagnosticsLogText(entries: readonly DiagnosticLogEntry[] = memoryEntries): string {
  const header = [
    '============================================================',
    'TrajectoryStudio Diagnostics Log',
    `Generated: ${new Date().toISOString()}`,
    `Entries: ${entries.length}`,
    typeof navigator !== 'undefined' ? `User-Agent: ${navigator.userAgent}` : 'User-Agent: (headless)',
    typeof window !== 'undefined' ? `URL: ${window.location.href}` : 'URL: (headless)',
    '============================================================',
    '',
  ].join('\n');

  if (entries.length === 0) {
    return `${header}(No diagnostic events recorded yet.)\n`;
  }

  const body = entries
    .map((e) => {
      const lines = [
        `[${e.timestampIso}] [${e.level.toUpperCase()}] [${e.source}] ${e.code}: ${e.message}`,
      ];
      if (e.details && Object.keys(e.details).length > 0) {
        lines.push(`  details: ${JSON.stringify(e.details)}`);
      }
      if (e.stack) {
        lines.push(
          ...e.stack
            .split('\n')
            .map((l) => `  stack: ${l}`)
        );
      }
      return lines.join('\n');
    })
    .join('\n\n');

  return `${header}${body}\n`;
}

export function downloadDiagnosticsLog(): void {
  if (typeof document === 'undefined' || typeof URL === 'undefined') return;
  const text = formatDiagnosticsLogText();
  const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  a.href = url;
  a.download = `trajectory-studio-diagnostics-${stamp}.log`;
  a.click();
  URL.revokeObjectURL(url);
}
