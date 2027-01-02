import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const railway = JSON.parse(readFileSync('backend/railway.json', 'utf8'));
const frontend = 'https://jobradar-synthetic.vercel.app';
const api = 'https://jobradar-synthetic.up.railway.app/api/v1';
const env = {
  PATH: process.env.PATH,
  HOME: process.env.HOME,
  NODE_ENV: 'production',
  INTERNAL_API_KEY: 'a'.repeat(64),
  GOOGLE_OWNER_SUB: 'test-owner',
  GOOGLE_CLIENT_ID: 'client-id',
  GOOGLE_CLIENT_SECRET: 'secret-marker',
  FRONTEND_URL: frontend,
  GOOGLE_REDIRECT_URI: frontend + '/api/v1/auth/google/callback',
  MATCHING_PROFILE_JSON: readFileSync('backend/matching-profile.example.json', 'utf8'),
  DATABASE_URL: 'postgresql://app:test@ep-demo-pooler.example.invalid/db?sslmode=verify-full',
  DATABASE_URL_UNPOOLED: 'postgresql://app:test@ep-demo.example.invalid/db?sslmode=require',
};

/** Check compiled startup code in a separate process with synthetic values only. */
test('Railway preflight accepts a complete environment and stops before migrations on a bad callback', () => {
  assert.equal(railway.build.builder, 'DOCKERFILE');
  assert.equal(railway.deploy.healthcheckPath, '/api/v1');
  assert.deepEqual(railway.deploy.preDeployCommand, ['npm run migrate:hosted']);
  const check = spawnSync('npm', ['run', 'check:production'], { cwd: 'backend', env, encoding: 'utf8' });
  assert.equal(check.status, 0, check.stderr);
  const invalid = spawnSync('npm', railway.deploy.preDeployCommand[0].split(' ').slice(1), {
    cwd: 'backend', encoding: 'utf8', env: { ...env, GOOGLE_REDIRECT_URI: api + '/auth/google/callback' },
  });
  assert.equal(invalid.status, 1);
  assert.match(invalid.stderr, /GOOGLE_REDIRECT_URI must match/);
  assert.doesNotMatch(invalid.stdout + invalid.stderr, /secret-marker|postgresql:|Datasource "|a{64}/);
});

/** Verify the actual production build, including statically rendered sign-in links. */
test('Vercel build proxies only the seven browser paths', () => {
  const build = spawnSync('npm', ['run', 'build'], {
    cwd: 'frontend', encoding: 'utf8',
    env: {
      ...process.env, VERCEL: '1', VERCEL_ENV: 'production', JOBRADAR_API_URL: '/api/v1',
      JOBRADAR_INTERNAL_API_URL: api, JOBRADAR_STANDALONE: 'false',
    },
  });
  assert.equal(build.status, 0, build.stderr + build.stdout);
  const { rewrites } = JSON.parse(readFileSync('frontend/.next/routes-manifest.json', 'utf8'));
  const routes = Object.values(rewrites).flat().map(({ source, destination }) => [source, destination]);
  assert.deepEqual(routes, ['auth/google', 'auth/google/callback', 'auth/logout', 'profile', 'profile/history', 'profile/telegram', 'profile/opened']
    .map((path) => ['/api/v1/' + path, api + '/' + path]));
  const html = readFileSync('frontend/.next/server/app/index.html', 'utf8');
  assert.match(html, /href="\/api\/v1\/auth\/google"/);
  assert.ok(!html.includes(api));
});
