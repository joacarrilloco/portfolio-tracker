import { defineConfig, type Plugin } from 'vite';
import { createSnapshotService } from './api/src/snapshot.ts';

/** Runs the real API code inside the dev server, so local work needs no Azure tools. */
function localApi(): Plugin {
  const snapshot = createSnapshotService(fetch, () => new Date(), console.warn);
  const handler = (_req: unknown, res: import('node:http').ServerResponse) => {
    snapshot().then(
      body => res.setHeader('Content-Type', 'application/json').end(body),
      error => { res.statusCode = 503; res.end(String(error)); },
    );
  };
  return {
    name: 'local-api',
    configureServer: server => void server.middlewares.use('/api/snapshot', handler),
    configurePreviewServer: server => void server.middlewares.use('/api/snapshot', handler),
  };
}

export default defineConfig({ plugins: [localApi()], build: { target: 'es2022' } });
