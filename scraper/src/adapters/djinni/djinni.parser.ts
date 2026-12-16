import { Injectable, Logger } from '@nestjs/common';
import * as cheerio from 'cheerio';

import { djinniJobPostingSchema, type DjinniRawJob } from './djinni.schema.js';

/** Read structured postings and verify pagination against the active search. */
@Injectable()
export class DjinniParser {
  private readonly logger = new Logger(DjinniParser.name);

  /** Collapse whitespace and represent an empty field as missing. */
  private cleanText(value: string): string | undefined {
    return value.replace(/\s+/g, ' ').trim() || undefined;
  }

  /** Reject challenge pages and pages without a recognizable Djinni title. */
  private validatePage($: ReturnType<typeof cheerio.load>): void {
    const title = $('title').text().trim();

    const blockedPagePatterns = [
      /access denied/i,
      /just a moment/i,
      /attention required/i,
      /too many requests/i,
      /verify you are human/i,
      /403 forbidden/i,
    ];

    if (blockedPagePatterns.some((pattern) => pattern.test(title))) {
      throw new Error(`Djinni access blocked: ${title}`);
    }

    if (!/djinni/i.test(title)) {
      throw new Error(`Unexpected Djinni page: ${title || 'Missing title'}`);
    }
  }

  /**
   * Accept only the next consecutive page on the same origin and path with unchanged
   * filters.
   */
  getNextPageUrl(html: string, currentUrl: string): string | undefined {
    const $ = cheerio.load(html);

    const current = new URL(currentUrl);

    const currentPage = Number(current.searchParams.get('page') ?? 1);

    const links = $('.pagination a.page-link[href]');

    for (const link of links.toArray()) {
      const href = $(link).attr('href');

      if (!href) continue;

      const next = new URL(href, current);

      if (
        next.origin !== current.origin ||
        next.pathname !== current.pathname
      ) {
        continue;
      }

      const nextPage = Number(next.searchParams.get('page'));

      if (nextPage !== currentPage + 1) {
        continue;
      }

      const currentFilters = new URLSearchParams(current.searchParams);

      const nextFilters = new URLSearchParams(next.searchParams);

      currentFilters.delete('page');
      nextFilters.delete('page');

      currentFilters.sort();
      nextFilters.sort();

      if (currentFilters.toString() !== nextFilters.toString()) {
        continue;
      }

      return next.href;
    }

    return undefined;
  }

  /**
   * Decode JSON-LD blocks and enrich unique postings with card text. Reject a
   * populated page with no valid postings.
   */
  parse(html: string): DjinniRawJob[] {
    const $ = cheerio.load(html);

    this.validatePage($);

    const jobs = new Map<number, DjinniRawJob>();

    $('script[type="application/ld+json"]').each((_, element) => {
      const content = $(element).text().trim();

      if (!content) return;

      let parsed: unknown;

      try {
        parsed = JSON.parse(content);
      } catch {
        this.logger.warn('Invalid JSON-LD content');
        return;
      }

      const items: unknown[] = Array.isArray(parsed) ? parsed : [parsed];

      for (const item of items) {
        const result = djinniJobPostingSchema.safeParse(item);

        if (!result.success) {
          this.logger.warn(`Invalid JobPosting: ${result.error.message}`);

          continue;
        }

        const job = result.data;

        const card = $(`#job-item-${job.identifier}`);

        const location = this.cleanText(card.find('.location-text').text());

        const englishText = this.cleanText(
          card.find('use[href$="#translate"]').first().parent().parent().text(),
        );

        const workFormatText = this.cleanText(
          card.find('use[href$="#laptop"]').first().parent().parent().text(),
        );

        jobs.set(job.identifier, {
          ...job,
          location,
          englishText,
          workFormatText,
        });
      }
    });

    if (jobs.size === 0 && $('.job-item').length > 0) {
      throw new Error('Djinni contains job cards but no valid JobPosting data');
    }

    this.logger.log(`Parsed ${jobs.size} unique jobs`);

    return [...jobs.values()];
  }
}
