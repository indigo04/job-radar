// Exercise transaction boundaries, competing workers and channel retries on the isolated database.
import assert from 'node:assert/strict';
import {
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
const calls = [];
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

await withIngestionFixture(
  async ({ prisma, persistence, matching, notifications }) => {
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
        experienceYears: undefined,
        seniority: 'UNKNOWN',
        englishLevel: 'UNKNOWN',
        location: undefined,
        workFormat: 'UNKNOWN',
        skills: tags[index],
      }));
    const observed = new Date();
    const persist = (tx) => persistence.persist(tx, source, jobs, observed);
    const where = {
      job: {
        sourceId: source.id,
        externalId: { in: jobs.map((job) => job.externalId) },
      },
    };
    try {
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
      console.log(
        'Verified 50-point partial match, rollback, replay, concurrent claims, independent retries and deduplication.',
      );
    } finally {
      await prisma.notification.deleteMany({ where });
    }
  },
);
