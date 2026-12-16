import 'reflect-metadata';

import { Test } from '@nestjs/testing';

import { afterEach, describe, expect, it, vi } from 'vitest';

import { AppModule } from '../app.module.js';

import { JobSource } from '../common/enums/job.enums.js';

import { ScraperConfigService } from './scraper-config.service.js';

describe('ScraperConfigService integration', () => {
  function configureEnvironment(sources: string): void {
    vi.stubEnv('SCRAPER_ENABLED_SOURCES', sources);

    vi.stubEnv('SCRAPER_SCHEDULER_ENABLED', 'false');

    vi.stubEnv('SCRAPE_INTERVAL_MINUTES', '15');
  }

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('loads enabled sources from environment', async () => {
    configureEnvironment('DJINNI,DOU');

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    try {
      const service = moduleRef.get(ScraperConfigService);

      expect(service.getConfig()).toEqual({
        enabledSources: [JobSource.DJINNI, JobSource.DOU],
        schedulerEnabled: false,
        intervalMinutes: 15,
      });

      expect(service.isSourceEnabled(JobSource.DJINNI)).toBe(true);

      expect(service.isSourceEnabled(JobSource.DOU)).toBe(true);

      expect(service.isSourceEnabled(JobSource.JOBICO)).toBe(false);
    } finally {
      await moduleRef.close();
    }
  });

  it('supports explicit Jobico configuration', async () => {
    configureEnvironment('JOBICO');

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    try {
      const service = moduleRef.get(ScraperConfigService);

      expect(service.isSourceEnabled(JobSource.JOBICO)).toBe(true);

      expect(service.isSourceEnabled(JobSource.DJINNI)).toBe(false);

      expect(service.getConfig().schedulerEnabled).toBe(false);
    } finally {
      await moduleRef.close();
    }
  });

  it('supports configuration without enabled sources', async () => {
    configureEnvironment('');

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    try {
      const service = moduleRef.get(ScraperConfigService);

      expect(service.getConfig().enabledSources).toEqual([]);

      for (const source of Object.values(JobSource)) {
        expect(service.isSourceEnabled(source)).toBe(false);
      }
    } finally {
      await moduleRef.close();
    }
  });

  it.each([JobSource.WORK_UA, JobSource.ROBOTA_UA])(
    'rejects unregistered enabled source %s',
    async (source) => {
      configureEnvironment(source);

      await expect(
        Test.createTestingModule({
          imports: [AppModule],
        }).compile(),
      ).rejects.toThrow(`Enabled source has no registered adapter: ${source}`);
    },
  );
});
