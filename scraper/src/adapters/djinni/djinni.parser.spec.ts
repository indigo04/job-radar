import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { Logger } from '@nestjs/common';

import { DjinniParser } from './djinni.parser.js';

import { DJINNI_JOB_FIXTURE, createDjinniHtml } from './djinni.fixture.js';

import { buildDjinniUrl } from './djinni-url.builder.js';

describe('DjinniParser', () => {
  let parser: DjinniParser;

  beforeEach(() => {
    parser = new DjinniParser();
    vi.spyOn(Logger.prototype, 'debug').mockImplementation(() => {});

    vi.spyOn(Logger.prototype, 'log').mockImplementation(() => {});

    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => {});

    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('parse', () => {
    it('should parse JSON-LD job postings', () => {
      const html = createDjinniHtml();

      const jobs = parser.parse(html);

      expect(jobs).toHaveLength(1);

      expect(jobs[0]).toMatchObject({
        identifier: 861129,
        title: 'Junior Full Stack Developer',
        category: 'Fullstack',

        hiringOrganization: {
          name: 'TenThousand',
        },
      });
    });

    it('should extract additional HTML metadata', () => {
      const jobs = parser.parse(createDjinniHtml());

      expect(jobs[0]).toMatchObject({
        location: 'Країни Європи та Україна',
        englishText: 'Англійська - B2',
        workFormatText: 'Тільки віддалено',
      });
    });

    it('should remove duplicate jobs', () => {
      const html = createDjinniHtml([DJINNI_JOB_FIXTURE, DJINNI_JOB_FIXTURE]);

      expect(parser.parse(html)).toHaveLength(1);
    });

    it('should parse multiple unique jobs', () => {
      const html = createDjinniHtml([
        DJINNI_JOB_FIXTURE,
        {
          ...DJINNI_JOB_FIXTURE,
          identifier: 861130,
          title: 'Backend Developer',
        },
      ]);

      expect(parser.parse(html)).toHaveLength(2);
    });

    it('should skip invalid jobs', () => {
      const html = createDjinniHtml([
        DJINNI_JOB_FIXTURE,
        {
          '@type': 'JobPosting',
          identifier: 123,
        },
      ]);

      expect(parser.parse(html)).toHaveLength(1);
    });

    it('should reject job cards without valid JSON-LD', () => {
      const html = createDjinniHtml([]);

      expect(() => parser.parse(html)).toThrow();
    });

    it('should reject a blocked page', () => {
      const html = `
        <html>
          <head>
            <title>Access Denied</title>
          </head>
          <body>Forbidden</body>
        </html>
      `;

      expect(() => parser.parse(html)).toThrow('Djinni access blocked');
    });

    it('should reject unexpected HTML', () => {
      const html = `
        <html>
          <head>
            <title>Example Domain</title>
          </head>
          <body>Example content</body>
        </html>
      `;

      expect(() => parser.parse(html)).toThrow('Unexpected Djinni page');
    });

    it('should reject an empty response', () => {
      expect(() => parser.parse('')).toThrow();
    });
  });

  describe('getNextPageUrl', () => {
    it('should return the next valid page URL', () => {
      const currentUrl = buildDjinniUrl(1);
      const nextUrl = buildDjinniUrl(2);

      const html = createDjinniHtml(
        [DJINNI_JOB_FIXTURE],
        `<li>
          <a class="page-link" href="${nextUrl}">2</a>
        </li>`,
      );

      expect(parser.getNextPageUrl(html, currentUrl)).toBe(nextUrl);
    });

    it('should stop when the next page does not exist', () => {
      const html = createDjinniHtml();

      expect(parser.getNextPageUrl(html, buildDjinniUrl(4))).toBeUndefined();
    });

    it('should reject pagination without search filters', () => {
      const html = createDjinniHtml(
        [DJINNI_JOB_FIXTURE],
        `<li>
          <a class="page-link" href="/jobs/?page=2">
            2
          </a>
        </li>`,
      );

      expect(parser.getNextPageUrl(html, buildDjinniUrl(1))).toBeUndefined();
    });

    it('should reject pagination to another domain', () => {
      const html = createDjinniHtml(
        [DJINNI_JOB_FIXTURE],
        `<li>
          <a
            class="page-link"
            href="https://example.com/jobs/?page=2"
          >
            2
          </a>
        </li>`,
      );

      expect(parser.getNextPageUrl(html, buildDjinniUrl(1))).toBeUndefined();
    });

    it('should not skip intermediate pages', () => {
      const html = createDjinniHtml(
        [DJINNI_JOB_FIXTURE],
        `<li>
          <a
            class="page-link"
            href="${buildDjinniUrl(3)}"
          >
            3
          </a>
        </li>`,
      );

      expect(parser.getNextPageUrl(html, buildDjinniUrl(1))).toBeUndefined();
    });
  });
});
