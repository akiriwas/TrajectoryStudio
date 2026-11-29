export interface PerfMetricStats {
  readonly count: number;
  readonly totalMs: number;
  readonly avgMs: number;
  readonly maxMs: number;
}

export interface PerfContext {
  readonly physicsModelId: string;
  readonly bodySystemId: string;
  readonly ledgerCount: number;
  readonly hasRpoTarget: boolean;
  readonly isPlaying: boolean;
  readonly proxViewMode: boolean;
  readonly groundTrackOpen: boolean;
}

export interface PerfWindowSnapshot {
  readonly timestampIso: string;
  readonly windowSec: number;
  readonly fps: number;
  readonly slowFramesOver33ms: number;
  readonly context: PerfContext;
  readonly metrics: Readonly<Record<string, PerfMetricStats>>;
}

interface MetricAccumulator {
  count: number;
  totalMs: number;
  maxMs: number;
}

const MAX_SNAPSHOTS = 180;
const FLUSH_INTERVAL_MS = 1000;

let accumulators = new Map<string, MetricAccumulator>();
let frameCount = 0;
let slowFramesOver33ms = 0;
let windowStartMs = typeof performance !== 'undefined' ? performance.now() : 0;
let latestContext: PerfContext = {
  physicsModelId: 'keplerian',
  bodySystemId: 'earth_only',
  ledgerCount: 0,
  hasRpoTarget: false,
  isPlaying: false,
  proxViewMode: false,
  groundTrackOpen: false,
};
let snapshots: PerfWindowSnapshot[] = [];

function nowMs(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

export function recordPerfSample(metric: string, durationMs: number): void {
  if (!Number.isFinite(durationMs) || durationMs < 0) return;
  let acc = accumulators.get(metric);
  if (!acc) {
    acc = { count: 0, totalMs: 0, maxMs: 0 };
    accumulators.set(metric, acc);
  }
  acc.count += 1;
  acc.totalMs += durationMs;
  if (durationMs > acc.maxMs) acc.maxMs = durationMs;
}

export function measurePerf<T>(metric: string, fn: () => T): T {
  const t0 = nowMs();
  const result = fn();
  recordPerfSample(metric, nowMs() - t0);
  return result;
}

export function recordPerfFrame(frameWorkMs: number, context: PerfContext): void {
  latestContext = context;
  frameCount += 1;
  if (frameWorkMs > 33.3) slowFramesOver33ms += 1;
  recordPerfSample('frame.work', frameWorkMs);

  const now = nowMs();
  if (now - windowStartMs >= FLUSH_INTERVAL_MS) {
    flushPerfWindow(now);
  }
}

export function flushPerfWindow(now = nowMs()): PerfWindowSnapshot | null {
  const elapsedMs = Math.max(1, now - windowStartMs);
  if (accumulators.size === 0 && frameCount === 0) {
    windowStartMs = now;
    return null;
  }

  const metrics: Record<string, PerfMetricStats> = {};
  for (const [key, acc] of accumulators.entries()) {
    metrics[key] = {
      count: acc.count,
      totalMs: Number(acc.totalMs.toFixed(2)),
      avgMs: Number((acc.totalMs / Math.max(1, acc.count)).toFixed(3)),
      maxMs: Number(acc.maxMs.toFixed(2)),
    };
  }

  const windowSec = Number((elapsedMs / 1000).toFixed(2));
  const fps = Number((frameCount / Math.max(0.05, elapsedMs / 1000)).toFixed(1));
  const snap: PerfWindowSnapshot = {
    timestampIso: new Date().toISOString(),
    windowSec,
    fps,
    slowFramesOver33ms,
    context: latestContext,
    metrics,
  };

  snapshots = [...snapshots.slice(-(MAX_SNAPSHOTS - 1)), snap];

  // Reset window
  accumulators = new Map();
  frameCount = 0;
  slowFramesOver33ms = 0;
  windowStartMs = now;

  // Stream to Vite dev-server file logger (`logs/trajectory-studio-perf.log`) when running locally
  const isDev =
    typeof import.meta !== 'undefined' &&
    Boolean((import.meta as unknown as { env?: { DEV?: boolean } }).env?.DEV);
  if (isDev && typeof fetch === 'function' && typeof window !== 'undefined') {
    // Only write log file when meaningful work occurred (playing, burns present, or slow frames)
    const totalWorkMs = snap.metrics['frame.work']?.totalMs ?? 0;
    const shouldPersist =
      snap.slowFramesOver33ms > 0 ||
      snap.context.ledgerCount > 0 ||
      snap.context.isPlaying ||
      totalWorkMs > 40;
    if (shouldPersist) {
      try {
        void fetch('/__dev/perf-log', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(snap),
          keepalive: true,
        }).catch(() => {
          // Ignore when running outside Vite dev server
        });
      } catch {
        // Ignore fetch errors
      }
    }
  }

  return snap;
}

export function getPerfSnapshots(): readonly PerfWindowSnapshot[] {
  return snapshots;
}

export function clearPerfSnapshots(): void {
  snapshots = [];
  accumulators = new Map();
  frameCount = 0;
  slowFramesOver33ms = 0;
  windowStartMs = nowMs();
}

export function formatPerfSnapshot(snap: PerfWindowSnapshot): string {
  const c = snap.context;
  const header = `[${snap.timestampIso}] FPS=${snap.fps.toFixed(1)} slow(>33ms)=${snap.slowFramesOver33ms} | model=${c.physicsModelId} sys=${c.bodySystemId} burns=${c.ledgerCount} rpo=${c.hasRpoTarget ? 'yes' : 'no'} playing=${c.isPlaying ? 'yes' : 'no'} gt=${c.groundTrackOpen ? 'open' : 'closed'} prox3d=${c.proxViewMode ? 'on' : 'off'}`;
  const rows = Object.entries(snap.metrics)
    .sort((a, b) => b[1].totalMs - a[1].totalMs)
    .map(
      ([name, m]) =>
        `  ${name.padEnd(30)} count=${String(m.count).padStart(5)}  total=${m.totalMs.toFixed(1).padStart(7)}ms  avg=${m.avgMs.toFixed(2).padStart(7)}ms  max=${m.maxMs.toFixed(1).padStart(6)}ms`
    );
  return [header, ...rows].join('\n');
}

export function formatPerfLogText(items: readonly PerfWindowSnapshot[] = snapshots): string {
  const header = [
    '============================================================',
    'TrajectoryStudio Performance Profile Log',
    `Generated: ${new Date().toISOString()}`,
    `Windows: ${items.length}`,
    '============================================================',
    '',
  ].join('\n');

  if (items.length === 0) {
    return `${header}(No performance samples recorded yet.)\n`;
  }

  return `${header}${items.map(formatPerfSnapshot).join('\n\n')}\n`;
}

export function downloadPerfLog(): void {
  if (typeof document === 'undefined' || typeof URL === 'undefined') return;
  flushPerfWindow();
  const text = formatPerfLogText();
  const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  a.href = url;
  a.download = `trajectory-studio-perf-${stamp}.log`;
  a.click();
  URL.revokeObjectURL(url);
}

if (typeof window !== 'undefined') {
  (window as unknown as Record<string, unknown>).__TRAJECTORY_PERF__ = {
    getSnapshots: getPerfSnapshots,
    formatText: formatPerfLogText,
    download: downloadPerfLog,
    clear: clearPerfSnapshots,
    flushNow: () => flushPerfWindow(),
  };
}
