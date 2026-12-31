// Exercise per-posting delivery and grouped dashboard reads against the isolated database.
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import {
  API_KEY,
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
      // Exercise protected page checks against the same three grouped postings.
      const post = async (action, body) => {
        const response = await local(
          baseUrl + '/internal/publications/' + action,
          {
            method: 'POST',
            redirect: 'error',
            headers: {
              authorization: 'Bearer ' + API_KEY,
              'content-type': 'application/json',
            },
            body: JSON.stringify(body),
          },
        );
        assert.equal(response.status, 200);
        return response.json();
      };
      const due = () => post('due', { source: 'DOU' });
      const { targets } = await due();
      assert.deepEqual(
        targets.map((row) => row.id),
        [ids[2], ids[0]],
      );
      const checks = targets.map((target, i) => ({
        ...target,
        result: i ? 'CLOSED' : 'UNKNOWN',
      }));
      assert.deepEqual(await post('report', { source: 'DJINNI', checks }), {
        applied: 0,
      });
      const report = () => post('report', { source: 'DOU', checks });
      assert.deepEqual(await report(), { applied: 2 });
      assert.deepEqual(await report(), { applied: 0 });
      assert.deepEqual(await due(), { targets: [] });
      assert.deepEqual(
        (await read('/' + ids[2])).publications.map((p) => p.id),
        ids.slice(1),
      );
      assert.equal((await read('')).total, 1);
      // A permalink remains readable after closure, with only live alternatives.
      const partial = await read('/' + ids[0]);
      assert.ok(partial.closedAt);
      assert.deepEqual(
        partial.publications.map((p) => p.id),
        ids.slice(1),
      );
      assert.equal(
        partial.history.filter((e) => e.kind === 'CLOSED').length,
        1,
      );
      assert.equal((await read('?view=archive&source=DJINNI')).total, 0);
      assert.equal((await read('?view=archive&q=Orbit')).items[0].id, ids[0]);
      // Advance a day for the inconclusive visit and confirm the last two closures.
      const yesterday = new Date(Date.now() - 86_400_000);
      await prisma.job.update({
        where: { id: ids[2] },
        data: { statusCheckedAt: yesterday },
      });
      assert.deepEqual(await report(), { applied: 0 });
      for (const source of ['DOU', 'DJINNI']) {
        const next = await post('due', { source });
        assert.equal(next.targets.length, 1);
        assert.deepEqual(
          await post('report', {
            source,
            checks: [{ ...next.targets[0], result: 'CLOSED' }],
          }),
          { applied: 1 },
        );
        assert.equal((await read('')).total, source === 'DOU' ? 1 : 0);
      }
      const archive = await read('?view=archive&pageSize=1');
      assert.equal(archive.total, 1);
      assert.equal(archive.items[0].publications.length, 3);
      assert.deepEqual((await read('/' + ids[1])).publications, []);
      // Simulate a feed return that has already aged past the six-hour threshold.
      const observed = new Date(Date.now() - 7 * 3_600_000);
      const result = await prisma.$transaction((tx) =>
        persistence.persist(tx, dou, [rows[2]], observed),
      );
      assert.equal(result.jobsUpdated, 1);
      assert.deepEqual(await report(), { applied: 0 });
      assert.equal((await read('/' + ids[0])).publications.length, 1);
      const returned = await due();
      assert.equal(returned.targets.length, 1);
      assert.equal(returned.targets[0].lastSeenAt, observed.toISOString());
      assert.equal(returned.targets[0].statusCheckedAt, null);
      assert.deepEqual(
        await post('report', {
          source: 'DOU',
          checks: [{ ...returned.targets[0], result: 'LISTED' }],
        }),
        { applied: 1 },
      );
      assert.deepEqual(await due(), { targets: [] });
      assert.equal((await read('')).total, 1);
      const reopened = await read('/' + ids[0]);
      assert.equal(reopened.closedAt, null);
      assert.equal(
        reopened.history.filter((e) => e.kind === 'REOPENED').length,
        1,
      );
      assert.equal(
        (await read('?view=archive')).items[0].publications.length,
        2,
      );
      // A date advance of one day on the same provider ID records one renewal.
      const renewed = {
        ...rows[2],
        publishedAt: new Date(
          Date.parse(rows[2].publishedAt) + 86_400_000,
        ).toISOString(),
      };
      for (let i = 0; i < 2; i++)
        await prisma.$transaction((tx) =>
          persistence.persist(tx, dou, [renewed], new Date()),
        );
      const history = (await read('/' + ids[0])).history;
      const renewals = history.filter((event) => event.kind === 'REPUBLISHED');
      assert.equal(renewals.length, 1);
      assert.equal(renewals[0].previousPublishedAt, rows[2].publishedAt);
      assert.equal(renewals[0].publishedAt, renewed.publishedAt);
      await notifications.poll();
      assert.equal(messages.length, 6);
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
