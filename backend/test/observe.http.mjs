import { TracerService } from '@nestjs/observe';
import { recordCompletion } from '../dist/internal-api/ingestion/scrape-metrics.js';
import assert from 'node:assert/strict';
import { NestFactory } from '@nestjs/core';
import { observeRuntime } from '../dist/observe.js';
import { PrismaService } from '../dist/prisma/prisma.service.js';

// Exercise real Nest hooks without a database connection or a notification worker.
PrismaService.prototype.onModuleInit = async () => {};
const { root, instrument } = observeRuntime(process.env);
const app = await NestFactory.create(root, { instrument, logger: false });
app.setGlobalPrefix('api/v1');
await app.listen(0, '127.0.0.1');
try {
  recordCompletion(app.get(TracerService), {
    source: 'JOBICO',
    status: 'SUCCESS',
    durationMs: 42,
    replayed: false,
    counts: { normalized: 3, rejected: 0 },
    persistence: { jobsCreated: 2 },
    requestId: 'private-marker-id',
  });
  const base = (await app.getUrl()) + '/api/v1';
  const headers = {
    cookie: 'jr_session=private-marker-cookie',
    authorization: 'Bearer private-marker-header',
    'content-type': 'application/json',
  };
  const get = (path) => fetch(base + path, { headers });
  assert.equal((await get('/?q=private-marker-search')).status, 200);
  assert.equal(
    (await get('/jobs/12345678-1234-4123-8123-123456789abc')).status,
    401,
  );
  assert.equal((await get('/auth/me?code=private-marker-code')).status, 503);
  assert.equal((await get('/private-marker-path')).status, 404);
  const probe = await fetch(base + '/internal/sources', {
    headers: { 'user-agent': 'JobRadar-Health' },
  });
  assert.equal(probe.status, 401);
  const result = await fetch(base + '/internal/scrape-runs/acquire', {
    method: 'POST',
    headers,
    body: JSON.stringify({ leaseToken: 'private-marker-body' }),
  });
  assert.equal(result.status, 401);
} finally {
  await app.close();
}
