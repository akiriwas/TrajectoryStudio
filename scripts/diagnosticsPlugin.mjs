import fs from 'node:fs';
import path from 'node:path';

/**
 * Vite dev-server-only middleware that appends browser & Web Worker diagnostics
 * sent to POST /__dev/diagnostics-log directly into `logs/trajectory-studio.log`.
 * Never included in production static bundles.
 */
export function diagnosticsFileLoggerPlugin() {
  return {
    name: 'trajectory-studio-diagnostics-file-logger',
    apply: 'serve',
    configureServer(server) {
      const logsDir = path.resolve(server.config.root, 'logs');
      const logFilePath = path.join(logsDir, 'trajectory-studio.log');
      const perfLogFilePath = path.join(logsDir, 'trajectory-studio-perf.log');

      server.middlewares.use('/__dev/perf-log', (req, res, next) => {
        if (req.method !== 'POST') {
          next();
          return;
        }
        let body = '';
        req.on('data', (chunk) => {
          if (body.length < 128_000) body += chunk.toString('utf8');
        });
        req.on('end', () => {
          try {
            const snap = JSON.parse(body);
            fs.mkdirSync(logsDir, { recursive: true });
            const c = snap.context ?? {};
            const header = `[${snap.timestampIso ?? new Date().toISOString()}] FPS=${Number(snap.fps ?? 0).toFixed(1)} slow(>33ms)=${snap.slowFramesOver33ms ?? 0} | model=${c.physicsModelId ?? '?'} sys=${c.bodySystemId ?? '?'} burns=${c.ledgerCount ?? 0} rpo=${c.hasRpoTarget ? 'yes' : 'no'} playing=${c.isPlaying ? 'yes' : 'no'} gt=${c.groundTrackOpen ? 'open' : 'closed'} prox3d=${c.proxViewMode ? 'on' : 'off'}`;
            const rows = Object.entries(snap.metrics ?? {})
              .sort((a, b) => (b[1]?.totalMs ?? 0) - (a[1]?.totalMs ?? 0))
              .map(
                ([name, m]) =>
                  `  ${name.padEnd(30)} count=${String(m.count ?? 0).padStart(5)}  total=${Number(m.totalMs ?? 0).toFixed(1).padStart(7)}ms  avg=${Number(m.avgMs ?? 0).toFixed(2).padStart(7)}ms  max=${Number(m.maxMs ?? 0).toFixed(1).padStart(6)}ms`
              );
            fs.appendFileSync(perfLogFilePath, `${[header, ...rows].join('\n')}\n\n`, 'utf8');
            res.statusCode = 204;
            res.end();
          } catch {
            res.statusCode = 400;
            res.end();
          }
        });
      });

      server.middlewares.use('/__dev/diagnostics-log', (req, res, next) => {
        if (req.method !== 'POST') {
          next();
          return;
        }
        let body = '';
        req.on('data', (chunk) => {
          if (body.length < 64_000) body += chunk.toString('utf8');
        });
        req.on('end', () => {
          try {
            const entry = JSON.parse(body);
            fs.mkdirSync(logsDir, { recursive: true });
            const lines = [
              `[${entry.timestampIso ?? new Date().toISOString()}] [${String(entry.level ?? 'info').toUpperCase()}] [${entry.source ?? 'app'}] ${entry.code ?? 'EVENT'}: ${entry.message ?? ''}`,
            ];
            if (entry.details && Object.keys(entry.details).length > 0) {
              lines.push(`  details: ${JSON.stringify(entry.details)}`);
            }
            if (entry.stack) {
              lines.push(...String(entry.stack).split('\n').map((l) => `  stack: ${l}`));
            }
            fs.appendFileSync(logFilePath, `${lines.join('\n')}\n\n`, 'utf8');
            res.statusCode = 204;
            res.end();
          } catch {
            res.statusCode = 400;
            res.end();
          }
        });
      });
    },
  };
}
