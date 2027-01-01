import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Prisma } from '../generated/prisma/client.js';
import type { PrismaService } from '../prisma/prisma.service.js';
import {
  hasMatchEvidence,
  NotificationQueue,
  type Destination,
} from './notification-queue.js';
import { NotificationWorker } from './notification-worker.js';
import { deliver } from './delivery.js';

const mail = {
  NOTIFICATION_EMAIL: 'owner@example.org',
  RESEND_FROM: 'alerts@example.org',
  RESEND_API_KEY: 'private',
};
const telegram = {
  TELEGRAM_CHAT_ID: '123456',
  TELEGRAM_BOT_TOKEN: '123:secret',
};
const enabled = {
  NOTIFICATIONS_ENABLED: 'true',
  MATCHING_PROFILE_PATH: 'example.json',
};
const emailTarget: Destination = {
  channel: 'EMAIL',
  recipient: mail.NOTIFICATION_EMAIL,
  from: mail.RESEND_FROM,
  key: mail.RESEND_API_KEY,
};
const chatTarget: Destination = {
  channel: 'TELEGRAM',
  recipient: telegram.TELEGRAM_CHAT_ID,
  token: telegram.TELEGRAM_BOT_TOKEN,
};
const letter = {
  id: 'job-id',
  subject: 'JobRadar',
  body: 'New vacancy\nhttps://example.org',
};
const evidence = {
  criteria: { role: { assessed: false, points: 7.5 }, work: { points: 5 } },
  skills: [
    { skill: 'typescript', matched: true },
    { skill: 'angular', matched: false },
  ],
};
const http = vi.fn<typeof fetch>();

function queue(values: Record<string, string>) {
  const config = { get: (key: string) => values[key] } as ConfigService;
  return new NotificationQueue(config);
}

beforeEach(() => {
  vi.stubGlobal('fetch', http);
  vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => {});
  vi.spyOn(Logger.prototype, 'error').mockImplementation(() => {});
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  http.mockReset();
});

describe('owner notification settings and ingestion', () => {
  it.each([
    { NOTIFICATIONS_ENABLED: 'yes' },
    { ...enabled, ...mail, FRONTEND_URL: 'javascript:bad' },
    { ...enabled, NOTIFICATION_MIN_SCORE: '101' },
    { ...enabled, MATCHING_PROFILE_PATH: '' },
    enabled,
    { ...enabled, RESEND_FROM: mail.RESEND_FROM },
    { ...enabled, RESEND_API_KEY: 'secret' },
    { ...enabled, NOTIFICATION_EMAIL: mail.NOTIFICATION_EMAIL },
    { ...enabled, ...mail, RESEND_API_KEY: '' },
    { ...enabled, ...mail, NOTIFICATION_EMAIL: 'invalid' },
    { ...enabled, ...mail, RESEND_FROM: 'invalid' },
    { ...enabled, TELEGRAM_CHAT_ID: '123' },
    { ...enabled, TELEGRAM_BOT_TOKEN: '123:secret' },
    { ...enabled, ...telegram, TELEGRAM_CHAT_ID: '-123' },
    { ...enabled, ...telegram, TELEGRAM_BOT_TOKEN: 'invalid' },
  ])('rejects invalid configuration %#', (input) => {
    expect(() => queue(input)).toThrow();
  });

  it('avoids unnecessary queries and inserts and prepares immutable snapshots for both destinations', async () => {
    const observed = new Date('2026-12-28T12:00:00Z');
    const source = {
      id: 'source',
      name: 'DOU',
      lastSuccessAt: new Date('2026-12-28T11:55:00Z'),
    };
    const job = {
      id: 'job',
      title: 'Frontend\r\nDeveloper',
      company: 'A',
      matchScore: 80,
      matchDetails: evidence,
      location: null,
      workFormat: 'REMOTE',
      url: 'https://example.org',
    };
    const findMany = vi
      .fn()
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        job,
        { ...job, id: 'sales', title: 'Sales Manager (Web3)' },
      ]);
    const createMany = vi.fn();
    const tx = {
      job: { findMany },
      notification: { createMany },
    } as unknown as Prisma.TransactionClient;
    const active = queue({
      ...enabled,
      ...mail,
      ...telegram,
      FRONTEND_URL: 'https://radar.example/',
      NOTIFICATION_MIN_SCORE: '80',
    });
    await queue({}).enqueue(tx, source, ['id'], observed);
    await active.enqueue(tx, source, [], observed);
    expect(findMany).not.toHaveBeenCalled();
    await active.enqueue(tx, { id: 'source', name: 'DOU' }, ['id'], observed);
    expect(findMany.mock.calls[0][0].where.OR[1].publishedAt.gte).toEqual(
      new Date('2026-12-28T10:00:00Z'),
    );
    expect(createMany).not.toHaveBeenCalled();
    await active.enqueue(tx, source, ['id'], observed);
    expect(findMany.mock.calls[1][0].where).toEqual({
      sourceId: 'source',
      externalId: { in: ['id'] },
      OR: [
        { publishedAt: null },
        {
          publishedAt: {
            gte: new Date('2026-12-28T11:35:00Z'),
            lte: new Date('2026-12-28T12:05:00Z'),
          },
        },
      ],
      isActive: true,
      matchScore: { gte: 80 },
    });
    const snapshot = {
      jobId: 'job',
      publicationKey: 'initial',
      subject: '[JobRadar] Frontend Developer — A',
      body: 'Frontend\r\nDeveloper — A\nDOU · 80/100\nREMOTE\nJobRadar: https://radar.example/jobs/job\nhttps://example.org',
    };
    expect(createMany).toHaveBeenCalledWith({
      skipDuplicates: true,
      data: [
        { ...snapshot, channel: 'EMAIL', recipient: mail.NOTIFICATION_EMAIL },
        {
          ...snapshot,
          channel: 'TELEGRAM',
          recipient: telegram.TELEGRAM_CHAT_ID,
        },
      ],
    });
    expect(http).not.toHaveBeenCalled();
  });
});

describe('notification provider contracts', () => {
  it('uses a stable email idempotency key, plain text, and exactly one recipient', async () => {
    http.mockResolvedValueOnce(Response.json({ id: 'receipt' }));
    expect(await deliver(emailTarget, letter)).toEqual({ kind: 'sent' });
    const [url, options] = http.mock.calls[0];
    expect(url).toBe('https://api.resend.com/emails');
    expect(options).toMatchObject({
      method: 'POST',
      redirect: 'error',
      headers: {
        Authorization: 'Bearer private',
        'Idempotency-Key': 'jobradar/job-id',
      },
    });
    expect(JSON.parse(options?.body as string)).toEqual({
      from: mail.RESEND_FROM,
      to: [mail.NOTIFICATION_EMAIL],
      subject: letter.subject,
      text: letter.body,
    });
  });
  it('sends plain Telegram text and retains a long URL without cutting it', async () => {
    const link = 'https://example.org/' + 'a'.repeat(4076);
    for (const body of [letter.body, 'Title\n' + link]) {
      http.mockResolvedValueOnce(
        Response.json({ ok: true, result: { message_id: 42 } }),
      );
      expect(await deliver(chatTarget, { ...letter, body })).toEqual({
        kind: 'sent',
      });
    }
    const [url, opts] = http.mock.calls[0];
    expect(url).toBe('https://api.telegram.org/bot123:secret/sendMessage');
    expect(JSON.parse(opts?.body as string)).toEqual({
      chat_id: telegram.TELEGRAM_CHAT_ID,
      text: letter.body,
      link_preview_options: { is_disabled: true },
    });
    expect(JSON.parse(http.mock.calls[1][1]?.body as string).text).toBe(link);
  });
  it('classifies rate limits, unconfirmed deliveries and permanent failures without exposing credentials', async () => {
    expect(await deliver(emailTarget, { ...letter, body: null })).toMatchObject(
      { kind: 'failed' },
    );
    expect(http).not.toHaveBeenCalled();
    http
      .mockResolvedValueOnce(
        new Response('busy', { status: 429, headers: { 'Retry-After': '45' } }),
      )
      .mockResolvedValueOnce(Response.json({}, { status: 429 }))
      .mockResolvedValueOnce(Response.json({}, { status: 408 }))
      .mockResolvedValueOnce(Response.json({}, { status: 500 }))
      .mockResolvedValueOnce(
        Response.json({ error: 'private' }, { status: 403 }),
      )
      .mockResolvedValueOnce(Response.json({ ok: false }))
      .mockRejectedValueOnce(new Error(telegram.TELEGRAM_BOT_TOKEN));
    expect(await deliver(emailTarget, letter)).toMatchObject({
      kind: 'retry',
      delay: 45000,
    });
    expect(await deliver(emailTarget, letter)).toMatchObject({
      kind: 'retry',
      delay: 0,
    });
    expect(await deliver(emailTarget, letter)).toMatchObject({ kind: 'retry' });
    expect(await deliver(chatTarget, letter)).toMatchObject({
      kind: 'uncertain',
    });
    expect(await deliver(emailTarget, letter)).toEqual({
      kind: 'failed',
      reason: 'Provider rejected request (HTTP 403)',
    });
    for (let i = 0; i < 2; i++)
      expect(await deliver(chatTarget, letter)).toEqual({
        kind: 'uncertain',
        reason:
          i === 0
            ? 'Delivery unconfirmed: invalid acknowledgement'
            : 'Delivery unconfirmed: network error',
      });
  });
});

function worker(settings: Record<string, string> = mail) {
  const table = {
    findFirst: vi.fn(),
    updateMany: vi.fn().mockResolvedValue({ count: 1 }),
  };
  const prisma = { notification: table } as unknown as PrismaService;
  const service = new NotificationWorker(
    prisma,
    queue({ ...enabled, ...settings, NOTIFICATION_MIN_SCORE: '70' }),
  );
  const row = {
    ...letter,
    attempts: 0,
    status: 'PENDING',
    availableAt: new Date(),
    createdAt: new Date(),
    job: {
      title: 'Frontend Developer',
      isActive: true,
      matchScore: 70,
      matchDetails: evidence,
    },
  };
  return { service, row, ...table };
}

describe('committed notification delivery', () => {
  it('schedules one poll at a time, drains in-flight work on shutdown and stays idle while disabled', async () => {
    vi.useFakeTimers();
    worker({ NOTIFICATIONS_ENABLED: 'false' }).service.start();
    expect(vi.getTimerCount()).toBe(0);
    const { service, findFirst } = worker();
    let release!: (value: null) => void;
    const pending = new Promise<null>((resolve) => {
      release = resolve;
    });
    findFirst.mockReturnValueOnce(pending);
    service.start();
    service.start();
    await vi.advanceTimersByTimeAsync(4500);
    expect(findFirst).toHaveBeenCalledOnce();
    const shutdown = service.onModuleDestroy();
    release(null);
    await shutdown;
    expect(vi.getTimerCount()).toBe(0);
  });
  it('stays idle after recovery and drains new work after a committed insert', async () => {
    vi.useFakeTimers();
    const { service, findFirst, row, updateMany } = worker();
    findFirst.mockResolvedValue(null);
    service.wake();
    expect(vi.getTimerCount()).toBe(0);
    service.start();
    await vi.advanceTimersByTimeAsync(3_600_000);
    expect(findFirst).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
    findFirst
      .mockResolvedValueOnce(row)
      .mockResolvedValueOnce({ ...row, id: 'second' });
    http.mockImplementation(async () => Response.json({ id: 'receipt' }));
    service.wake();
    service.wake();
    await vi.advanceTimersByTimeAsync(4500);
    expect(http).toHaveBeenCalledTimes(2);
    expect(updateMany.mock.calls[3][0]).toMatchObject({
      where: { id: 'second' },
      data: { status: 'SENT' },
    });
    expect(vi.getTimerCount()).toBe(0);
    await service.onModuleDestroy();
  });

  it('wakes for an earlier insert without losing a pending retry deadline', async () => {
    vi.useFakeTimers();
    const { service, findFirst, row } = worker();
    const retry = { ...row, availableAt: new Date(Date.now() + 90_000) };
    findFirst.mockResolvedValue(retry);
    http.mockImplementation(async () => Response.json({ id: 'receipt' }));
    service.start();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(http).not.toHaveBeenCalled();
    findFirst.mockResolvedValueOnce({ ...row, id: 'new' });
    service.wake();
    await vi.advanceTimersByTimeAsync(79_999);
    expect(findFirst).toHaveBeenCalledTimes(3);
    expect(http).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(1);
    expect(http).toHaveBeenCalledTimes(2);
    await service.onModuleDestroy();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('remembers a commit racing an empty read and backs off after a database failure', async () => {
    vi.useFakeTimers();
    const { service, findFirst } = worker();
    let release!: (value: null) => void;
    findFirst
      .mockReturnValueOnce(
        new Promise<null>((resolve) => {
          release = resolve;
        }),
      )
      .mockRejectedValueOnce(new Error('database unavailable'))
      .mockResolvedValue(null);
    service.start();
    await vi.advanceTimersByTimeAsync(1500);
    service.wake();
    await vi.advanceTimersByTimeAsync(2000);
    expect(findFirst).toHaveBeenCalledOnce();
    release(null);
    await vi.advanceTimersByTimeAsync(1);
    expect(findFirst).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(59_998);
    expect(findFirst).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(findFirst).toHaveBeenCalledTimes(3);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('skips a lost claim, tolerates a database error, and then persists a confirmed email', async () => {
    const { service, findFirst, updateMany, row } = worker();
    findFirst.mockRejectedValueOnce(new Error('db')).mockResolvedValue(row);
    updateMany.mockResolvedValueOnce({ count: 0 });
    await service.poll();
    expect(vi.spyOn(Logger.prototype, 'error')).toHaveBeenCalledWith(
      'EMAIL notification queue operation failed',
    );
    await service.poll();
    expect(http).not.toHaveBeenCalled();
    http.mockResolvedValueOnce(Response.json({ id: 'receipt' }));
    await service.poll();
    expect(updateMany.mock.calls[1][0]).toMatchObject({
      where: { id: row.id, attempts: 0, status: 'PENDING' },
      data: { status: 'PROCESSING', attempts: 1 },
    });
    expect(updateMany.mock.calls[2][0]).toEqual({
      where: { id: row.id, status: 'PROCESSING', attempts: 1 },
      data: { status: 'SENT', sentAt: expect.any(Date), errorMessage: null },
    });
  });
  it.each([
    {
      job: {
        title: 'Digital Marketing Specialist (Web3)',
        isActive: true,
        matchScore: 90,
        matchDetails: evidence,
      },
    },
    { job: { isActive: false, matchScore: 90 } },
    { job: { isActive: true, matchScore: 69 } },
    { job: { isActive: true, matchScore: null } },
    { attempts: 3 },
    { attempts: 1, createdAt: new Date(0) },
  ])('stops unsafe or ineligible email delivery %#', async (changes) => {
    const { service, findFirst, updateMany, row } = worker();
    findFirst.mockResolvedValue({ ...row, ...changes });
    await service.poll();
    expect(updateMany.mock.calls[0][0].data.status).toBe('FAILED');
    expect(http).not.toHaveBeenCalled();
  });
  it('never replays an abandoned Telegram request, honors retry_after and caps attempts', async () => {
    vi.useFakeTimers();
    const { service, findFirst, updateMany, row } = worker(telegram);
    findFirst
      .mockResolvedValueOnce({ ...row, status: 'PROCESSING', attempts: 1 })
      .mockResolvedValueOnce(row)
      .mockResolvedValueOnce({ ...row, attempts: 2 });
    await service.poll();
    expect(http).not.toHaveBeenCalled();
    http
      .mockResolvedValueOnce(
        Response.json({ parameters: { retry_after: 75 } }, { status: 429 }),
      )
      .mockResolvedValueOnce(Response.json({}, { status: 429 }));
    await service.poll();
    expect(updateMany.mock.calls[2][0].data).toMatchObject({
      status: 'PENDING',
      availableAt: new Date(Date.now() + 75000),
    });
    await service.poll();
    expect(findFirst).toHaveBeenCalledTimes(2);
    vi.advanceTimersByTime(75000);
    await service.poll();
    expect(updateMany.mock.calls[4][0].data.status).toBe('FAILED');
  });
  it('records an ambiguous Telegram failure independently while retrying an email with a lost response', async () => {
    const { service, findFirst, updateMany, row } = worker({
      ...mail,
      ...telegram,
    });
    findFirst.mockResolvedValue(row);
    http.mockRejectedValue(new Error('not logged'));
    await service.poll();
    expect(http).toHaveBeenCalledTimes(2);
    expect(
      updateMany.mock.calls
        .slice(2)
        .map(([input]) => input.data.status)
        .sort((a: string, b: string) => a.localeCompare(b)),
    ).toEqual(['FAILED', 'PENDING']);
  });
});

it('keeps partial stack matches at 50 while rejecting neutral scores, tool-only matches and explicit work conflicts', () => {
  expect(queue({ ...enabled, ...mail }).minimum).toBe(50);
  expect(hasMatchEvidence(evidence)).toBe(true);
  expect(hasMatchEvidence(null)).toBe(false);
  expect(hasMatchEvidence({ ...evidence, exclusionReason: 'stack' })).toBe(
    false,
  );
  expect(hasMatchEvidence({ ...evidence, exclusionReason: null })).toBe(true);
  expect(hasMatchEvidence({ ...evidence, skills: [] })).toBe(false);
  expect(
    hasMatchEvidence({
      ...evidence,
      skills: [
        { skill: 'git', matched: true },
        { skill: 'react', matched: false },
      ],
    }),
  ).toBe(false);
  expect(
    hasMatchEvidence({
      ...evidence,
      criteria: { ...evidence.criteria, work: { points: 0 } },
    }),
  ).toBe(false);
  expect(
    hasMatchEvidence({
      skills: [],
      criteria: { ...evidence.criteria, role: { assessed: true, points: 15 } },
    }),
  ).toBe(true);
  expect(
    hasMatchEvidence({
      skills: [],
      criteria: { ...evidence.criteria, role: { assessed: true, points: 0 } },
    }),
  ).toBe(false);
});

it.each(['ENOTFOUND', 'EAI_AGAIN', 'ECONNREFUSED', 'UND_ERR_CONNECT_TIMEOUT'])(
  'retries a failed Telegram connection before submission: %s',
  async (code) => {
    const { service, findFirst, row, updateMany } = worker(telegram);
    findFirst.mockResolvedValue(row);
    http.mockRejectedValueOnce(
      new TypeError('redact token', { cause: { code } }),
    );
    await service.poll();
    expect(updateMany.mock.calls[1][0].data).toMatchObject({
      status: 'PENDING',
      errorMessage: 'Connection failed: ' + code,
    });
  },
);
it('never replays ambiguous disconnects or request timeouts', async () => {
  http
    .mockRejectedValueOnce(
      new TypeError('secret', { cause: { code: 'ECONNRESET' } }),
    )
    .mockRejectedValueOnce(
      Object.assign(new Error('secret'), { name: 'TimeoutError' }),
    );
  for (const reason of ['network error', 'request timeout']) {
    expect(await deliver(chatTarget, letter)).toEqual({
      kind: 'uncertain',
      reason: 'Delivery unconfirmed: ' + reason,
    });
  }
});

describe('source alert delivery', () => {
  it.each([
    [telegram, { id: 1 }, true],
    [telegram, null, false],
    [mail, { id: 1 }, false],
  ] as const)(
    'sends only the current watchdog event to Telegram %#',
    async (settings, currentMonitor, sent) => {
      const { service, findFirst, row, updateMany } = worker(settings);
      findFirst.mockResolvedValue({
        ...row,
        job: null,
        isMonitor: true,
        currentMonitor,
      });
      http.mockResolvedValue(
        Response.json({ ok: true, result: { message_id: 1 } }),
      );
      await service.poll();
      expect(http).toHaveBeenCalledTimes(Number(sent));
      expect(updateMany).toHaveBeenLastCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            status: sent ? 'SENT' : 'FAILED',
            errorMessage: sent ? null : 'Scraper status changed',
          }),
        }),
      );
    },
  );
  const now = new Date();
  const future = new Date(+now + 1000);
  it.each([
    ['FAILED', true, now, true],
    ['PARTIAL', true, now, true],
    ['SUCCESS', true, null, true],
    ['FAILED', false, now, false],
    ['FAILED', true, null, false],
    ['FAILED', true, future, false],
    ['SUCCESS', true, future, false],
  ] as const)(
    'checks %s with enabled=%s and current failure since %s',
    async (status, isEnabled, failureSince, send) => {
      const { service, findFirst, row, updateMany } = worker(telegram);
      findFirst.mockResolvedValue({
        ...row,
        job: null,
        sourceRun: {
          status,
          finishedAt: now,
          source: { isEnabled, failureSince },
        },
      });
      http.mockResolvedValue(
        Response.json({ ok: true, result: { message_id: 1 } }),
      );
      await service.poll();
      expect(http).toHaveBeenCalledTimes(Number(send));
      expect(updateMany).toHaveBeenLastCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            status: send ? 'SENT' : 'FAILED',
            errorMessage: send ? null : 'Source status changed',
          }),
        }),
      );
    },
  );
  it('does not deliver source alerts by email or rows without a subject', async () => {
    const { service, findFirst, row } = worker(mail);
    findFirst
      .mockResolvedValueOnce({
        ...row,
        job: null,
        sourceRun: {
          status: 'SUCCESS',
          source: { isEnabled: true, failureSince: null },
        },
      })
      .mockResolvedValueOnce({ ...row, job: null, sourceRun: null });
    await service.poll();
    await service.poll();
    expect(http).not.toHaveBeenCalled();
  });
});
