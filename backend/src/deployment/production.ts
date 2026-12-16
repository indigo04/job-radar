import { ConfigService } from '@nestjs/config';
import { z } from 'zod';
import { parseLeaseConfig } from '../internal-api/lease/lease.config.js';
import { parseInitialProfile } from '../matching/database-profile.js';
import { NotificationQueue } from '../notifications/notification-queue.js';
import { observeCredentials } from './observe-credentials.js';

const flag = z.enum(['true', 'false']).default('false');
const serviceKey = z.string().regex(/^[a-f0-9]{64}$/u);
const credential = z.string().regex(/^\S+$/u);
const settings = z.object({
  NODE_ENV: z.literal('production'),
  FRONTEND_URL: z
    .string()
    .regex(
      /^https:\/\/(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/u,
    ),
  GOOGLE_REDIRECT_URI: z.string(),
  GOOGLE_CLIENT_ID: credential,
  GOOGLE_CLIENT_SECRET: credential,
  GOOGLE_OWNER_SUB: credential,
  INTERNAL_API_KEY: serviceKey,
  JOBS_READ_API_KEY: z.union([serviceKey, z.literal('')]).optional(),
  DATABASE_URL: z.url({ protocol: /^postgres(?:ql)?$/u }),
  DATABASE_URL_UNPOOLED: z.url({ protocol: /^postgres(?:ql)?$/u }),
  MATCHING_PROFILE_JSON: z.string().min(1),
  SWAGGER_ENABLED: z.literal('false').default('false'),
  OBSERVE_ENABLED: flag,
  NOTIFICATIONS_ENABLED: flag,
});

/** Validate the production contract before migrations or network listeners. Never print raw values. */
export function checkProduction(env: NodeJS.ProcessEnv): void {
  const parsed = settings.safeParse(env);
  if (!parsed.success) {
    const names = parsed.error.issues.map((issue) => issue.path.join('.'));
    throw new Error('Invalid production settings: ' + names.join(', '));
  }
  const config = parsed.data;
  if (
    config.GOOGLE_REDIRECT_URI !==
    config.FRONTEND_URL + '/api/v1/auth/google/callback'
  ) {
    throw new Error('GOOGLE_REDIRECT_URI must match the frontend HTTPS origin');
  }
  if (config.INTERNAL_API_KEY === config.JOBS_READ_API_KEY) {
    throw new Error('Internal and read credentials must be different');
  }
  const database = new URL(config.DATABASE_URL);
  const direct = new URL(config.DATABASE_URL_UNPOOLED);
  if (
    !database.username ||
    !database.password ||
    database.pathname.length < 2
  ) {
    throw new Error('DATABASE_URL requires credentials and a database name');
  }
  // Prisma CLI uses the direct endpoint. The pg driver verifies the pooled host certificate.
  if (
    database.search !== '?sslmode=verify-full' ||
    direct.search !== '?sslmode=require'
  ) {
    throw new Error(
      'Use sslmode=verify-full on DATABASE_URL and sslmode=require on DATABASE_URL_UNPOOLED',
    );
  }
  if (
    database.password === config.INTERNAL_API_KEY ||
    database.password === config.JOBS_READ_API_KEY
  ) {
    throw new Error('Do not reuse database credentials as service keys');
  }

  if (
    !database.hostname.includes('-pooler.') ||
    database.hostname.replace('-pooler.', '.') !== direct.hostname ||
    database.pathname !== direct.pathname ||
    database.username !== direct.username ||
    database.password !== direct.password
  ) {
    throw new Error(
      'DATABASE_URL and DATABASE_URL_UNPOOLED must target the same Neon database and role',
    );
  }
  if (config.OBSERVE_ENABLED === 'true') observeCredentials(env);
  parseLeaseConfig({
    ttlSeconds: env.SCRAPE_LEASE_TTL_SECONDS,
    heartbeatSeconds: env.SCRAPE_LEASE_HEARTBEAT_SECONDS,
    maxLifetimeSeconds: env.SCRAPE_LEASE_MAX_LIFETIME_SECONDS,
  });
  // Constructing the queue validates channel settings without starting its worker.
  new NotificationQueue(new ConfigService(env));
  parseInitialProfile(config.MATCHING_PROFILE_JSON);
}

/** Local Compose runs optimized images with loopback OAuth and its own sample profile. */
export function checkStartup(env: NodeJS.ProcessEnv): void {
  if (env.NODE_ENV === 'production' && env.JOBRADAR_DEPLOYMENT !== 'local') {
    checkProduction(env);
  }
}
