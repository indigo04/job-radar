import { describe, expect, it } from 'vitest';
import { checkProduction, checkStartup } from './production.js';

const profile = JSON.stringify({
  sharedSkills: ['Git'],
  tracks: [{ role: 'FRONTEND', skills: ['React'] }],
});
const env = {
  NODE_ENV: 'production',
  FRONTEND_URL: 'https://jobs.example.org',
  GOOGLE_REDIRECT_URI: 'https://jobs.example.org/api/v1/auth/google/callback',
  GOOGLE_CLIENT_ID: 'test.apps.googleusercontent.com',
  GOOGLE_CLIENT_SECRET: 'secret-marker',
  GOOGLE_OWNER_SUB: 'test-owner',
  INTERNAL_API_KEY: 'a'.repeat(64),
  JOBS_READ_API_KEY: 'b'.repeat(64),
  DATABASE_URL:
    'postgresql://app:key@ep-test-pooler.eu.neon.tech/jobs?sslmode=verify-full',
  DATABASE_URL_UNPOOLED:
    'postgresql://app:key@ep-test.eu.neon.tech/jobs?sslmode=require',
  MATCHING_PROFILE_JSON: profile,
};

describe('production configuration', () => {
  it('validates the same settings before migrations and at API startup', () => {
    expect(() => checkStartup(env)).not.toThrow();
    expect(() =>
      checkProduction({ ...env, JOBS_READ_API_KEY: '' }),
    ).not.toThrow();
    expect(() =>
      checkProduction({
        ...env,
        JOBS_READ_API_KEY: undefined,
        OBSERVE_ENABLED: 'true',
        OBSERVE_APP_KEY: 'key',
        OBSERVE_APP_SECRET: 'secret',
        NOTIFICATIONS_ENABLED: 'true',
        TELEGRAM_CHAT_ID: '123',
        TELEGRAM_BOT_TOKEN: '123:test',
      }),
    ).not.toThrow();
  });

  it('retains local development and isolated Docker behavior', () => {
    expect(() => checkStartup({})).not.toThrow();
    expect(() =>
      checkStartup({ NODE_ENV: 'production', JOBRADAR_DEPLOYMENT: 'local' }),
    ).not.toThrow();
    expect(() => checkStartup({ NODE_ENV: 'production' })).toThrow(
      /GOOGLE_CLIENT_ID/,
    );
  });

  it.each([
    ['FRONTEND_URL', 'http://jobs.example.org', 'FRONTEND_URL'],
    ['FRONTEND_URL', 'https://localhost', 'FRONTEND_URL'],
    ['FRONTEND_URL', 'https://jobs.example.org/path', 'FRONTEND_URL'],
    [
      'GOOGLE_REDIRECT_URI',
      'https://api.example.org/api/v1/auth/google/callback',
      'GOOGLE_REDIRECT_URI',
    ],
    ['GOOGLE_CLIENT_SECRET', ' ', 'GOOGLE_CLIENT_SECRET'],
    ['GOOGLE_OWNER_SUB', undefined, 'GOOGLE_OWNER_SUB'],
    ['JOBS_READ_API_KEY', env.INTERNAL_API_KEY, 'different'],
    ['INTERNAL_API_KEY', 'x', 'INTERNAL_API_KEY'],
    ['SWAGGER_ENABLED', 'true', 'SWAGGER_ENABLED'],
    ['DATABASE_URL', 'postgresql://postgres/jobs', 'DATABASE_URL'],
    ['DATABASE_URL', 'postgresql://app@postgres/jobs', 'DATABASE_URL'],
    ['DATABASE_URL', 'postgresql://app:key@postgres/', 'DATABASE_URL'],
    ['DATABASE_URL', 'postgresql://app:key@db.example.org/jobs', 'verify-full'],
    ['DATABASE_URL_UNPOOLED', undefined, 'DATABASE_URL_UNPOOLED'],
    ['DATABASE_URL_UNPOOLED', env.DATABASE_URL, 'sslmode'],
    ...[
      ['-pooler.', '.'],
      ['ep-test', 'ep-other'],
      ['/jobs', '/db'],
      ['app:', 'other:'],
      [':key@', ':pass@'],
    ].map<[string, string, string]>(([value, replacement]) => [
      'DATABASE_URL',
      env.DATABASE_URL.replace(value, replacement),
      'same Neon',
    ]),
    ...[env.INTERNAL_API_KEY, env.JOBS_READ_API_KEY].map<
      [string, string, string]
    >((key) => [
      'DATABASE_URL',
      env.DATABASE_URL.replace(':key@', ':' + key + '@'),
      'reuse',
    ]),
    ['NOTIFICATIONS_ENABLED', 'yes', 'NOTIFICATIONS_ENABLED'],
    ['OBSERVE_ENABLED', 'true', 'OBSERVE_APP_KEY'],
    ['SCRAPE_LEASE_TTL_SECONDS', '0', 'SCRAPE_LEASE_TTL_SECONDS'],
    [
      'MATCHING_PROFILE_JSON',
      '{"private-marker":true}',
      'MATCHING_PROFILE_JSON',
    ],
    ['MATCHING_PROFILE_JSON', 'invalid JSON', 'MATCHING_PROFILE_JSON'],
    ['MATCHING_PROFILE_JSON', undefined, 'MATCHING_PROFILE_JSON'],
  ])(
    'rejects unsafe %s without printing sensitive values',
    (key, value, reason) => {
      const validate = () => checkProduction({ ...env, [key]: value });
      expect(validate).toThrow(reason);
      expect(validate).not.toThrow(
        /private-marker|secret-marker|postgresql:|a{64}|b{64}/u,
      );
    },
  );
});
