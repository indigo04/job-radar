// Exercise transaction boundaries, competing workers and channel retries on the isolated database.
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
  NOTIFICATION_MIN_SCORE: '50',
  NOTIFICATION_EMAIL: 'owner@example.test',
  RESEND_FROM: 'alerts@example.test',
  RESEND_API_KEY: 'test',
  TELEGRAM_CHAT_ID: '123456',
  TELEGRAM_BOT_TOKEN: '123:local',
});
const {TelegramController}=await import('../dist/notifications/telegram.controller.js');
const calls = [];
const request = globalThis.fetch;
// Intercept all delivery traffic in this validator process, including unexpected targets.
globalThis.fetch = async (url, options) => {
  calls.push({ url, options });
  if (url === 'https://api.resend.com/emails')
    return Response.json({ id: 'receipt' });
  assert.equal(url, 'https://api.telegram.org/bot123:local/sendMessage');
  if (calls.filter((call) => call.url === url).length === 1)
    return Response.json({ ok: false }, { status: 429 });
  return Response.json({ ok: true, result: { message_id: 42 } });
};

/** Verify that a committed HTTP import wakes a worker whose startup scan found no work. */
async function verifyAutomaticDelivery(
  { baseUrl, prisma, notifications },
  job,
) {
  const endpoint = baseUrl + '/internal/scrape-runs/';
  assert.equal(new URL(endpoint).hostname, '127.0.0.1');
  const before = calls.length;
  const idle = new EventEmitter();
  const poll = notifications.poll.bind(notifications);
  // Observe the real timer rather than forcing a poll or guessing when the scan finishes.
  notifications.poll = async () => {
    const next = await poll();
    if (next === Infinity) idle.emit('idle');
    return next;
  };
  const waitForIdle = () =>
    once(idle, 'idle', { signal: AbortSignal.timeout(15_000) });

  /** Only the test server can receive the fixture's temporary scraper credential. */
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

  /** Repeat the completion with the same lease to exercise a lost acknowledgement. */
  async function ingest(posting = job) {
    const input = createAcquisition('DJINNI', 'LOCAL');
    const run = await post('acquire', input);
    const payload = createPayload({ input, run }, [posting]);
    const path = run.runId + '/complete';
    const result = await post(path, payload);
    assert.equal(result.replayed, false);
    assert.equal((await post(path, payload)).replayed, true);
    return result.persistence.jobsCreated;
  }

  const startup = waitForIdle();
  notifications.start();
  await startup;
  assert.equal(calls.length, before);
  const [, created] = await Promise.all([waitForIdle(), ingest()]);
  assert.equal(created, 1);
  assert.equal(await ingest(), 0);
  const receipts = await prisma.notification.findMany({
    where: { job: { externalId: job.externalId } },
    select: { channel: true, status: true, attempts: true },
    orderBy: { channel: 'asc' },
  });
  assert.deepEqual(receipts, [
    { channel: 'EMAIL', status: 'SENT', attempts: 1 },
    { channel: 'TELEGRAM', status: 'SENT', attempts: 1 },
  ]);
  assert.equal(calls.length, before + 2);
  assert.ok(
    calls
      .slice(before)
      .every(({ options }) => JSON.parse(options.body).text.includes(job.url)),
  );

  // A previously undated job must not trigger when old metadata first appears.
  // A genuine republication wakes an idle worker without inserting another job.
  const old = {...job, publishedAt: new Date(Date.now() - 27 * 86_400_000).toISOString()};
  await Promise.all([waitForIdle(), ingest(old)]);
  assert.equal(calls.length, before + 2);
  const renewed = {...job, publishedAt: new Date(Date.now() - 60_000).toISOString()};
  const [, inserted] = await Promise.all([waitForIdle(), ingest(renewed)]);
  assert.equal(inserted, 0);
  assert.equal(calls.length, before + 4);
  assert.equal(await ingest(renewed), 0);
  const deliveries = await prisma.notification.findMany({
    where: { job: { externalId: job.externalId }, publicationKey: renewed.publishedAt },
    select: { channel: true, status: true, attempts: true },
    orderBy: { channel: 'asc' },
  });
  assert.deepEqual(deliveries, receipts);
}

await withIngestionFixture(
  async ({ baseUrl, prisma, persistence, matching, notifications }) => {
    const source = await getSource('DJINNI');
    const tags = [['React', 'Java'], [], ['React', 'Java', 'Python']];
    const jobs = fixtures
      .get('DJINNI')
      .slice(0, 3)
      .map((job, index) => ({
        ...job,
        title: 'Software Developer',
        category: 'OTHER',
        description: 'Build web applications',
        publishedAt: undefined,
        experienceYears: undefined,
        seniority: 'UNKNOWN',
        englishLevel: 'UNKNOWN',
        location: undefined,
        workFormat: 'UNKNOWN',
        skills: tags[index],
      }));
    const observed = new Date();
    const next = fixtures.get('DJINNI')[3];
    const automatic = {
      ...jobs[0],
      externalId: next.externalId,
      url: next.url,
    };
    const persist = (tx) => persistence.persist(tx, source, jobs, observed);
    const where = {
      job: {
        sourceId: source.id,
        externalId: { in: [...jobs, automatic].map((job) => job.externalId) },
      },
    };
    try {
      // A late first discovery stays searchable but must not generate historical mail.
      // Keep the same external ID across attempts and roll back each boundary case.
      for (const [ageMinutes, expected] of [[27*1440, 0],[26, 0],[25, 2],[-6, 0],[-5, 2]]) {
        const rollback = new Error('end freshness check');
        await assert.rejects(prisma.$transaction(async tx => {
          const provider = {...source, lastSuccessAt: new Date(+observed - 5*60_000)};
          const job = {...automatic, publishedAt: new Date(+observed - ageMinutes*60_000).toISOString()};
          const counts = await persistence.persist(tx,provider,[job],observed);
          assert.equal(counts.jobsCreated,1);
          assert.equal(await tx.notification.count(),expected);
          assert.equal((await persistence.persist(tx,provider,[job],observed)).jobsSkipped,1);
          assert.equal(await tx.notification.count(),expected);
          throw rollback;
        }), error => error === rollback);
      }
      await assert.rejects(
        prisma.$transaction(async (tx) => {
          await persist(tx);
          assert.equal(await tx.notification.count(), 2);
          await notifications.poll();
          assert.equal(calls.length, 0);
          throw new Error('test rollback');
        }),
        /test rollback/,
      );
      assert.equal(await prisma.notification.count(), 0);
      assert.equal(await prisma.job.count(), 0);
      assert.equal((await prisma.$transaction(persist)).jobsCreated, 3);
      const first = await prisma.job.findFirstOrThrow({
        where: { externalId: jobs[0].externalId },
      });
      assert.equal(first.matchScore, 50);
      assert.equal((await prisma.$transaction(persist)).jobsSkipped, 3);
      await matching.rescore();
      const rows = await prisma.notification.findMany();
      assert.equal(rows.length, 2);
      assert.ok(
        rows.every((row) => row.jobId === first.id && row.status === 'PENDING'),
      );
      assert.equal(calls.length, 0);
      await Promise.all([notifications.poll(), notifications.poll()]);
      assert.equal(calls.length, 2);
      assert.equal(
        await prisma.notification.count({
          where: { channel: 'EMAIL', status: 'SENT', attempts: 1 },
        }),
        1,
      );
      assert.equal(
        await prisma.notification.count({
          where: { channel: 'TELEGRAM', status: 'PENDING', attempts: 1 },
        }),
        1,
      );
      const retry = await prisma.notification.findFirstOrThrow({
        where: { ...where, status: 'PENDING' },
      });
      assert.equal(await notifications.poll(), retry.availableAt.getTime());
      assert.equal(calls.length, 2);
      await prisma.notification.updateMany({
        where: { ...where, status: 'PENDING' },
        data: { availableAt: new Date(0) },
      });
      await notifications.poll();
      assert.equal(
        await prisma.notification.count({
          where: { status: 'SENT', sentAt: { not: null } },
        }),
        2,
      );
      assert.equal(calls.length, 3);
      assert.equal(
        calls.filter((call) => call.url.includes('resend.com')).length,
        1,
      );
      assert.ok(
        calls.every(
          (call) =>
            JSON.parse(call.options.body).text.includes(first.url) &&
            JSON.parse(call.options.body).text.includes(
              'http://localhost:3000/jobs/',
            ),
        ),
      );
      await prisma.$transaction(persist);
      // An empty outbox must leave both Railway and Neon free to sleep.
      assert.equal(await notifications.poll(), Infinity);
      assert.equal(calls.length, 3);
      // Model an unconfirmed Telegram response. Two tabs must yield exactly one
      // additional attempt for the same chat and never touch the email receipt.
      const failed = await prisma.notification.update({
        where: {id:retry.id},
        data: {status:'FAILED',sentAt:null,errorMessage:'Delivery unconfirmed'},
      });
      const review = new TelegramController(
        {owner:async()=>{},checkOrigin:()=>{}},prisma,
        {targets:[{channel:'TELEGRAM',recipient:failed.recipient}]}, notifications,
      );
      const [receipt]=await review.list();
      assert.equal(receipt.status,'FAILED');
      assert.equal(receipt.retried,false);
      assert.equal(Object.hasOwn(receipt,'recipient'),false);
      const resend=()=>review.retry('owner','local',{
        id:receipt.id,updatedAt:receipt.updatedAt,confirmedMissing:true,
      });
      const attempts=await Promise.allSettled([resend(),resend()]);
      assert.equal(attempts.filter(r=>r.status==='fulfilled').length,1);
      assert.equal(attempts.find(r=>r.status==='rejected').reason.getStatus(),409);
      await notifications.poll();
      const [delivered]=await review.list();
      assert.equal(delivered.status,'SENT');
      assert.equal(delivered.retried,true);
      assert.equal(calls.length,4);
      assert.equal(calls[3].url,'https://api.telegram.org/bot123:local/sendMessage');
      await verifyAutomaticDelivery(
        { baseUrl, prisma, notifications },
        automatic,
      );
      console.log(
        'Verified 50-point partial match, rollback, replay, concurrent claims, independent retries, automatic delivery after idle and deduplication.',
      );
    } finally {
      await notifications.onModuleDestroy();
      await prisma.notification.deleteMany({ where });
    }
  },
);
