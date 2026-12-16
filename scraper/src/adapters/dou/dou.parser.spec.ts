import { beforeEach, describe, expect, it } from 'vitest';

import { DouParser } from './dou.parser.js';

import {
  DOU_HTML_FIXTURE,
  DOU_RSS_FIXTURE,
  DOU_LIST_JOB_FIXTURE,
  DOU_RSS_JOB_FIXTURE,
} from './dou.fixture.js';

describe('DouParser', () => {
  let parser: DouParser;

  beforeEach(() => {
    parser = new DouParser();
  });

  describe('getTotalJobsCount', () => {
    it.each([
      ['1 вакансія', 1],
      ['4 вакансії', 4],
      ['8 вакансій', 8],
      ['0 вакансій', 0],
      ['1 250 вакансій', 1250],
      ['1\u00a0250 вакансій', 1250],
      ['Немає вакансій в категорії Blockchain віддалено для початківців', 0],
      ['Немає вакансій за запитом «Solidity» віддалено', 0],
      ['Немає вакансій', 0],
    ])('parses "%s"', (heading, expected) => {
      const html = `
      <div class="b-vacancies-head">
        <h1>${heading}</h1>
      </div>
    `;

      expect(parser.getTotalJobsCount(html)).toBe(expected);
    });

    it('returns undefined for missing count', () => {
      expect(parser.getTotalJobsCount('<html></html>')).toBeUndefined();
    });

    it('returns undefined for an unknown heading', () => {
      const html = `
      <div class="b-vacancies-head">
        <h1>Вакансії DOU</h1>
      </div>
    `;

      expect(parser.getTotalJobsCount(html)).toBeUndefined();
    });

    it('returns undefined for an empty heading', () => {
      const html = `
      <div class="b-vacancies-head">
        <h1></h1>
      </div>
    `;

      expect(parser.getTotalJobsCount(html)).toBeUndefined();
    });
  });

  describe('parseList', () => {
    it('parses HTML vacancy', () => {
      const jobs = parser.parseList(DOU_HTML_FIXTURE);

      expect(jobs).toHaveLength(1);

      expect(jobs[0]).toMatchObject(DOU_LIST_JOB_FIXTURE);
    });

    it('removes tracking parameters', () => {
      const [job] = parser.parseList(DOU_HTML_FIXTURE);

      expect(job.url).toBe(DOU_LIST_JOB_FIXTURE.url);
    });

    it('detects promoted vacancies', () => {
      const html = DOU_HTML_FIXTURE.replace(
        'class="l-vacancy"',
        'class="l-vacancy __hot"',
      );

      const [job] = parser.parseList(html);

      expect(job.isHot).toBe(true);
    });

    it('rejects unexpected HTML', () => {
      expect(() => parser.parseList('<html></html>')).toThrow(
        'DOU vacancy list container not found',
      );
    });

    it('rejects cards without valid vacancy data', () => {
      const html = `
        <div id="vacancyListId">
          <li class="l-vacancy"></li>
        </div>
      `;

      expect(() => parser.parseList(html)).toThrow(
        'DOU contains vacancy cards but no valid jobs',
      );
    });
  });

  describe('parseRss', () => {
    it('parses RSS vacancy', () => {
      const jobs = parser.parseRss(DOU_RSS_FIXTURE);

      expect(jobs).toHaveLength(1);

      expect(jobs[0]).toMatchObject({
        externalId: DOU_RSS_JOB_FIXTURE.externalId,
        url: DOU_RSS_JOB_FIXTURE.url,
        publishedAt: DOU_RSS_JOB_FIXTURE.publishedAt,
      });
    });

    it('converts description HTML to plain text', () => {
      const [job] = parser.parseRss(DOU_RSS_FIXTURE);

      expect(job.description).toContain('React and TypeScript');

      expect(job.description).toContain('English at B1 or higher');

      expect(job.description).toContain('\n');

      expect(job.description).not.toContain('<p>');

      expect(job.description).not.toContain('Відгукнутись');
    });

    it('rejects invalid RSS response', () => {
      expect(() => parser.parseRss('<html>Access denied</html>')).toThrow(
        'Invalid DOU RSS response',
      );
    });
  });

  describe('getRssUrl', () => {
    it('extracts RSS URL with search filters', () => {
      const url = parser.getRssUrl(DOU_HTML_FIXTURE);

      expect(url).toBe(
        'https://jobs.dou.ua/vacancies/feeds/?exp=0-1&remote&category=Front%20End',
      );
    });

    it('rejects external RSS URLs', () => {
      const html = `
        <a class="rss"
           href="https://example.com/feed">
          RSS
        </a>
      `;

      expect(parser.getRssUrl(html)).toBeUndefined();
    });
  });
});
