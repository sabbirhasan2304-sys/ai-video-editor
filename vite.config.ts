import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';

const target = `http://localhost:${process.env.PORT ?? 4000}`;
export default defineConfig({
  root: 'web',
  plugins: [react()],
  build: {outDir: '../dist', emptyOutDir: true, chunkSizeWarningLimit: 4000},
  server: {
    port: 5173,
    host: true,
    proxy: {
      '/api': target,
      '/media': target,
      '/preview': target,
      '/thumbs': target,
      '/output': target,
      '/luts': target,
      '/library': target,
      '/ws': {target: target.replace('http', 'ws'), ws: true},
    },
  },
});
