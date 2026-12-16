// Exercise the HTTP read contract against seeded records in the isolated ingestion database.
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import {
  API_KEY,
  fixtures,
  getSource,
  withIngestionFixture,
} from './ingestion-http-fixture.mjs';

const readKey = randomBytes(32).toString('hex');
process.env.JOBS_READ_API_KEY = readKey;

await withIngestionFixture(async ({ prisma, persistence, baseUrl }) => {
  const source = await getSource('DOU');
  const jobs = fixtures.get('DOU').slice(0, 3);
  await prisma.$transaction((tx) =>
    persistence.persist(tx, source, jobs, new Date()),
  );
  const rows = await prisma.job.findMany({ orderBy: { id: 'asc' } });
  const [first, next, inactive] = rows;
  await prisma.job.update({
    where: { id: first.id },
    data: { title: 'Vacancy 50%_ match', matchScore: 91 },
  });
  await prisma.job.update({
    where: { id: next.id },
    data: { title: 'Vacancy 500X match', matchScore: null },
  });
  await prisma.job.update({
    where: { id: inactive.id },
    data: { isActive: false },
  });

  const get = (path, key = readKey) =>
    fetch(baseUrl + path, { headers: { authorization: 'Bearer ' + key } });
  assert.equal((await fetch(baseUrl + '/jobs')).status, 401);
  assert.equal((await get('/jobs', API_KEY)).status, 401);
  assert.equal((await get('/profile')).status, 401);
  assert.equal((await get('/internal/health')).status, 401);
  const response = await get('/jobs?pageSize=1');
  assert.equal(response.status, 200);
  assert.match(response.headers.get('cache-control'), /no-store/);
  const page = await response.json();
  assert.equal(page.total, 2);
  assert.ok(Array.isArray(page.items[0].skills));
  assert.equal(page.hasNext, true);
  assert.equal(page.items[0].id, first.id);
  assert.ok(!('description' in page.items[0]));
  const last = await (await get('/jobs?pageSize=1&page=2')).json();
  assert.equal(last.hasNext, false);
  assert.equal(last.items[0].id, next.id);
  const search = await (await get('/jobs?q=50%25_&source=DOU')).json();
  assert.equal(search.total, 1);
  assert.deepEqual(
    search.items.map((row) => row.id),
    [first.id],
  );
  const detail = await (await get('/jobs/' + first.id)).json();
  assert.equal(detail.description, first.description);
  assert.equal(detail.url, first.url);
  assert.deepEqual(detail.matchDetails, first.matchDetails);
  assert.ok(Array.isArray(detail.skills));
  assert.equal((await get('/jobs/' + inactive.id)).status, 404);
  assert.equal((await get('/jobs/' + randomUUID())).status, 404);
  assert.equal((await get('/jobs/no-uuid')).status, 400);
  assert.equal((await get('/jobs?pageSize=101')).status, 400);
  console.log(
    'Verified vacancy reads, isolated credentials, pagination, filters and details over HTTP.',
  );
});
