import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const web = 'http://127.0.0.1:43187';
const api = 'http://127.0.0.1:43188/api/v1';
const key = () => randomBytes(32).toString('hex');

/** Each request owns its socket because Compose replaces both HTTP servers during the test. */
function request(url, options = {}) {
  return fetch(url, {
    ...options,
    headers: { ...options.headers, connection: 'close' },
    signal: AbortSignal.timeout(15000),
  });
}

/** Exercise real images with synthetic credentials and project-scoped volumes. */
test('local stack supports private SSR and preserves edited skills across restarts', async (t) => {
  const project = 'jobradar-test-' + randomUUID();
  const env = {
    ...process.env,
    POSTGRES_PASSWORD: key(),
    INTERNAL_API_KEY: key(),
    JOBS_READ_API_KEY: key(),
    JOBRADAR_API_PORT: '43188',
    JOBRADAR_WEB_PORT: '43187',
    GOOGLE_CLIENT_ID: 'test-client',
    GOOGLE_CLIENT_SECRET: key(),
    GOOGLE_OWNER_SUB: 'test-owner',
    COMPOSE_PROFILES: '',
    SWAGGER_ENABLED: 'true',
    BACKEND_OBSERVE_ENABLED: 'false',
    BACKEND_OBSERVE_APP_KEY: key(),
    BACKEND_OBSERVE_APP_SECRET: key(),
  };

  /** Select only the test project, never the developer's stack or .env.stack. */
  function compose(...args) {
    return execFileSync('docker', [
      'compose', '-p', project, '--env-file', '/dev/null', '-f', 'compose.stack.yml', ...args,
    ], { env, encoding: 'utf8', stdio: ['pipe', 'pipe', 'inherit'] });
  }

  const { services } = JSON.parse(compose('--profile', 'tools', 'config', '--format', 'json'));
  assert.equal(services.postgres.ports, undefined);
  for (const service of [services.frontend, services.backend]) {
    assert.deepEqual(service.ports.map(port => port.host_ip), ['127.0.0.1']);
  }
  for (const service of [services.frontend, services.scraper]) {
    for (const name of ['DATABASE_URL', 'POSTGRES_PASSWORD', 'JOBS_READ_API_KEY', 'GOOGLE_CLIENT_SECRET']) {
      assert.equal(service.environment[name], undefined);
    }
  }
  assert.equal(services.backend.environment.OBSERVE_ENABLED, 'false');
  for (const key of ['OBSERVE_APP_KEY', 'OBSERVE_APP_SECRET']) {
    assert.equal(services.backend.environment[key], env['BACKEND_' + key]);
  }
  for (const service of ['frontend', 'postgres', 'migrate', 'scraper']) {
    assert.ok(!Object.keys(services[service].environment).some(key => key.includes('OBSERVE')));
  }
  assert.equal(services.frontend.environment.INTERNAL_API_KEY, undefined);
  assert.equal(services.backend.environment.NOTIFICATIONS_ENABLED, 'false');
  assert.deepEqual(services.scraper.profiles, ['tools']);
  t.after(() => compose('--profile', 'tools', 'down', '--volumes', '--rmi', 'local'));
  compose('--profile', 'tools', 'build');
  function start() {
    try {
      compose('up', '-d', '--wait', '--wait-timeout', '120');
    } catch (error) {
      t.diagnostic(compose('logs', '--tail', '30', 'migrate', 'backend', 'frontend'));
      throw error;
    }
  }
  start();

  const docs = 'http://127.0.0.1:43188/api/docs';
  assert.match(await (await request(docs)).text(), /JobRadar API/);
  const spec = await (await request(docs + '/openapi.json')).json();
  assert.deepEqual(spec.paths['/api/v1/internal/sources'].get.security, [{ IngestionKey: [] }]);
  assert.ok(!JSON.stringify(spec).includes(env.INTERNAL_API_KEY));

  const login = 'href="http://localhost:43188/api/v1/auth/google"';
  for (const path of ['/', '/account']) {
    const response = await request(web + path);
    assert.equal(response.status, 200);
    assert.ok((await response.text()).includes(login));
  }
  const bearer = token => ({ headers: { authorization: 'Bearer ' + token } });
  assert.equal((await request(api + '/jobs')).status, 401);
  assert.equal((await request(api + '/jobs', bearer(env.INTERNAL_API_KEY))).status, 401);
  const jobs = await request(api + '/jobs', bearer(env.JOBS_READ_API_KEY));
  assert.equal((await jobs.json()).total, 0);
  const sources = await request(api + '/internal/sources', bearer(env.INTERNAL_API_KEY));
  const registry = (await sources.json()).sources;
  assert.equal(registry.length, 10);
  assert.deepEqual(registry.filter(s => s.isEnabled).map(s => s.name).sort(), ['DJINNI', 'DOU']);
  const plan = compose('run', '--rm', '--no-deps', 'scraper', 'plan');
  assert.match(plan, /networkRequests: false/);
  assert.match(plan, /schedulerEnabled: false/);

  // Verify the CLI's private network path without contacting any vacancy provider.
  compose('run', '--rm', '--no-deps', '--entrypoint', 'node', 'scraper', '--input-type=module', '-e', `
    import { NestFactory } from '@nestjs/core';
    import { AppModule } from './dist/app.module.js';
    import { BackendApiClientService } from './dist/backend-api/backend-api-client.service.js';
    const app = await NestFactory.createApplicationContext(AppModule, { logger: false });
    try {
      const result = await app.get(BackendApiClientService).getSources();
      if (result.sources.length !== 10) throw new Error('Incomplete source registry');
    } finally {
      await app.close();
    }
  `);

  // Seed a session digest only in the temporary DB. No requests reach Google.
  const token = randomBytes(32).toString('base64url');
  const digest = createHash('sha256').update(token).digest('base64url');
  compose('exec', '-T', 'postgres', 'psql', '-U', 'jobradar', '-d', 'jobradar', '-v', 'ON_ERROR_STOP=1', '-c',
    `INSERT INTO users (id, "googleId", email, "updatedAt")
       VALUES ('user', 'test-owner', 'owner@example.invalid', now());
     INSERT INTO owner_sessions ("tokenHash", "userId", "expiresAt")
       VALUES ('${digest}', 'user', now() + interval '10 minutes');`);
  const headers = { cookie: 'jr_session=' + token, origin: 'http://localhost:43187' };
  const dashboard = await (await request(web + '/account', { headers })).text();
  assert.match(dashboard, /owner@example.invalid/);
  assert.match(dashboard, /No vacancies found/);
  const read = async () => (await request(api + '/profile', { headers })).json();
  const snapshot = await read();
  assert.deepEqual(snapshot.profile, JSON.parse(readFileSync('backend/matching-profile.example.json', 'utf8')));
  snapshot.profile.sharedSkills.push({ name: 'Docker', level: 'advanced' });
  const saved = await request(api + '/profile', {
    method: 'PUT', headers: { ...headers, 'content-type': 'application/json' },
    body: JSON.stringify(snapshot),
  });
  assert.equal(saved.status, 200);
  assert.equal((await saved.json()).rescored, true);
  compose('down');
  start();
  const restored = await read();
  assert.deepEqual(restored.profile, snapshot.profile);
  assert.notEqual(restored.version, snapshot.version);

  // Repeat application initialization against the same disposable PostgreSQL volume.
  // A changed bootstrap value must never roll back a newer profile from the editor.
  compose('exec', '-T', 'backend', 'node', '--input-type=module', '-e', `
    import assert from 'node:assert/strict';
    import { NestFactory } from '@nestjs/core';
    import { AppModule } from './dist/app.module.js';
    import { MatchingService } from './dist/matching/matching.service.js';
    const seed = {sharedSkills: ['Git'], tracks: [{role: 'FRONTEND', skills: ['React']}]};
    const changed = {...seed, sharedSkills: ['Codex']};
    const boot = async (profile) => {
      process.env.MATCHING_PROFILE_JSON = JSON.stringify(profile);
      return NestFactory.createApplicationContext(AppModule, {logger: false, abortOnError: false});
    };
    const first = await boot(seed);
    const editor = first.get(MatchingService);
    const initial = await editor.currentProfile();
    assert.deepEqual(initial.profile, seed);
    const saved = await editor.saveProfile(initial.version, changed);
    assert.equal(saved.rescored, true);
    await first.close();
    const second = await boot({...seed, sharedSkills: ['TypeScript']});
    const restarted = second.get(MatchingService);
    assert.deepEqual(await restarted.currentProfile(), {profile: changed, version: saved.version});
    const history = await restarted.history();
    assert.equal(history.length,1);
    assert.deepEqual(history[0].profile,seed);
    await assert.rejects(restarted.saveProfile(initial.version, seed), {status: 409});
    await second.close();
  `);
});

/** The default Docker stage is used by Railway for both pre-deploy and normal startup. */
test('Railway image contains the migration CLI and starts only the unprivileged API', (t) => {
  const tag = 'jobradar-test-railway-' + randomUUID();
  const railway = JSON.parse(readFileSync('backend/railway.json', 'utf8'));
  const docker = (...args) => execFileSync('docker', args, { encoding: 'utf8' });
  docker('build', '-t', tag, '-f', 'backend/' + railway.build.dockerfilePath, 'backend');
  t.after(() => docker('image', 'rm', tag));
  const [image] = JSON.parse(docker('image', 'inspect', tag));
  assert.equal(image.Config.User, 'node');
  assert.deepEqual(image.Config.Cmd, ['node', 'dist/main.js']);
  assert.ok(!image.Config.Env.some(value => /^(PORT|DATABASE_URL|MATCHING_PROFILE_PATH|INTERNAL_API_KEY)=/.test(value)));
  const output = docker('run', '--rm', '--network', 'none',
    '-e', 'DATABASE_URL=postgresql://test@localhost/test', tag, 'sh', '-ec', `
      test -f dist/main.js && test -f dist/prisma/seed.js
      test ! -e .env && test ! -e matching-profile.local.json
      test -f prisma/migrations/20261215130000_owner_profile/migration.sql
      ./node_modules/.bin/prisma validate --config prisma7.config.ts
    `);
  assert.match(output, /schema.*valid/i);
});
