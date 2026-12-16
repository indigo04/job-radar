import { Injectable, Logger } from '@nestjs/common';
import * as cheerio from 'cheerio';
import { htmlToText } from '../../common/utils/html-to-text.js';
import { DOU_CONFIG } from './dou.config.js';

import {
  douListJobSchema,
  douRssJobSchema,
  type DouListJob,
  type DouRssJob,
} from './dou.schema.js';

/** Parse DOU search results and RSS entries independently before joining them by ID. */
@Injectable()
export class DouParser {
  private readonly logger = new Logger(DouParser.name);

  /**
   * Read a localized heading, distinguishing an explicit zero from an unrecognized
   * count.
   */
  getTotalJobsCount(html: string): number | undefined {
    const $ = cheerio.load(html);

    const heading = $('.b-vacancies-head h1')
      .first()
      .text()
      .normalize('NFKC')
      .replace(/\s+/g, ' ')
      .trim();

    if (!heading) {
      return undefined;
    }

    if (/^немає\s+вакансій(?:\s|$)/iu.test(heading)) {
      return 0;
    }

    const match = heading.match(
      /^(\d+(?:\s\d{3})*)\s+ваканс(?:ія|ії|ій)(?:\s|$)/iu,
    );

    if (!match) {
      return undefined;
    }

    const count = Number(match[1].replace(/\s/g, ''));

    return Number.isSafeInteger(count) ? count : undefined;
  }

  /**
   * Collect valid vacancy cards and reject a missing list or a wholly invalid nonempty
   * list.
   */
  parseList(html: string): DouListJob[] {
    const $ = cheerio.load(html);

    const jobs = new Map<string, DouListJob>();

    const container = $('#vacancyListId');

    if (!container.length) {
      throw new Error('DOU vacancy list container not found');
    }

    const cards = container.find('li.l-vacancy');

    cards.each((_, element) => {
      const card = $(element);

      const href = card.find('a.vt').attr('href');

      if (!href) {
        this.logger.warn('Vacancy URL not found');
        return;
      }

      const vacancy = this.parseVacancyUrl(href);
      if (!vacancy) return;
      const { url, externalId } = vacancy;

      const logoHref = card.find('a.company img').first().attr('src');

      const result = douListJobSchema.safeParse({
        externalId,

        title: this.cleanText(card.find('a.vt').text()),

        company: this.cleanText(card.find('a.company').text()),

        companyLogo: this.normalizeImageUrl(logoHref),

        url,

        location: this.cleanText(card.find('.cities').text()),

        salaryText: this.cleanText(card.find('.salary').text()),

        shortDescription: this.cleanText(card.find('.sh-info').text()),

        dateText: this.cleanText(card.find('.date').text()),

        isHot: card.hasClass('__hot'),
      });

      if (!result.success) {
        this.logger.warn(`Invalid HTML vacancy: ${externalId}`);
        return;
      }

      jobs.set(externalId, result.data);
    });

    if (cards.length > 0 && jobs.size === 0) {
      throw new Error('DOU contains vacancy cards but no valid jobs');
    }

    this.logger.log(`Parsed ${jobs.size} HTML vacancies`);

    return Array.from(jobs.values());
  }

  /**
   * Read full descriptions and optional dates, stripping the application call to
   * action.
   */
  parseRss(xml: string): DouRssJob[] {
    const $ = cheerio.load(xml, {
      xmlMode: true,
    });

    if (!$('rss > channel').length) {
      throw new Error('Invalid DOU RSS response');
    }

    const jobs = new Map<string, DouRssJob>();

    const items = $('channel > item');

    items.each((_, element) => {
      const item = $(element);

      const href = item.find('link').text();

      const vacancy = this.parseVacancyUrl(href);
      if (!vacancy) return;
      const { url, externalId } = vacancy;

      const description = htmlToText(item.find('description').text(), [
        'a[href*="#reply-btn-id"]',
      ]);

      const publishedAt = this.normalizeDate(item.find('pubDate').text());

      const result = douRssJobSchema.safeParse({
        externalId,
        url,
        description,
        publishedAt,
      });

      if (!result.success) {
        this.logger.warn(`Invalid RSS vacancy: ${externalId}`);
        return;
      }

      jobs.set(externalId, result.data);
    });

    if (items.length > 0 && jobs.size === 0) {
      throw new Error('DOU RSS contains items but no valid jobs');
    }

    this.logger.log(`Parsed ${jobs.size} RSS vacancies`);

    return Array.from(jobs.values());
  }

  /** Resolve only a same-origin link to the expected DOU vacancy feed. */
  getRssUrl(html: string): string | undefined {
    const $ = cheerio.load(html);

    const href = $('a.rss[href]').first().attr('href');

    if (!href) return undefined;

    try {
      const url = new URL(href, DOU_CONFIG.baseUrl);

      if (
        url.origin !== DOU_CONFIG.baseUrl ||
        url.pathname !== '/vacancies/feeds/'
      ) {
        return undefined;
      }

      return url.href;
    } catch {
      return undefined;
    }
  }

  /** Validate the origin and capture the ID while canonicalizing the vacancy link. */
  private parseVacancyUrl(
    href: string,
  ): { url: string; externalId: string } | undefined {
    if (!href.trim()) return undefined;

    try {
      const url = new URL(href, DOU_CONFIG.baseUrl);

      if (url.origin !== DOU_CONFIG.baseUrl) {
        return undefined;
      }

      const match = /^\/companies\/[^/]+\/vacancies\/(\d+)\/?$/.exec(
        url.pathname,
      );
      if (!match) {
        return undefined;
      }

      url.search = '';
      url.hash = '';

      if (!url.pathname.endsWith('/')) {
        url.pathname += '/';
      }

      return { url: url.href, externalId: match[1] };
    } catch {
      return undefined;
    }
  }

  /** Resolve relative image paths and retain only valid HTTPS URLs. */
  private normalizeImageUrl(href?: string): string | undefined {
    if (!href) return undefined;

    try {
      const url = new URL(href, DOU_CONFIG.baseUrl);

      return url.protocol === 'https:' ? url.href : undefined;
    } catch {
      return undefined;
    }
  }

  /** Convert a parseable publication date to UTC or omit it. */
  private normalizeDate(value: string): string | undefined {
    if (!value.trim()) return undefined;

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
      return undefined;
    }

    return date.toISOString();
  }

  /** Collapse whitespace and represent an empty field as missing. */
  private cleanText(value: string): string | undefined {
    return value.replace(/\s+/g, ' ').trim() || undefined;
  }
}
