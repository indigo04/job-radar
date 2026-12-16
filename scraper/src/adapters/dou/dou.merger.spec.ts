import { beforeEach, describe, expect, it } from 'vitest';

import { DouMerger } from './dou.merger.js';

import {
  DOU_LIST_JOB_FIXTURE,
  DOU_RSS_JOB_FIXTURE,
  DOU_RAW_JOB_FIXTURE,
} from './dou.fixture.js';

describe('DouMerger', () => {
  let merger: DouMerger;

  beforeEach(() => {
    merger = new DouMerger();
  });

  describe('merge', () => {
    it('merges HTML and RSS vacancies', () => {
      const jobs = merger.merge(
        [DOU_LIST_JOB_FIXTURE],
        [DOU_RSS_JOB_FIXTURE],
        { category: 'Front End' },
        '0-1',
      );

      expect(jobs).toHaveLength(1);

      expect(jobs[0]).toEqual(DOU_RAW_JOB_FIXTURE);
    });

    it('skips HTML vacancies without RSS data', () => {
      const jobs = merger.merge(
        [DOU_LIST_JOB_FIXTURE],
        [],
        { category: 'Front End' },
        '0-1',
      );

      expect(jobs).toEqual([]);
    });

    it('matches vacancies by externalId', () => {
      const jobs = merger.merge(
        [DOU_LIST_JOB_FIXTURE],
        [
          {
            ...DOU_RSS_JOB_FIXTURE,
            externalId: '999999',
          },
        ],
        { category: 'Front End' },
        '0-1',
      );

      expect(jobs).toEqual([]);
    });
  });

  describe('deduplicate', () => {
    it('removes duplicate vacancies', () => {
      const jobs = merger.deduplicate([
        DOU_RAW_JOB_FIXTURE,
        DOU_RAW_JOB_FIXTURE,
      ]);

      expect(jobs).toHaveLength(1);
    });

    it('preserves search context', () => {
      const jobs = merger.deduplicate([
        DOU_RAW_JOB_FIXTURE,
        {
          ...DOU_RAW_JOB_FIXTURE,

          searchCategories: ['Node.js'],

          searchKeywords: ['Fullstack'],

          experienceRanges: ['1-3'],
        },
      ]);

      expect(jobs).toHaveLength(1);

      expect(jobs[0]).toMatchObject({
        searchCategories: ['Front End', 'Node.js'],

        searchKeywords: ['Fullstack'],

        experienceRanges: ['0-1', '1-3'],
      });
    });

    it('keeps the latest vacancy version', () => {
      const jobs = merger.deduplicate([
        DOU_RAW_JOB_FIXTURE,
        {
          ...DOU_RAW_JOB_FIXTURE,

          description: 'Updated description',

          publishedAt: '2026-12-04T12:00:00.000Z',
        },
      ]);

      expect(jobs).toHaveLength(1);

      expect(jobs[0]).toMatchObject({
        description: 'Updated description',

        publishedAt: '2026-12-04T12:00:00.000Z',
      });
    });
  });
});
