import { describe, expect, it } from 'vitest';

import { JobSource } from '../common/enums/job.enums.js';

import { parseScraperConfig } from './scraper.config.js';

describe('parseScraperConfig', () => {
  it('uses safe defaults', () => {
    expect(parseScraperConfig({})).toEqual({
      enabledSources: [],
      schedulerEnabled: false,
      intervalMinutes: 15,
    });
  });

  it('parses explicit configuration', () => {
    expect(
      parseScraperConfig({
        enabledSources: 'DJINNI,DOU',
        schedulerEnabled: 'true',
        intervalMinutes: '30',
      }),
    ).toEqual({
      enabledSources: [JobSource.DJINNI, JobSource.DOU],
      schedulerEnabled: true,
      intervalMinutes: 30,
    });
  });

  describe('Enabled sources', () => {
    it('normalizes and deduplicates sources', () => {
      const config = parseScraperConfig({
        enabledSources: ' dou, djinni, DOU, jobico ',
      });

      expect(config.enabledSources).toEqual([
        JobSource.DOU,
        JobSource.DJINNI,
        JobSource.JOBICO,
      ]);
    });

    it('allows an empty source list', () => {
      const config = parseScraperConfig({
        enabledSources: '   ',
      });

      expect(config.enabledSources).toEqual([]);
    });

    it.each(['DJINI', 'ALL', 'DJINNI,,DOU', 'DJINNI,', ' , '])(
      'rejects invalid source list "%s"',
      (value) => {
        expect(() =>
          parseScraperConfig({
            enabledSources: value,
          }),
        ).toThrow('Invalid SCRAPER_ENABLED_SOURCES');
      },
    );
  });

  describe('Scheduler enabled', () => {
    it.each([
      ['true', true],
      ['false', false],
      ['TRUE', true],
      [' false ', false],
    ] as const)('parses "%s" as %s', (value, expected) => {
      const config = parseScraperConfig({
        enabledSources: 'DJINNI',
        schedulerEnabled: value,
      });

      expect(config.schedulerEnabled).toBe(expected);
    });

    it.each(['1', 'yes', ''])('rejects invalid boolean "%s"', (value) => {
      expect(() =>
        parseScraperConfig({
          schedulerEnabled: value,
        }),
      ).toThrow('SCRAPER_SCHEDULER_ENABLED must be true or false');
    });
  });

  describe('Scrape interval', () => {
    it.each([
      ['1', 1],
      ['15', 15],
      ['1440', 1440],
    ] as const)('parses "%s" as %s minutes', (value, expected) => {
      const config = parseScraperConfig({
        intervalMinutes: value,
      });

      expect(config.intervalMinutes).toBe(expected);
    });

    it.each(['0', '-1', '1.5', '15m', '1e2', '1441', ''])(
      'rejects invalid interval "%s"',
      (value) => {
        expect(() =>
          parseScraperConfig({
            intervalMinutes: value,
          }),
        ).toThrow('SCRAPE_INTERVAL_MINUTES');
      },
    );
  });

  it('rejects scheduler without enabled sources', () => {
    expect(() =>
      parseScraperConfig({
        schedulerEnabled: 'true',
        enabledSources: '',
      }),
    ).toThrow('Cannot enable scheduler without enabled sources');
  });

  it('returns immutable configuration', () => {
    const config = parseScraperConfig({
      enabledSources: 'DJINNI,DOU',
    });

    expect(Object.isFrozen(config)).toBe(true);

    expect(Object.isFrozen(config.enabledSources)).toBe(true);
  });
});
