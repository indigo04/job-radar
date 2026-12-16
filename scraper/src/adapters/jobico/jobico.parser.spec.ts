import { describe, expect, it } from 'vitest';

import { JOBICO_CONFIG } from './jobico.config.js';

import { JobicoParser } from './jobico.parser.js';

const defaultFields = {
  id: '6a4f352acd3be655269a1560',

  link: 'https://jobico.io/jobs/test-developer?utm_source=job-feed&amp;utm_medium=aggregator',

  title: 'Junior Fullstack Developer',

  company: 'Test &amp; Company',

  employmenttype: 'full-time',

  locationtype: 'remote',

  country: 'Ukraine',

  city: 'Київ',

  salary: '1300-1500 USD',

  date: '2026-12-05T12:00:39.521Z',

  description: [
    '<![CDATA[',
    '<p><strong>Requirements:</strong></p>',
    '<ul><li>React</li><li>TypeScript</li></ul>',
    '<p>Knowledge of Node.js</p>',
    ']]>',
  ].join(''),
};

function createJob(overrides: Record<string, string | undefined> = {}): string {
  const fields = {
    ...defaultFields,
    ...overrides,
  };

  const content = Object.entries(fields)
    .filter(([, value]) => value !== undefined)
    .map(([name, value]) => `<${name}>${value}</${name}>`)
    .join('');

  return `<job>${content}</job>`;
}

function createFeed(jobs: string[]): string {
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<source>',
    '<publisher>Jobico</publisher>',
    '<publisherurl>https://jobico.io</publisherurl>',
    '<lastBuildDate>2026-12-07T04:15:30.823Z</lastBuildDate>',
    ...jobs,
    '</source>',
  ].join('\n');
}

describe('JobicoParser', () => {
  const parser = new JobicoParser();

  describe('Valid feeds', () => {
    it('parses a complete XML vacancy', () => {
      const jobs = parser.parseFeed(createFeed([createJob()]));

      expect(jobs).toEqual([
        {
          externalId: defaultFields.id,

          title: 'Junior Fullstack Developer',

          company: 'Test & Company',

          url: 'https://jobico.io/jobs/test-developer?utm_source=job-feed&utm_medium=aggregator',

          description: [
            'Requirements:',
            'React',
            'TypeScript',
            'Knowledge of Node.js',
          ].join('\n'),

          publishedAt: defaultFields.date,

          employmentTypeText: 'full-time',

          locationTypeText: 'remote',

          country: 'Ukraine',

          city: 'Київ',

          salaryText: '1300-1500 USD',
        },
      ]);
    });

    it('parses multiple vacancies', () => {
      const jobs = parser.parseFeed(
        createFeed([
          createJob({ id: 'job-1' }),
          createJob({ id: 'job-2' }),
          createJob({ id: 'job-3' }),
        ]),
      );

      expect(jobs.map((job) => job.externalId)).toEqual([
        'job-1',
        'job-2',
        'job-3',
      ]);
    });

    it('accepts missing optional fields', () => {
      const [job] = parser.parseFeed(
        createFeed([
          createJob({
            employmenttype: undefined,
            locationtype: undefined,
            country: undefined,
            city: undefined,
            salary: undefined,
          }),
        ]),
      );

      expect(job?.employmentTypeText).toBeUndefined();

      expect(job?.locationTypeText).toBeUndefined();

      expect(job?.country).toBeUndefined();

      expect(job?.city).toBeUndefined();

      expect(job?.salaryText).toBeUndefined();
    });

    it('converts blank optional fields to undefined', () => {
      const [job] = parser.parseFeed(
        createFeed([
          createJob({
            employmenttype: '',
            locationtype: '   ',
            country: '',
            city: '   ',
            salary: '',
          }),
        ]),
      );

      expect(job?.employmentTypeText).toBeUndefined();

      expect(job?.locationTypeText).toBeUndefined();

      expect(job?.country).toBeUndefined();

      expect(job?.city).toBeUndefined();

      expect(job?.salaryText).toBeUndefined();
    });

    it('preserves unknown metadata values', () => {
      const [job] = parser.parseFeed(
        createFeed([
          createJob({
            employmenttype: 'future-type',
            locationtype: 'future-location',
          }),
        ]),
      );

      expect(job?.employmentTypeText).toBe('future-type');

      expect(job?.locationTypeText).toBe('future-location');
    });

    it('preserves opaque external IDs', () => {
      const [job] = parser.parseFeed(
        createFeed([
          createJob({
            id: 'custom-job-id-123',
          }),
        ]),
      );

      expect(job?.externalId).toBe('custom-job-id-123');
    });
  });

  describe('Required fields', () => {
    it.each(['id', 'link', 'title', 'company', 'description', 'date'])(
      'rejects missing XML field "%s"',
      (field) => {
        const xml = createFeed([
          createJob({
            [field]: undefined,
          }),
        ]);

        expect(() => parser.parseFeed(xml)).toThrow('Invalid Jobico job');
      },
    );
  });

  describe('Invalid feed structure', () => {
    const validFeed = createFeed([createJob()]);

    it.each([
      ['empty response', ''],
      ['HTML response', '<html><body>Access denied</body></html>'],
      ['missing closing root', validFeed.replace('</source>', '')],
      [
        'incorrect publisher',
        validFeed.replace(
          '<publisher>Jobico</publisher>',
          '<publisher>Unknown</publisher>',
        ),
      ],
      [
        'missing publisher',
        validFeed.replace('<publisher>Jobico</publisher>', ''),
      ],
      [
        'missing build date',
        validFeed.replace(/<lastBuildDate>.*?<\/lastBuildDate>/, ''),
      ],
      [
        'invalid build date',
        validFeed.replace('2026-12-07T04:15:30.823Z', 'invalid-date'),
      ],
      ['empty feed', createFeed([])],
    ])('rejects %s', (_name, xml) => {
      expect(() => parser.parseFeed(xml)).toThrow();
    });

    it('rejects oversized responses', () => {
      const xml = ' '.repeat(JOBICO_CONFIG.maxFeedBytes) + validFeed;

      expect(() => parser.parseFeed(xml)).toThrow(
        'Jobico feed exceeds size limit',
      );
    });

    it('rejects unsupported XML declarations', () => {
      const xml = ['<!DOCTYPE source>', validFeed].join('\n');

      expect(() => parser.parseFeed(xml)).toThrow(
        'Jobico feed contains unsupported XML declarations',
      );
    });
  });

  describe('Invalid vacancy data', () => {
    it('rejects duplicate external IDs', () => {
      const xml = createFeed([createJob(), createJob()]);

      expect(() => parser.parseFeed(xml)).toThrow('Duplicate Jobico job ID');
    });

    it('rejects duplicate required XML fields', () => {
      const job = createJob().replace('</job>', '<id>another-id</id></job>');

      expect(() => parser.parseFeed(createFeed([job]))).toThrow(
        'Duplicate XML field "id"',
      );
    });

    it('rejects duplicate optional XML fields', () => {
      const job = createJob().replace(
        '</job>',
        '<salary>2000 USD</salary></job>',
      );

      expect(() => parser.parseFeed(createFeed([job]))).toThrow(
        'Duplicate XML field "salary"',
      );
    });

    it('rejects invalid vacancy URLs', () => {
      const xml = createFeed([
        createJob({
          link: 'https://example.com/jobs/test',
        }),
      ]);

      expect(() => parser.parseFeed(xml)).toThrow('Invalid Jobico job');
    });

    it('rejects invalid publication dates', () => {
      const xml = createFeed([
        createJob({
          date: 'invalid-date',
        }),
      ]);

      expect(() => parser.parseFeed(xml)).toThrow('Invalid Jobico job');
    });

    it('rejects descriptions without visible text', () => {
      const xml = createFeed([
        createJob({
          description: '<![CDATA[<p> </p>]]>',
        }),
      ]);

      expect(() => parser.parseFeed(xml)).toThrow('Invalid Jobico job');
    });
  });
});
