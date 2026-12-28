import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { HttpService } from '../../http/http.service.js';

import { JobSource } from '../../common/enums/job.enums.js';

import { normalizedJobSchema } from '../../common/schemas/normalized-job.schema.js';

import type { JobicoParser } from './jobico.parser.js';

import type { JobicoNormalizer } from './jobico.normalizer.js';

import type { JobicoRawJob } from './jobico.schema.js';

import { JOBICO_CONFIG } from './jobico.config.js';

import { JobicoAdapter } from './jobico.adapter.js';

const rawJob: JobicoRawJob = {
  externalId: 'job-123',

  title: 'Junior Fullstack Developer',

  company: 'Test Company',

  url: 'https://jobico.io/jobs/test-developer',

  description: 'Knowledge of React and Node.js.',

  publishedAt: '2026-12-05T12:00:39.521Z',

  employmentTypeText: 'full-time',

  locationTypeText: 'remote',
};

const normalizedJob = normalizedJobSchema.parse({
  source: JobSource.JOBICO,

  externalId: rawJob.externalId,

  title: rawJob.title,

  company: rawJob.company,

  url: rawJob.url,

  description: rawJob.description,

  publishedAt: rawJob.publishedAt,

  category: 'FULLSTACK',

  seniority: 'JUNIOR',

  workFormat: 'REMOTE',

  employmentType: 'FULL_TIME',

  skills: ['Node.js', 'React'],
});

describe('JobicoAdapter', () => {
  const getXmlMock = vi.fn<HttpService['getXml']>();

  const parseFeedMock = vi.fn<JobicoParser['parseFeed']>();

  const normalizeMock = vi.fn<JobicoNormalizer['normalize']>();

  let adapter: JobicoAdapter;

  beforeEach(() => {
    getXmlMock.mockReset();
    parseFeedMock.mockReset();
    normalizeMock.mockReset();

    adapter = new JobicoAdapter(
      {
        getXml: getXmlMock,
      } as unknown as HttpService,

      {
        parseFeed: parseFeedMock,
      } as unknown as JobicoParser,

      {
        normalize: normalizeMock,
      } as unknown as JobicoNormalizer,
    );
  });

  it('identifies itself as JOBICO source', () => {
    expect(adapter.source).toBe(JobSource.JOBICO);
  });

  describe('fetchJobs', () => {
    it('fetches and parses a single XML feed', async () => {
      const xml = '<source><job /></source>';

      const jobs = [
        rawJob,
        {
          ...rawJob,
          externalId: 'job-456',
        },
      ];

      getXmlMock.mockResolvedValue(xml);

      parseFeedMock.mockReturnValue([
        ...jobs,
        ...[
          'VIP Account Manager',
          'Payment Officer',
          'Програміст BAS',
          'QA Engineer (JS)',
        ].map((title) => ({ ...rawJob, title })),
      ]);

      await expect(adapter.fetchJobs()).resolves.toEqual(jobs);

      expect(getXmlMock).toHaveBeenCalledExactlyOnceWith(
        JOBICO_CONFIG.feedUrl,
        JOBICO_CONFIG.maxFeedBytes,
      );

      expect(parseFeedMock).toHaveBeenCalledExactlyOnceWith(xml);

      expect(normalizeMock).not.toHaveBeenCalled();
    });

    it('propagates HTTP errors without invoking the parser', async () => {
      const error = new Error('HTTP 403 Forbidden');

      getXmlMock.mockRejectedValue(error);

      await expect(adapter.fetchJobs()).rejects.toBe(error);

      expect(getXmlMock).toHaveBeenCalledTimes(1);

      expect(parseFeedMock).not.toHaveBeenCalled();
    });

    it('propagates parser errors without refetching the feed', async () => {
      const xml = '<invalid />';

      const error = new Error('Invalid Jobico XML response');

      getXmlMock.mockResolvedValue(xml);

      parseFeedMock.mockImplementation(() => {
        throw error;
      });

      await expect(adapter.fetchJobs()).rejects.toBe(error);

      expect(getXmlMock).toHaveBeenCalledTimes(1);

      expect(parseFeedMock).toHaveBeenCalledTimes(1);
    });
  });

  describe('normalizeJob', () => {
    it('delegates normalization to JobicoNormalizer', () => {
      normalizeMock.mockReturnValue(normalizedJob);

      expect(adapter.normalizeJob(rawJob)).toEqual(normalizedJob);

      expect(normalizeMock).toHaveBeenCalledExactlyOnceWith(rawJob);

      expect(getXmlMock).not.toHaveBeenCalled();

      expect(parseFeedMock).not.toHaveBeenCalled();
    });

    it('propagates normalization errors', () => {
      const error = new Error('Invalid normalized vacancy');

      normalizeMock.mockImplementation(() => {
        throw error;
      });

      expect(() => adapter.normalizeJob(rawJob)).toThrow(error);

      expect(normalizeMock).toHaveBeenCalledTimes(1);
    });
  });
});
