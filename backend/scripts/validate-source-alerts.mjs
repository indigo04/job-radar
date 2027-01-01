// Exercise the real HTTP, row lock, outbox and worker with local provider stubs.
import assert from 'node:assert/strict';
import { EventEmitter, once } from 'node:events';
import {
  API_KEY,
  createAcquisition,
  createPayload,
  fixtures,
  getSource,
  withIngestionFixture,
} from './ingestion-http-fixture.mjs';

Object.assign(process.env, {
  FRONTEND_URL: 'http://localhost:3000',
  NOTIFICATIONS_ENABLED: 'true',
  NOTIFICATION_MIN_SCORE: '100',
  NOTIFICATION_EMAIL: 'owner@example.test',
  RESEND_FROM: 'alerts@example.test',
  RESEND_API_KEY: 'test',
  TELEGRAM_CHAT_ID: '123456',
  TELEGRAM_BOT_TOKEN: '123:local',
});

const request = globalThis.fetch;
const calls = [];
// Never forward a delivery, even if its URL is unexpected.
globalThis.fetch = async (url, options) => {
  calls.push({ url, ...JSON.parse(options.body) });
  return Response.json({ ok: true, result: { message_id: calls.length } });
};

const failure = {
  status: 'FAILED',
  counts: { fetched: null, normalized: 0, rejected: 0, duplicates: 0 },
  issues: [
    {
      stage: 'FETCH',
      code: 'HTTP_ERROR',
      httpStatus: 503,
      message: 'private URL',
    },
  ],
};
const partial = {
  status: 'PARTIAL',
  counts: { fetched: 2, normalized: 1, rejected: 1, duplicates: 0 },
  issues: [
    {
      stage: 'NORMALIZE',
      code: 'NORMALIZATION_FAILED',
      rawIndex: 1,
      message: 'private data',
    },
  ],
};

await withIngestionFixture(
  async ({ prisma, notifications, watchdog, baseUrl }) => {
    const endpoint = baseUrl + '/internal/scrape-runs/';
    assert.equal(new URL(endpoint).hostname, '127.0.0.1');

    /** Send only to the local fixture and never forward its credentials. */
    async function post(path, payload) {
      const response = await request(endpoint + path, {
        method: 'POST',
        headers: {
          Authorization: 'Bearer ' + API_KEY,
          'Content-Type': 'application/json',
        },
        redirect: 'error',
        signal: AbortSignal.timeout(10_000),
        body: JSON.stringify(payload),
      });
      assert.equal(response.status, 200);
      return response.json();
    }

    /** Race two identical completions and check the source streak after both commit. */
    async function check(source, outcome, expected, trigger = 'LOCAL') {
      const input = createAcquisition(source, trigger);
      const run = await post('acquire', input);
      const jobs =
        outcome === partial
          ? [
              {
                ...fixtures.get(source)[0],
                publishedAt: '2020-01-01T00:00:00.000Z',
              },
            ]
          : [];
      const payload = createPayload({ input, run }, jobs, outcome);
      const complete = () => post(run.runId + '/complete', payload);
      const results = await Promise.all([complete(), complete()]);
      assert.deepEqual(results.map((r) => r.replayed).sort(), [false, true]);
      const state = await getSource(source);
      assert.equal(state.failureCount, expected);
      assert.equal(state.failureSince === null, expected === 0);
      return run.runId;
    }

    // Wait for the automatic worker to drain without manually polling or waking it.
    const events = new EventEmitter();
    const poll = notifications.poll.bind(notifications);
    notifications.poll = async () => {
      const next = await poll();
      if (next === Infinity) events.emit('idle');
      return next;
    };
    const idle = () =>
      once(events, 'idle', { signal: AbortSignal.timeout(15_000) });
    const startup = idle();
    notifications.start();
    await startup;
    await check('DOU', {}, 0);
    await check('DOU', failure, 1);
    await check('DJINNI', failure, 1);
    await check('DOU', partial, 2);
    await check('DJINNI', {}, 0);
    assert.equal(await prisma.notification.count(), 0);

    const [, outage] = await Promise.all([idle(), check('DOU', failure, 3)]);
    assert.equal(calls.length, 1);
    assert.match(calls[0].text, /DOU.*збій збору/);
    assert.match(calls[0].text, /HTTP_ERROR · HTTP 503/);
    await check('DOU', failure, 4);
    assert.equal(await prisma.notification.count(), 1);
    const [, recovery] = await Promise.all([idle(), check('DOU', {}, 0)]);
    await check('DOU', {}, 0);
    assert.equal(calls.length, 2);
    assert.match(calls[1].text, /DOU.*збір відновлено/);
    assert.match(calls[1].text, /поспіль: 4/);
    for (const call of calls) {
      assert.equal(
        call.url,
        'https://api.telegram.org/bot123:local/sendMessage',
      );
      assert.equal(call.chat_id, '123456');
      assert.doesNotMatch(call.text, /private/);
    }
    const rows = await prisma.notification.findMany({
      orderBy: { createdAt: 'asc' },
      select: {
        sourceRunId: true,
        jobId: true,
        channel: true,
        status: true,
        attempts: true,
      },
    });
    assert.deepEqual(
      rows,
      [outage, recovery].map((sourceRunId) => ({
        sourceRunId,
        jobId: null,
        channel: 'TELEGRAM',
        status: 'SENT',
        attempts: 1,
      })),
    );
    // Simulate silence in the isolated database. Both detectors see the same outage.
    const state = () =>
      prisma.scraperMonitor.findUniqueOrThrow({ where: { id: 1 } });
    const lastResult = (await state()).lastResultAt;
    assert.ok(lastResult instanceof Date);
    await watchdog.check();
    assert.equal((await state()).offline, false);
    const stale = new Date(lastResult.getTime() - 2 * 60 * 60_000);
    await prisma.scraperMonitor.update({
      where: { id: 1 },
      data: { lastResultAt: stale },
    });
    // A release overlap leaves recent commits in run history but an old monitor row.
    await watchdog.check();
    assert.deepEqual((await state()).lastResultAt, lastResult);
    assert.equal(await prisma.notification.count(), 2);
    // Age only the automatic runs in this isolated, previously empty test database.
    await prisma.scrapeRun.updateMany({
      where: { trigger: 'LOCAL' },
      data: { startedAt: new Date(stale.getTime() - 1000), finishedAt: stale },
    });
    await prisma.scraperMonitor.update({
      where: { id: 1 },
      data: { lastResultAt: stale },
    });
    await check('DOU', {}, 0, 'MANUAL');
    await Promise.all([idle(), watchdog.check(), watchdog.check()]);
    assert.equal((await state()).offline, true);
    assert.equal(calls.length, 3);
    assert.match(calls[2].text, /немає результатів автоматичного збору/);
    await check('DOU', {}, 0, 'MANUAL');
    assert.deepEqual((await state()).lastResultAt, stale);
    await watchdog.check();
    assert.equal(
      await prisma.notification.count({ where: { isMonitor: true } }),
      1,
    );

    // A completed failure still proves GitHub is running. A second runner cannot recover twice.
    await Promise.all([idle(), check('DOU', failure, 1, 'GITHUB_ACTIONS')]);
    await check('DJINNI', {}, 0);
    assert.equal((await state()).offline, false);
    assert.ok((await state()).lastResultAt > stale);
    assert.equal(calls.length, 4);
    assert.match(calls[3].text, /автоматичний збір відновлено/);
    assert.match(calls[3].text, /GitHub Actions/);
    for (const call of calls.slice(2)) {
      assert.equal(
        call.url,
        'https://api.telegram.org/bot123:local/sendMessage',
      );
      assert.equal(call.chat_id, '123456');
    }
    assert.equal(
      await prisma.notification.count({
        where: {
          isMonitor: true,
          channel: 'TELEGRAM',
          status: 'SENT',
          attempts: 1,
          sourceRunId: null,
          jobId: null,
        },
      }),
      2,
    );
    assert.equal(await prisma.notification.count(), 4);
  },
);
console.log(
  'Source and scraper alerts passed with one simulated warning and recovery each.',
);
