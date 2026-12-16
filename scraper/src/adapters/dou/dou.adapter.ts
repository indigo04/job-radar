import { Injectable, Logger } from '@nestjs/common';

import { HttpService } from '../../http/http.service.js';

import { JobSource } from '../../common/enums/job.enums.js';

import type { JobSourceAdapter } from '../../common/interfaces/job-source-adapter.interface.js';

import type { NormalizedJob } from '../../common/schemas/normalized-job.schema.js';

import { delay } from '../../common/utils/delay.js';
import { DOU_CONFIG } from './dou.config.js';
import { DouParser } from './dou.parser.js';
import { DouMerger } from './dou.merger.js';
import { DouNormalizer } from './dou.normalizer.js';

import { buildDouSearchUrl } from './dou-url.builder.js';

import type { DouRawJob, DouListJob, DouRssJob } from './dou.schema.js';

/** Collect both search cards and RSS descriptions for each configured DOU query. */
@Injectable()
export class DouAdapter implements JobSourceAdapter<DouRawJob> {
  readonly source = JobSource.DOU;

  private readonly logger = new Logger(DouAdapter.name);

  constructor(
    private readonly httpService: HttpService,
    private readonly parser: DouParser,
    private readonly merger: DouMerger,
    private readonly normalizer: DouNormalizer,
  ) {}

  /**
   * Report unmatched IDs and the share of distinct vacancies represented in both
   * feeds.
   */
  private inspectCoverage(listJobs: DouListJob[], rssJobs: DouRssJob[]): void {
    const htmlIds = new Set(listJobs.map((job) => job.externalId));

    const rssIds = new Set(rssJobs.map((job) => job.externalId));

    const htmlOnly = listJobs.filter((job) => !rssIds.has(job.externalId));

    const rssOnly = rssJobs.filter((job) => !htmlIds.has(job.externalId));

    const matched = listJobs.filter((job) => rssIds.has(job.externalId));

    const totalUnique = new Set([...htmlIds, ...rssIds]).size;

    const coverage =
      totalUnique > 0 ? (matched.length / totalUnique) * 100 : undefined;

    console.table({
      html: listJobs.length,
      rss: rssJobs.length,
      matched: matched.length,
      htmlOnly: htmlOnly.length,
      rssOnly: rssOnly.length,
      totalUnique,
      coverage: coverage === undefined ? 'N/A' : `${coverage.toFixed(2)}%`,
    });

    if (htmlOnly.length > 0) {
      this.logger.warn(`${htmlOnly.length} vacancies exist only in HTML`);

      console.table(
        htmlOnly.map((job) => ({
          id: job.externalId,
          title: job.title,
          company: job.company,
          isHot: job.isHot,
          url: job.url,
        })),
      );
    }

    if (rssOnly.length > 0) {
      this.logger.warn(`${rssOnly.length} vacancies exist only in RSS`);

      console.table(
        rssOnly.map((job) => ({
          id: job.externalId,
          publishedAt: job.publishedAt,
          descriptionLength: job.description.length,
          url: job.url,
        })),
      );
    }
  }

  /**
   * Join each search with its RSS feed and consolidate repeated vacancies across
   * queries.
   */
  async fetchJobs(): Promise<DouRawJob[]> {
    const allJobs: DouRawJob[] = [];

    const queries = DOU_CONFIG.queries.flatMap((query) =>
      DOU_CONFIG.experienceLevels.map((experienceRange) => ({
        query,
        experienceRange,
      })),
    );

    for (const [index, config] of queries.entries()) {
      const { query, experienceRange } = config;

      const searchUrl = buildDouSearchUrl(query, experienceRange);

      this.logger.log(`Fetching query ${index + 1}/${queries.length}`);

      const html = await this.httpService.getHtml(searchUrl);

      const listJobs = this.parser.parseList(html);

      const rssUrl = this.parser.getRssUrl(html);

      if (!rssUrl) {
        throw new Error(`DOU RSS URL not found: ${searchUrl}`);
      }

      await delay(DOU_CONFIG.requestDelayMs);

      const xml = await this.httpService.getHtml(rssUrl);

      const rssJobs = this.parser.parseRss(xml);

      this.inspectCoverage(listJobs, rssJobs);

      const expectedTotal = this.parser.getTotalJobsCount(html);

      const htmlIds = new Set(listJobs.map((job) => job.externalId));

      const rssIds = new Set(rssJobs.map((job) => job.externalId));

      const matchedCount = [...htmlIds].filter((id) => rssIds.has(id)).length;

      const isComplete =
        expectedTotal !== undefined &&
        expectedTotal === htmlIds.size &&
        expectedTotal === rssIds.size &&
        expectedTotal === matchedCount;

      this.logger.log(
        `Coverage: ` +
          `Expected=${expectedTotal ?? 'UNKNOWN'}, ` +
          `HTML=${htmlIds.size}, ` +
          `RSS=${rssIds.size}, ` +
          `Matched=${matchedCount}, ` +
          `Complete=${isComplete}`,
      );

      if (!isComplete) {
        this.logger.warn(`Potentially incomplete DOU search: ${searchUrl}`);
      }

      const jobs = this.merger.merge(listJobs, rssJobs, query, experienceRange);

      allJobs.push(...jobs);

      this.logger.log(
        `Query ${index + 1}: ` +
          `HTML=${listJobs.length}, ` +
          `RSS=${rssJobs.length}, ` +
          `Merged=${jobs.length}`,
      );

      if (index < queries.length - 1) {
        await delay(DOU_CONFIG.requestDelayMs);
      }
    }

    const uniqueJobs = this.merger.deduplicate(allJobs);

    this.logger.log(`Total collected jobs: ${allJobs.length}`);

    this.logger.log(`Total unique jobs: ${uniqueJobs.length}`);

    this.logger.log(
      `Duplicates removed: ${allJobs.length - uniqueJobs.length}`,
    );

    return uniqueJobs;
  }

  /**
   * Convert one provider record into the shared vacancy format or throw on invalid
   * input.
   */
  normalizeJob(job: DouRawJob): NormalizedJob {
    return this.normalizer.normalize(job);
  }
}
