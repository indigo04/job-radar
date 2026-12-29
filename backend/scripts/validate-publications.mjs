// Exercise per-posting delivery and grouped dashboard reads against the isolated database.
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import {
  fixtures,
  getSource,
  withIngestionFixture,
} from './ingestion-http-fixture.mjs';

const readKey = randomBytes(32).toString('hex');
Object.assign(process.env, {
  JOBS_READ_API_KEY: readKey,
  FRONTEND_URL: 'http://localhost:3000',
  NOTIFICATIONS_ENABLED: 'true',
  NOTIFICATION_MIN_SCORE: '50',
  NOTIFICATION_EMAIL: 'owner@example.test',
  RESEND_FROM: 'alerts@example.test',
  RESEND_API_KEY: 'test',
  TELEGRAM_CHAT_ID: '123456',
  TELEGRAM_BOT_TOKEN: '123:local',
});

const local = globalThis.fetch;
const messages = [];
globalThis.fetch = async (url, options) => {
  messages.push(JSON.parse(options.body).text);
  if (url === 'https://api.resend.com/emails')
    return Response.json({ id: 'receipt' });
  assert.equal(url, 'https://api.telegram.org/bot123:local/sendMessage');
  return Response.json({ ok: true, result: { message_id: 42 } });
};

await withIngestionFixture(
  async ({ prisma, persistence, baseUrl, notifications }) => {
    assert.equal(new URL(baseUrl).hostname, '127.0.0.1');
    const read = async (path) => {
      const res = await local(baseUrl + '/jobs' + path, {
        headers: { authorization: 'Bearer ' + readKey },
        redirect: 'error',
      });
      assert.equal(res.status, 200);
      return res.json();
    };
    const dou = await getSource('DOU');
    const djinni = await getSource('DJINNI');
    const sources = [dou, djinni, dou];
    const rows = sources.map(({ name }, i) => ({
      ...fixtures.get(name)[i],
      company: 'Orbit',
      title: 'Software Developer',
      category: 'OTHER',
      description: 'Build web applications with React.',
      experienceYears: undefined,
      seniority: 'UNKNOWN',
      englishLevel: 'UNKNOWN',
      location: undefined,
      workFormat: 'UNKNOWN',
      publishedAt: new Date(Date.UTC(2026, 0, i + 2) - 60_000).toISOString(),
      skills: ['React', 'Java'],
    }));
    const ids = [];
    try {
      for (const [i, job] of rows.entries()) {
        const at = new Date(Date.UTC(2026, 0, i + 2));
        const persist = (time) =>
          prisma.$transaction((tx) =>
            persistence.persist(tx, sources[i], [job], time),
          );
        assert.equal((await persist(at)).jobsCreated, 1);
        assert.equal((await persist(new Date(+at + 1000))).jobsSkipped, 1);
        const result = await read('?pageSize=1&sort=newest');
        assert.equal(result.total, 1);
        assert.equal(result.hasNext, false);
        const card = result.items[0];
        ids.unshift(card.id);
        assert.equal(card.activityAt, i ? at.toISOString() : null);
        assert.deepEqual(
          card.publications.map((p) => p.id),
          ids,
        );
        assert.equal(card.publications[0].url, job.url);
        await notifications.poll();
        assert.equal(messages.length, (i + 1) * 2);
        for (const text of messages.slice(-2)) {
          assert.ok(text.includes(job.url));
          assert.ok(text.includes('/jobs/' + card.id));
        }
      }
      assert.equal(new Set(ids).size, 3);
      const page = await read('?source=DJINNI');
      assert.equal(page.total, 1);
      assert.equal(page.items[0].id, ids[1]);
      assert.equal(page.items[0].publications.length, 3);
      for (const id of ids) {
        const detail = await read('/' + id);
        assert.equal(detail.id, id);
        assert.deepEqual(detail.publications, page.items[0].publications);
      }
      assert.equal((await read('?page=2&pageSize=1')).items.length, 0);
      await prisma.job.update({
        where: { id: ids[0] },
        data: { isActive: false },
      });
      assert.equal((await read('/' + ids[2])).publications.length, 2);
      console.log(
        'One card, three original links, six mock deliveries and no alerts on repeat imports.',
      );
    } finally {
      await prisma.notification.deleteMany({
        where: {
          job: {
            OR: rows.map((row, i) => ({
              sourceId: sources[i].id,
              externalId: row.externalId,
            })),
          },
        },
      });
    }
  },
);
