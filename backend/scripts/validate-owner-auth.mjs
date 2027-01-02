// Exercise the compiled auth routes with an isolated PostgreSQL database and a local signing key.
import assert from 'node:assert/strict';
import { generateKeyPairSync, randomUUID, sign } from 'node:crypto';
import { copyFileSync, mkdtempDisposableSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { OAuth2Client } from 'google-auth-library';
import {
  createAcquisition,
  withIngestionFixture,
  fixtures,
  getSource,
} from './ingestion-http-fixture.mjs';

// Only the copy inside this private temporary directory is writable by this test.
using folder = mkdtempDisposableSync(join(tmpdir(), 'jobradar-owner-'));
const profilePath = join(folder.path, 'profile.local.json');
copyFileSync(
  new URL('../matching-profile.example.json', import.meta.url),
  profilePath,
);
process.env.MATCHING_PROFILE_JSON = '';
process.env.MATCHING_PROFILE_PATH = profilePath;
const owner = randomUUID();
const email = owner + '@example.test';
const frontend = 'http://localhost:3000';
const clientId = 'local-validation-client';
Object.assign(process.env, {
  GOOGLE_OWNER_SUB: owner,
  GOOGLE_CLIENT_ID: clientId,
  GOOGLE_CLIENT_SECRET: randomUUID(),
  GOOGLE_REDIRECT_URI: 'http://localhost:4000/api/v1/auth/google/callback',
  FRONTEND_URL: frontend,
});

const { privateKey, publicKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
});
const encode = (value) =>
  Buffer.from(JSON.stringify(value)).toString('base64url');
const claims = new Map();
const states = new Set();

// Replace network calls only. The Google library verifies the signed token and audience.
OAuth2Client.prototype.getFederatedSignonCertsAsync = async () => ({
  certs: { local: publicKey.export({ type: 'spki', format: 'pem' }) },
});
OAuth2Client.prototype.getToken = async ({ code, codeVerifier }) => {
  const attempt = claims.get(code);
  assert.equal(attempt.verifier, codeVerifier);
  const issuedAt = Math.floor(Date.now() / 1000);
  const payload = {
    iss: 'https://accounts.google.com',
    aud: clientId,
    sub: owner,
    email,
    email_verified: true,
    iat: issuedAt,
    exp: issuedAt + 600,
    ...attempt.payload,
  };
  const message =
    encode({ alg: 'RS256', kid: 'local' }) + '.' + encode(payload);
  const signature = sign('RSA-SHA256', Buffer.from(message), privateKey);
  return {
    tokens: { id_token: message + '.' + signature.toString('base64url') },
  };
};

/** Extract just the requested cookie from the response, retaining no unrelated headers. */
function cookie(response, name) {
  const header = response.headers
    .getSetCookie()
    .find((value) => value.startsWith(name + '='));
  assert.match(header, /HttpOnly/i);
  assert.match(header, /SameSite=Lax/i);
  return header.split(';')[0];
}

await withIngestionFixture(async ({ baseUrl, prisma, persistence }) => {
  assert.equal(await prisma.ownerSession.count(), 0);
  const request = (path, options = {}) =>
    fetch(baseUrl + path, { redirect: 'manual', ...options });
  async function attempt(overrides = {}, query = '') {
    const start = await request('/auth/google' + query);
    assert.equal(start.status, 302);
    const flow = cookie(start, 'jr_flow');
    const url = new URL(start.headers.get('location'));
    assert.equal(url.origin, 'https://accounts.google.com');
    const code = randomUUID();
    const state = url.searchParams.get('state');
    states.add(state);
    claims.set(code, {
      verifier: flow.split('=')[1],
      payload: { nonce: url.searchParams.get('nonce'), ...overrides },
    });
    return (value = state) =>
      request(
        '/auth/google/callback?' + new URLSearchParams({ code, state: value }),
        { headers: { cookie: flow } },
      );
  }
  try {
    const source = await getSource('DOU');
    await prisma.$transaction((tx) =>
      persistence.persist(
        tx,
        source,
        fixtures.get('DOU').slice(0, 1),
        new Date(),
      ),
    );
    assert.equal((await request('/auth/me')).status, 401);
    for (const [overrides, status] of [
      [{ aud: 'different-client' }, 401],
      [{ sub: 'another-user' }, 403],
      [{ nonce: 'wrong' }, 403],
    ]) {
      const finish = await attempt(overrides);
      assert.equal((await finish()).status, status);
    }
    assert.equal(await prisma.user.count({ where: { googleId: owner } }), 0);
    const finish = await attempt();
    assert.equal((await finish('wrong-state')).status, 401);
    const results = await Promise.all([finish(), finish()]);
    assert.deepEqual(results.map((r) => r.status).sort(), [302, 401]);
    const success = results.find((r) => r.status === 302);
    assert.equal(success.headers.get('location'), frontend + '/account');
    const headers = { cookie: cookie(success, 'jr_session') };
    assert.deepEqual(await (await request('/auth/me', { headers })).json(), {
      email,
      name: null,
    });
    assert.equal((await request('/profile')).status, 401);
    assert.equal((await request('/profile/history')).status, 401);
    assert.equal((await request('/profile/telegram')).status, 401);
    assert.equal((await request('/profile/telegram',{method:'PUT'})).status,401);
    // Use registered request IDs so fixture cleanup removes only these runs.
    assert.equal((await request('/sources/health')).status, 401);
    const start = Date.now() - 60_000;
    await prisma.scrapeRun.createMany({
      data: Array.from({ length: 11 }, (_, i) => ({
        requestId: createAcquisition('DOU').requestId,
        sourceId: source.id,
        leaseTokenHash: 'a'.repeat(64),
        trigger: i === 10 ? 'GITHUB_ACTIONS' : 'LOCAL',
        status: 'FAILED',
        startedAt: new Date(start + i * 1000),
        finishedAt: new Date(start + i * 1000 + 200),
        errorMessage: i === 9 ? 'Lease expired before completion' : 'private diagnostic',
        issues: [{ code: 'HTTP_FORBIDDEN', httpStatus: 403, message: 'private diagnostic' }],
      })),
    });
    const health = await request('/sources/health', { headers });
    assert.equal(health.status, 200);
    assert.equal(health.headers.get('cache-control'), 'private, no-store');
    const {sources,system} = await health.json();
    assert.ok(system.databaseBytes > 0 && system.memoryBytes > 0);
    assert.equal(sources.length, await prisma.source.count({ where: { isEnabled: true } }));
    const runs = sources.find((s) => s.name === 'DOU').runs;
    assert.equal(runs.length, 10);
    assert.equal(runs[0].trigger, 'GITHUB_ACTIONS');
    assert.equal(runs[0].code, 'HTTP_FORBIDDEN');
    assert.equal(runs[0].httpStatus, 403);
    assert.equal(runs[1].code, 'LEASE_EXPIRED');
    assert.equal(runs[9].startedAt, new Date(start + 1000).toISOString());
    assert.doesNotMatch(JSON.stringify(sources), /private diagnostic|leaseToken|requestId/);
    const snapshot = await request('/profile', { headers });
    assert.equal(snapshot.status, 200);
    assert.equal(snapshot.headers.get('cache-control'), 'private, no-store');
    const data = await snapshot.json();
    assert.match(data.version, /^[a-f0-9]{64}$/);
    const update = (origin, body) =>
      request('/profile', {
        method: 'PUT',
        headers: { ...headers, origin, 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
    assert.equal((await update('https://foreign.example', data)).status, 403);
    assert.equal((await update(frontend, {})).status, 400);
    const profile = {
      ...data.profile,
      tracks: [
        { role: 'BACKEND', skills: [{ name: 'SQL', level: 'advanced' }] },
      ],
    };
    const saved = await update(frontend, { version: data.version, profile });
    assert.equal(saved.status, 200);
    const result = await saved.json();
    assert.equal(result.rescored, true);
    assert.deepEqual(JSON.parse(readFileSync(profilePath, 'utf8')), profile);
    const history = async () => {
      const previous = await request('/profile/history', { headers });
      assert.equal(previous.status, 200);
      assert.match(previous.headers.get('cache-control'), /no-store/);
      return (await previous.json()).map((item) => item.profile);
    };
    const archived = await history();
    assert.deepEqual(archived, [data.profile]);
    assert.notEqual(result.version, data.version);
    assert.deepEqual(await (await request('/profile', { headers })).json(), {
      version: result.version,
      profile,
    });
    // A stale tab cannot undo the save.
    assert.equal((await update(frontend, data)).status, 409);
    const list = await (await request('/jobs', { headers })).json();
    assert.equal(list.items.length, 1);
    const detail = await request('/jobs/' + list.items[0].id, { headers });
    assert.equal(detail.status, 200);
    const current = await detail.json();
    assert.equal(current.matchDetails.role, 'BACKEND');
    const posting = current.publications[0];
    assert.equal(posting.opened, false);
    const click = (origin, publishedAt) => request('/profile/opened', {
      method:'PUT', headers: { ...headers,origin,'content-type':'application/json' },
      body: JSON.stringify({jobId:posting.id,publishedAt}),
    });
    assert.equal((await request('/profile/opened',{method:'PUT'})).status,401);
    assert.equal((await click('https://foreign.example',posting.publishedAt)).status,403);
    assert.equal((await click(frontend,'invalid')).status,400);
    assert.equal((await click(frontend,'2000-01-01T00:00:00Z')).status,404);
    const clicks = await Promise.all([click(frontend, posting.publishedAt),click(frontend,posting.publishedAt)]);
    assert.deepEqual(clicks.map(c=>c.status),[200,200]);
    assert.equal(await prisma.openedPublication.count({where:{jobId:posting.id}}),1);
    assert.equal((await (await request('/jobs',{headers})).json()).items[0].publications[0].opened,true);
    // Restore the archived content using the current revision and retain the displaced profile.
    const restore = await update(frontend, {
      version: result.version,
      profile: archived[0],
    });
    assert.equal(restore.status, 200);
    const restored = await restore.json();
    assert.equal(restored.rescored, true);
    assert.notEqual(restored.version, result.version);
    assert.deepEqual(restored.profile, data.profile);
    assert.deepEqual(await history(), [profile, data.profile]);
    assert.equal((await update(frontend, { version: result.version, profile })).status, 409);
    assert.equal((await request('/internal/health', { headers })).status, 401);
    const logout = (origin) =>
      request('/auth/logout', {
        method: 'POST',
        headers: { ...headers, origin },
      });
    assert.equal((await logout('https://foreign.example')).status, 403);
    assert.equal((await logout(frontend)).status, 303);
    assert.equal((await request('/jobs', { headers })).status, 401);
    assert.equal(await prisma.ownerSession.count(), 0);
    const id = list.items[0].id;
    const archiveLogin = await attempt({}, '?view=archive');
    const archiveResponse = await archiveLogin();
    assert.equal(
      archiveResponse.headers.get('location'),
      frontend + '/account?view=archive',
    );
    headers.cookie = cookie(archiveResponse, 'jr_session');
    assert.equal(
      (await request('/jobs?view=archive', { headers })).status,
      200,
    );
    assert.equal((await logout(frontend)).status, 303);
    const loginForJob = await attempt({}, '?jobId=' + id);
    const redirected = await loginForJob();
    assert.equal(redirected.headers.get('location'), frontend + '/jobs/' + id);
    headers.cookie = cookie(redirected, 'jr_session');
    const resumed = await request('/jobs/' + id, { headers });
    assert.equal(resumed.status, 200);
    assert.equal((await resumed.json()).publications[0].opened, true);
    assert.equal((await logout(frontend)).status, 303);
    console.log(
      'Owner sign-in, ID token verification, concurrent callbacks, profile editing, rescoring, vacancy access and logout passed.',
    );
  } finally {
    await prisma.ownerSession.deleteMany({
      where: { state: { in: [...states] } },
    });
    await prisma.user.deleteMany({ where: { googleId: owner } });
  }
});
