import { UnauthorizedException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { expect, it, vi } from 'vitest';
import { OwnerAuthService } from '../auth/owner-auth.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { SourceHealthController } from './source-health.controller.js';

/** Exercise the private projection even for incomplete or legacy database records. */
async function fixture() {
  const owner = vi.fn();
  const query = vi.fn();
  const module = await Test.createTestingModule({
    controllers: [SourceHealthController],
    providers: [
      { provide: OwnerAuthService, useValue: { owner } },
      { provide: PrismaService, useValue: { $queryRaw: query } },
    ],
  }).compile();
  return { controller: module.get(SourceHealthController), owner, query };
}

it('checks the owner before any source lookup', async () => {
  const { controller, owner, query } = await fixture();
  owner.mockRejectedValue(new UnauthorizedException());
  await expect(controller.read(undefined)).rejects.toThrow(
    UnauthorizedException,
  );
  expect(query).not.toHaveBeenCalled();
});

it('keeps empty sources, isolates runs and removes untrusted diagnostics', async () => {
  const { controller, owner, query } = await fixture();
  const date = new Date('2027-01-01T12:00:00Z');
  const run = {
    name: 'WEB3_CAREER',
    lastSuccessAt: date,
    trigger: 'GITHUB_ACTIONS',
    status: 'PARTIAL',
    startedAt: date,
    finishedAt: date,
    jobsCreated: 1,
    jobsNormalized: 3,
    jobsRejected: 1,
    code: 'HTTP_FORBIDDEN',
    httpStatus: 403,
    message: 'private',
  };
  query.mockResolvedValueOnce([
    { name: 'DOU', lastSuccessAt: null, startedAt: null },
    {
      ...run,
      trigger: 'LOCAL',
      status: 'RUNNING',
      finishedAt: null,
      code: 'private',
      httpStatus: 'private',
    },
    run,
  ]);
  query.mockResolvedValueOnce([{ measured: date, last: date, bytes: 123n }]);
  const { sources: data, system } = await controller.read('owner');
  expect(system).toMatchObject({
    lastAutomaticAt: date.toISOString(),
    databaseBytes: 123,
  });
  expect(system.memoryBytes).toBeGreaterThan(0);
  expect(owner).toHaveBeenCalledWith('owner');
  expect(query.mock.calls[0][1]).toBe(10);
  expect(data[0]).toEqual({ name: 'DOU', lastSuccessAt: null, runs: [] });
  expect(data[1].lastSuccessAt).toBe(date.toISOString());
  expect(data[1].runs).toMatchObject([
    { trigger: 'LOCAL', finishedAt: null, code: null, httpStatus: null },
    {
      trigger: 'GITHUB_ACTIONS',
      finishedAt: date.toISOString(),
      code: 'HTTP_FORBIDDEN',
      httpStatus: 403,
      jobsCreated: 1,
      jobsNormalized: 3,
      jobsRejected: 1,
    },
  ]);
  expect(JSON.stringify(data)).not.toContain('private');
  query
    .mockResolvedValueOnce([])
    .mockResolvedValueOnce([{ measured: date, last: null, bytes: 0n }]);
  expect(await controller.read('owner')).toMatchObject({
    sources: [],
    system: { lastAutomaticAt: null },
  });
});
