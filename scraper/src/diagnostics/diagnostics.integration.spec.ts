import 'reflect-metadata';

import { Logger, type INestApplicationContext } from '@nestjs/common';

import { NestFactory } from '@nestjs/core';

import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

import { AppModule } from '../app.module.js';

import { HttpService } from '../http/http.service.js';

import { JobSource } from '../common/enums/job.enums.js';

import { JobicoAdapter } from '../adapters/jobico/jobico.adapter.js';

import { JOBICO_CONFIG } from '../adapters/jobico/jobico.config.js';

import { runSelectedDiagnostics } from './run-selected-diagnostics.js';

import type { DiagnosticsRunner } from './run-selected-diagnostics.js';

const xml = [
  '<?xml version="1.0" encoding="UTF-8"?>',
  '<source>',
  '<publisher>Jobico</publisher>',
  '<publisherurl>https://jobico.io</publisherurl>',
  '<lastBuildDate>2026-12-07T04:15:30.823Z</lastBuildDate>',

  '<job>',
  '<id>jobico-integration-123</id>',
  '<link>https://jobico.io/jobs/test-developer</link>',
  '<title>Junior Fullstack Developer</title>',
  '<company>Test Company</company>',
  '<employmenttype>full-time</employmenttype>',
  '<locationtype>remote</locationtype>',
  '<salary>1300-1500 USD</salary>',
  '<date>2026-12-05T12:00:39.521Z</date>',

  '<description><![CDATA[',
  '<p>Requirements:</p>',
  '<ul>',
  '<li>React</li>',
  '<li>TypeScript</li>',
  '<li>Node.js</li>',
  '</ul>',
  ']]></description>',

  '</job>',
  '</source>',
].join('');

describe('Diagnostics integration', () => {
  let app: INestApplicationContext;

  beforeAll(async () => {
    app = await NestFactory.createApplicationContext(AppModule, {
      logger: false,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    await app?.close();
  });

  it('runs the complete Jobico pipeline through NestJS DI', async () => {
    const httpService = app.get(HttpService);

    const getXml = vi.spyOn(httpService, 'getXml').mockResolvedValue(xml);

    const adapter = app.get(JobicoAdapter);

    expect(adapter.source).toBe(JobSource.JOBICO);

    const rawJobs = await adapter.fetchJobs();

    expect(rawJobs).toHaveLength(1);

    const normalized = rawJobs.map((job) => adapter.normalizeJob(job));

    expect(normalized[0]).toMatchObject({
      source: 'JOBICO',

      externalId: 'jobico-integration-123',

      title: 'Junior Fullstack Developer',

      company: 'Test Company',

      category: 'FULLSTACK',

      seniority: 'JUNIOR',

      workFormat: 'REMOTE',

      employmentType: 'FULL_TIME',

      salaryMin: 1300,

      salaryMax: 1500,

      currency: 'USD',

      publishedAt: '2026-12-05T12:00:39.521Z',
    });

    expect(normalized[0]?.skills).toEqual(
      expect.arrayContaining(['React', 'TypeScript', 'Node.js']),
    );

    expect(getXml).toHaveBeenCalledExactlyOnceWith(
      JOBICO_CONFIG.feedUrl,
      JOBICO_CONFIG.maxFeedBytes,
    );
  });

  it('continues running selected sources after a failure', async () => {
    const visited: JobSource[] = [];

    const diagnostics: DiagnosticsRunner = {
      async run(adapter) {
        visited.push(adapter.source);

        if (adapter.source === JobSource.DJINNI) {
          throw new Error('Test diagnostics failure');
        }
      },
    };

    const logger = new Logger('DiagnosticsIntegration');

    const errorSpy = vi.spyOn(logger, 'error').mockImplementation(() => {});

    const result = await runSelectedDiagnostics(
      app,
      ['djinni', 'dou', 'jobico'],
      diagnostics,
      logger,
    );

    expect(result).toBe(false);

    expect(visited).toEqual([
      JobSource.DJINNI,
      JobSource.DOU,
      JobSource.JOBICO,
    ]);

    expect(errorSpy).toHaveBeenCalledTimes(1);
  });
});
