import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { gunzipSync } from 'node:zlib';

const run = promisify(execFile);

/** Receive real SDK batches, including the final flush of a short-lived CLI. */
test('only the backend exports traces and collection metrics', async (t) => {
  const batches = [];
  const collector = createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    batches.push({
      url: req.url,
      key: req.headers['x-api-key'],
      secret: req.headers['x-api-secret'],
      data: JSON.parse(gunzipSync(Buffer.concat(chunks)).toString()),
    });
    res.writeHead(200).end('{}');
  });
  collector.listen(0, '127.0.0.1');
  await once(collector, 'listening');
  t.after(() => collector.close());

  // Do not inherit shell credentials or load app-specific .env files.
  const options = {
    cwd: import.meta.dirname,
    timeout: 15000,
    env: {
      NODE_ENV: 'production',
      OBSERVE_ENABLED: 'true',
      OBSERVE_APP_KEY: 'test-key',
      OBSERVE_APP_SECRET: 'test-secret',
      OBSERVE_ENDPOINT: 'http://127.0.0.1:' + collector.address().port,
      DATABASE_URL: 'postgresql://test@127.0.0.1:1/test',
      SCRAPER_ENABLED_SOURCES: 'DOU',
      SCRAPER_SCHEDULER_ENABLED: 'false',
      SCRAPE_INTERVAL_MINUTES: '15',
    },
  };
  const cli = resolve('scraper/dist/main.js');
  await run(process.execPath, [cli, 'plan'], options);
  assert.equal(batches.length, 0);
  await run(
    process.execPath,
    [resolve('backend/test/observe.http.mjs')],
    options,
  );
  const http = JSON.stringify(batches.map((b) => b.data));
  assert.match(http, /jobradar-backend/);
  assert.match(http, /getHello/);
  assert.match(http, /401/);
  assert.doesNotMatch(
    http,
    /private-marker|12345678-1234-4123-8123-123456789abc|auth\/me|internal\/sources/,
  );
  assert.match(http, /internal\/scrape-runs\/acquire/);
  assert.match(http, /scrape_sources/);
  assert.match(http, /scrape_created/);
  assert.match(http, /JOBICO/);
  const start = batches.length;
  // JOBICO is disabled locally. The skipped run exits with status 1 and performs no collection.
  await assert.rejects(
    run(process.execPath, [cli, 'once', 'jobico'], options),
    (error) => error.code === 1 && error.stdout.includes('SKIPPED'),
  );
  assert.equal(batches.length, start);
  for (const batch of batches) {
    assert.equal(batch.url, '/applications/telemetry');
    assert.equal(batch.key, 'test-key');
    assert.equal(batch.secret, 'test-secret');
    assert.doesNotMatch(JSON.stringify(batch.data), /test-secret|test-key/);
  }
});
