import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { diagnosticsFileLoggerPlugin } from './scripts/diagnosticsPlugin.mjs';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', '');
  const rawAllowed = env.VITE_ALLOWED_HOSTS?.trim();
  const allowedHosts: true | string[] | undefined = !rawAllowed
    ? undefined
    : rawAllowed === 'true'
      ? true
      : rawAllowed
          .split(',')
          .map((h) => h.trim())
          .filter(Boolean);

  return {
    plugins: [react(), tailwindcss(), diagnosticsFileLoggerPlugin()],
    ...(allowedHosts
      ? {
          server: { allowedHosts },
          preview: { allowedHosts },
        }
      : {}),
    optimizeDeps: {
      esbuildOptions: {
        target: 'es2022',
      },
    },
    worker: {
      format: 'es',
    },
    build: {
      target: 'es2022',
      sourcemap: true,
    },
  };
});
