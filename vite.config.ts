import fs from 'node:fs';
import path from 'node:path';
import {defineConfig, type Plugin} from 'vite';
import react from '@vitejs/plugin-react';
import {config, ROOT} from './server/config.mjs';
import {remotionStatus} from './server/optional.mjs';

// The frame-exact Remotion preview is included only when the optional Remotion renderer is installed
// (npm run remotion:install). Without it the module is a stub and the editor uses its built-in preview,
// so a build never needs Remotion. scripts/start.mjs rebuilds when Remotion is installed or removed.
const withRemotion = remotionStatus({root: ROOT}).installed;
const STUB = '\0remotion-preview-stub';
function remotionPreview(): Plugin {
  return {
    name: 'studio-remotion-preview',
    resolveId(id) {
      if (id !== 'virtual:remotion-preview') return null;
      return withRemotion ? path.join(ROOT, 'remotion', 'Preview.tsx') : STUB;
    },
    load(id) {
      return id === STUB ? 'export default null;' : null;
    },
    // lets `npm start` see whether this build contains the Remotion preview
    generateBundle() {
      this.emitFile({type: 'asset', fileName: 'build-info.json', source: JSON.stringify({remotionPreview: withRemotion})});
    },
  };
}

// dev server (npm run dev) proxies API, media and WebSocket calls to the Studio server
const target = config.internalUrl;
export default defineConfig({
  root: 'web',
  plugins: [remotionPreview(), react()],
  define: {__REMOTION_PREVIEW__: JSON.stringify(withRemotion)},
  // one copy of React for the editor and the optional Remotion packages in remotion/node_modules
  resolve: {dedupe: ['react', 'react-dom']},
  build: {outDir: '../dist', emptyOutDir: true, chunkSizeWarningLimit: 4000},
  server: {
    port: config.webPort,
    // same interface as the Studio server: private to this computer unless STUDIO_HOST says otherwise
    host: config.host,
    fs: {allow: [ROOT, ...(fs.existsSync(path.join(ROOT, 'remotion', 'node_modules')) ? [path.join(ROOT, 'remotion', 'node_modules')] : [])]},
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
