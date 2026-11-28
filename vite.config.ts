import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { diagnosticsFileLoggerPlugin } from './scripts/diagnosticsPlugin.mjs';

export default defineConfig({
  plugins: [react(), tailwindcss(), diagnosticsFileLoggerPlugin()],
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
});
