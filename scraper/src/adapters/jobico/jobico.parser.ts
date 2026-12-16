import { Injectable, Logger } from '@nestjs/common';
import * as cheerio from 'cheerio';
import { z } from 'zod';

import { htmlToText } from '../../common/utils/html-to-text.js';

import { JOBICO_CONFIG } from './jobico.config.js';

import { jobicoRawJobSchema, type JobicoRawJob } from './jobico.schema.js';

const feedDateSchema = z.iso.datetime({
  offset: true,
});

/** Validate the XML envelope and extract individual provider records. */
@Injectable()
export class JobicoParser {
  private readonly logger = new Logger(JobicoParser.name);

  /**
   * Reject invalid or oversized feeds, malformed jobs and duplicate fields or IDs
   * before returning any records.
   */
  parseFeed(xml: string): JobicoRawJob[] {
    if (!xml.trim()) {
      throw new Error('Jobico feed is empty');
    }

    if (Buffer.byteLength(xml, 'utf8') > JOBICO_CONFIG.maxFeedBytes) {
      throw new Error('Jobico feed exceeds size limit');
    }

    const content = xml.trim();

    if (/<!\s*(?:DOCTYPE|ENTITY)\b/iu.test(content)) {
      throw new Error('Jobico feed contains unsupported XML declarations');
    }

    if (
      !/^(?:<\?xml\b[^?]*\?>\s*)?<source(?:\s[^>]*)?>/u.test(content) ||
      !content.endsWith('</source>')
    ) {
      throw new Error('Invalid Jobico XML response');
    }

    const $ = cheerio.load(content, {
      xmlMode: true,
    });

    const roots = $.root().children();

    if (roots.length !== 1 || !roots.first().is('source')) {
      throw new Error('Invalid Jobico feed root');
    }

    const source = roots.first();

    const publisher = source.children('publisher');

    if (publisher.length !== 1 || publisher.text().trim() !== 'Jobico') {
      throw new Error('Invalid Jobico feed publisher');
    }

    const buildDate = source.children('lastBuildDate');

    if (
      buildDate.length !== 1 ||
      !feedDateSchema.safeParse(buildDate.text().trim()).success
    ) {
      throw new Error('Invalid Jobico feed build date');
    }

    const elements = source.children('job');

    if (elements.length === 0) {
      throw new Error('Jobico feed contains no jobs');
    }

    const jobs = new Map<string, JobicoRawJob>();

    elements.each((index, element) => {
      const job = $(element);

      const get = (field: string): string | undefined => {
        const fields = job.children(field);

        if (fields.length > 1) {
          throw new Error(
            `Duplicate XML field "${field}" in Jobico job #${index + 1}`,
          );
        }

        return fields.text().trim() || undefined;
      };

      const externalId = get('id');

      const descriptionHtml = get('description');

      const result = jobicoRawJobSchema.safeParse({
        externalId,

        title: get('title'),

        company: get('company'),

        url: get('link'),

        description:
          descriptionHtml !== undefined
            ? htmlToText(descriptionHtml)
            : undefined,

        publishedAt: get('date'),

        employmentTypeText: get('employmenttype'),

        locationTypeText: get('locationtype'),

        country: get('country'),

        city: get('city'),

        salaryText: get('salary'),
      });

      if (!result.success) {
        const issues = result.error.issues
          .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
          .join('; ');

        throw new Error(
          `Invalid Jobico job #${index + 1} (${externalId ?? 'missing ID'}): ${issues}`,
        );
      }

      const rawJob = result.data;

      if (jobs.has(rawJob.externalId)) {
        throw new Error(`Duplicate Jobico job ID: ${rawJob.externalId}`);
      }

      jobs.set(rawJob.externalId, rawJob);
    });

    this.logger.log(`Parsed ${jobs.size} Jobico vacancies`);

    return Array.from(jobs.values());
  }
}
