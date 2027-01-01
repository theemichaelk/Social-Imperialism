import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';

// Output goes straight into the desktop app so `npm start` works without a build step.
export default defineConfig({
  plugins: [react()],
  base: './',
  server: { port: 5173, strictPort: true },
  build: {
    outDir: path.resolve(__dirname, '../video-editor'),
    emptyOutDir: true,
    chunkSizeWarningLimit: 900,
  },
});
