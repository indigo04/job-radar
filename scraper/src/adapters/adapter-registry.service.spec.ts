import 'reflect-metadata';

import { Web3CareerAdapter, FindWeb3Adapter } from './web3/boards.adapter.js';
import { CareersAdapter } from './careers/careers.adapter.js';
import { AshbyWeb3Adapter, LeverWeb3Adapter } from './web3/web3.adapter.js';
import { RobotaAdapter } from './robota/robota.adapter.js';
import { NestFactory } from '@nestjs/core';

import type { INestApplicationContext } from '@nestjs/common';

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { AppModule } from '../app.module.js';

import { JobSource } from '../common/enums/job.enums.js';

import { AdapterRegistryService } from './adapter-registry.service.js';

import { DjinniAdapter } from './djinni/djinni.adapter.js';
import { DouAdapter } from './dou/dou.adapter.js';
import { JobicoAdapter } from './jobico/jobico.adapter.js';

describe('AdapterRegistryService', () => {
  let app: INestApplicationContext;
  let registry: AdapterRegistryService;

  beforeAll(async () => {
    app = await NestFactory.createApplicationContext(AppModule, {
      logger: false,
    });

    registry = app.get(AdapterRegistryService);
  });

  afterAll(async () => {
    await app?.close();
  });

  it('registers all implemented adapters', () => {
    expect(registry.getSources()).toEqual([
      JobSource.DJINNI,
      JobSource.DOU,
      JobSource.JOBICO,
      JobSource.ROBOTA_UA,
      JobSource.ASHBY_WEB3,
      JobSource.LEVER_WEB3,
      JobSource.CAREERS,
      JobSource.WEB3_CAREER,
      JobSource.FIND_WEB3,
    ]);
  });

  it.each([
    [JobSource.DJINNI, true],
    [JobSource.DOU, true],
    [JobSource.JOBICO, true],
    [JobSource.WORK_UA, false],
    [JobSource.ROBOTA_UA, true],
    [JobSource.ASHBY_WEB3, true],
    [JobSource.LEVER_WEB3, true],
    [JobSource.CAREERS, true],
    [JobSource.WEB3_CAREER, true],
    [JobSource.FIND_WEB3, true],
  ] as const)('checks registration for %s', (source, expected) => {
    expect(registry.has(source)).toBe(expected);
  });

  it.each([
    JobSource.DJINNI,
    JobSource.DOU,
    JobSource.JOBICO,
    JobSource.ROBOTA_UA,
    JobSource.ASHBY_WEB3,
    JobSource.LEVER_WEB3,
    JobSource.CAREERS,
    JobSource.WEB3_CAREER,
    JobSource.FIND_WEB3,
  ] as const)('resolves the correct NestJS adapter for %s', (source) => {
    const expected = {
      [JobSource.DJINNI]: app.get(DjinniAdapter),
      [JobSource.DOU]: app.get(DouAdapter),
      [JobSource.JOBICO]: app.get(JobicoAdapter),
      [JobSource.ROBOTA_UA]: app.get(RobotaAdapter),
      [JobSource.ASHBY_WEB3]: app.get(AshbyWeb3Adapter),
      [JobSource.LEVER_WEB3]: app.get(LeverWeb3Adapter),
      [JobSource.CAREERS]: app.get(CareersAdapter),
      [JobSource.WEB3_CAREER]: app.get(Web3CareerAdapter),
      [JobSource.FIND_WEB3]: app.get(FindWeb3Adapter),
    };

    const result = registry.withAdapter(source, (adapter) => {
      expect(adapter).toBe(expected[source]);

      expect(typeof adapter.fetchJobs).toBe('function');

      expect(typeof adapter.normalizeJob).toBe('function');

      return adapter.source;
    });

    expect(result).toBe(source);
  });

  it.each([JobSource.WORK_UA])('rejects unregistered source %s', (source) => {
    const visitor = vi.fn(
      (adapter: { readonly source: JobSource }) => adapter.source,
    );

    expect(() => registry.withAdapter(source, visitor)).toThrow(
      `Adapter is not registered for source: ${source}`,
    );

    expect(visitor).not.toHaveBeenCalled();
  });

  it('does not expose mutable internal registrations', () => {
    const sources = registry.getSources();

    sources.length = 0;

    expect(registry.getSources()).toEqual([
      JobSource.DJINNI,
      JobSource.DOU,
      JobSource.JOBICO,
      JobSource.ROBOTA_UA,
      JobSource.ASHBY_WEB3,
      JobSource.LEVER_WEB3,
      JobSource.CAREERS,
      JobSource.WEB3_CAREER,
      JobSource.FIND_WEB3,
    ]);
  });

  it('propagates visitor errors to the caller', () => {
    const error = new Error('Execution failed');

    expect(() =>
      registry.withAdapter(JobSource.DJINNI, () => {
        throw error;
      }),
    ).toThrow(error);
  });

  it('supports asynchronous visitors', async () => {
    const result = await registry.withAdapter(JobSource.JOBICO, (adapter) =>
      Promise.resolve(adapter.source),
    );

    expect(result).toBe(JobSource.JOBICO);
  });
});
