import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';
import {config} from './server/config.mjs';

// dev server (npm run dev) proxies API, media and WebSocket calls to the Studio server
const target = config.internalUrl;
export default defineConfig({
  root: 'web',
  plugins: [react()],
  build: {outDir: '../dist', emptyOutDir: true, chunkSizeWarningLimit: 4000},
  server: {
    port: config.webPort,
    // same interface as the Studio server: private to this computer unless STUDIO_HOST says otherwise
    host: config.host,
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
