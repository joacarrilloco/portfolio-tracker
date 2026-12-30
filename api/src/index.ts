import { app } from '@azure/functions';
import { createSnapshotService } from './snapshot.ts';

const snapshot = createSnapshotService(fetch, () => new Date(), console.warn);

// The only endpoint. It takes no input and writes nothing.
app.http('snapshot', {
  route: 'snapshot',
  methods: ['GET'],
  authLevel: 'anonymous',
  handler: async () => ({
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'public, max-age=900' },
    body: await snapshot(),
  }),
});
