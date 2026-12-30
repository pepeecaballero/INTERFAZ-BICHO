import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  plugins: [react()],
  base: './',
  publicDir: 'simulador/public',
  build: {
    chunkSizeWarningLimit: 1500,
    rollupOptions: {
      input: {
        panel: fileURLToPath(new URL('./index.html', import.meta.url)),
        simulador: fileURLToPath(new URL('./simulador/index.html', import.meta.url)),
      },
    },
  },
});
