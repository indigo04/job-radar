import { describe, expect, it } from 'vitest';

import type { SourceExecutionStatus } from '../types/source-execution-result.js';

import {
  summarizeSourceResults,
  resolveScrapeExecutionStatus,
} from './scrape-execution-summary.js';

type StatusCase = [
  name: string,
  statuses: readonly SourceExecutionStatus[],
  expected: SourceExecutionStatus,
];

describe('Scrape execution summary', () => {
  const cases: StatusCase[] = [
    ['empty execution', [], 'SKIPPED'],
    ['all sources skipped', ['SKIPPED', 'SKIPPED'], 'SKIPPED'],
    ['all sources successful', ['SUCCESS', 'SUCCESS'], 'SUCCESS'],
    ['success with partial result', ['SUCCESS', 'PARTIAL'], 'PARTIAL'],
    ['success with failed source', ['SUCCESS', 'FAILED'], 'PARTIAL'],
    ['success with skipped source', ['SUCCESS', 'SKIPPED'], 'PARTIAL'],
    ['partial result with failure', ['PARTIAL', 'FAILED'], 'PARTIAL'],
    ['all sources failed', ['FAILED', 'FAILED'], 'FAILED'],
    ['failure with skipped source', ['FAILED', 'SKIPPED'], 'FAILED'],
    ['all sources partial', ['PARTIAL', 'PARTIAL'], 'PARTIAL'],
  ];

  it.each(cases)('resolves %s', (_name, statuses, expected) => {
    const counts = {
      requested: statuses.length,

      success: statuses.filter((status) => status === 'SUCCESS').length,

      partial: statuses.filter((status) => status === 'PARTIAL').length,

      failed: statuses.filter((status) => status === 'FAILED').length,

      skipped: statuses.filter((status) => status === 'SKIPPED').length,
    };

    expect(resolveScrapeExecutionStatus(counts)).toBe(expected);
  });

  it('summarizes empty results', () => {
    expect(summarizeSourceResults([])).toEqual({
      sources: {
        requested: 0,
        success: 0,
        partial: 0,
        failed: 0,
        skipped: 0,
      },

      jobs: {
        knownFetched: 0,
        sourcesWithoutFetchCount: 0,
        normalized: 0,
        rejected: 0,
        duplicates: 0,
      },
    });
  });
});
