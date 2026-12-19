import { describe, expect, it } from 'vitest';

import { JobSource } from '../common/enums/job.enums.js';

import { parseScraperCommand } from './scraper-cli.js';

describe('parseScraperCommand', () => {
  it('defaults to the safe plan mode', () => {
    expect(parseScraperCommand([])).toEqual({
      mode: 'PLAN',
    });
  });

  it.each([
    ['plan', 'PLAN'],
    ['schedule', 'SCHEDULE'],
    ['watch', 'WATCH'],
    ['fallback', 'FALLBACK'],
  ] as const)('parses %s command', (command, mode) => {
    expect(parseScraperCommand([command])).toEqual({ mode });
  });

  it('uses configured sources for once without arguments', () => {
    expect(parseScraperCommand(['once'])).toEqual({
      mode: 'ONCE',
      sources: [],
    });
  });

  it('normalizes and deduplicates explicit sources', () => {
    expect(parseScraperCommand(['once', 'djinni', ' DOU ', 'DJINNI'])).toEqual({
      mode: 'ONCE',

      sources: [JobSource.DJINNI, JobSource.DOU],
    });
  });

  it.each(['unknown', 'djinni'])('rejects unknown command %s', (command) => {
    expect(() => parseScraperCommand([command])).toThrow(
      'Unknown scraper command',
    );
  });

  it.each(['plan', 'schedule', 'watch', 'fallback'])(
    'rejects extra arguments for %s',
    (command) => {
      expect(() => parseScraperCommand([command, 'djinni'])).toThrow(
        /not accept arguments/u,
      );
    },
  );

  it.each(['unknown', ' '])('rejects invalid source "%s"', (source) => {
    expect(() => parseScraperCommand(['once', source])).toThrow(
      'Unknown job source',
    );
  });
});
