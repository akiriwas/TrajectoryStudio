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
