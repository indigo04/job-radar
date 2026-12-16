import { describe, expect, it } from 'vitest';

import { jobicoRawJobSchema } from './jobico.schema.js';

const validJob = {
  externalId: '6a4f352acd3be655269a1560',

  title: 'Junior Fullstack Developer',

  company: 'Test Company',

  url: 'https://jobico.io/jobs/junior-fullstack-developer-test?utm_source=job-feed&utm_medium=aggregator',

  description: [
    'Requirements:',
    'React and TypeScript',
    'Experience with Node.js',
  ].join('\n'),

  publishedAt: '2026-12-05T12:00:39.521Z',

  employmentTypeText: 'full-time',

  locationTypeText: 'remote',

  country: 'Ukraine',

  city: 'Київ',

  salaryText: '1300-1500 USD',
};

describe('jobicoRawJobSchema', () => {
  describe('Valid jobs', () => {
    it('accepts a complete raw job', () => {
      expect(jobicoRawJobSchema.parse(validJob)).toEqual(validJob);
    });

    it('accepts missing optional metadata', () => {
      const minimalJob = {
        externalId: validJob.externalId,
        title: validJob.title,
        company: validJob.company,
        url: validJob.url,
        description: validJob.description,
        publishedAt: validJob.publishedAt,
      };

      expect(jobicoRawJobSchema.parse(minimalJob)).toEqual(minimalJob);
    });

    it('trims text fields', () => {
      const result = jobicoRawJobSchema.parse({
        ...validJob,

        externalId: ` ${validJob.externalId} `,
        title: ' Junior Fullstack Developer ',
        company: ' Test Company ',
        url: ` ${validJob.url} `,
        description: ' Requirements:\nReact ',
        employmentTypeText: ' full-time ',
        locationTypeText: ' remote ',
        country: ' Ukraine ',
        city: ' Київ ',
        salaryText: ' 1300-1500 USD ',
      });

      expect(result).toEqual({
        ...validJob,
        description: 'Requirements:\nReact',
      });
    });

    it('preserves unknown metadata values', () => {
      const result = jobicoRawJobSchema.parse({
        ...validJob,
        employmentTypeText: 'future-employment-type',
        locationTypeText: 'future-location-type',
      });

      expect(result.employmentTypeText).toBe('future-employment-type');

      expect(result.locationTypeText).toBe('future-location-type');
    });

    it('supports opaque external IDs', () => {
      const result = jobicoRawJobSchema.parse({
        ...validJob,
        externalId: 'job-123456',
      });

      expect(result.externalId).toBe('job-123456');
    });

    it('accepts dates with explicit timezone offsets', () => {
      const publishedAt = '2026-12-05T14:00:39.521+02:00';

      const result = jobicoRawJobSchema.parse({
        ...validJob,
        publishedAt,
      });

      expect(result.publishedAt).toBe(publishedAt);
    });
  });

  describe('Required fields', () => {
    it.each([
      'externalId',
      'title',
      'company',
      'url',
      'description',
      'publishedAt',
    ] as const)('rejects missing %s', (field) => {
      const result = jobicoRawJobSchema.safeParse({
        ...validJob,
        [field]: undefined,
      });

      expect(result.success).toBe(false);
    });

    it.each(['externalId', 'title', 'company', 'description'] as const)(
      'rejects empty %s',
      (field) => {
        const result = jobicoRawJobSchema.safeParse({
          ...validJob,
          [field]: '   ',
        });

        expect(result.success).toBe(false);
      },
    );
  });

  describe('URL validation', () => {
    it.each([
      'http://jobico.io/jobs/example',
      'https://example.com/jobs/example',
      'https://jobico.io.example.com/jobs/example',
      'https://jobico.io/companies/example',
      'javascript:alert(1)',
    ])('rejects invalid vacancy URL "%s"', (url) => {
      const result = jobicoRawJobSchema.safeParse({
        ...validJob,
        url,
      });

      expect(result.success).toBe(false);
    });
  });

  describe('Date validation', () => {
    it.each(['not-a-date', '2026-12-05', '2026-12-05T12:00:39'])(
      'rejects invalid date "%s"',
      (publishedAt) => {
        const result = jobicoRawJobSchema.safeParse({
          ...validJob,
          publishedAt,
        });

        expect(result.success).toBe(false);
      },
    );
  });

  describe('Optional field validation', () => {
    it.each([
      'employmentTypeText',
      'locationTypeText',
      'country',
      'city',
      'salaryText',
    ] as const)('rejects blank optional field %s', (field) => {
      const result = jobicoRawJobSchema.safeParse({
        ...validJob,
        [field]: '   ',
      });

      expect(result.success).toBe(false);
    });
  });
});
