import { Injectable, Logger } from '@nestjs/common';

import { HttpService } from '../../http/http.service.js';
import { JobSource } from '../../common/enums/job.enums.js';
import { delay } from '../../common/utils/delay.js';

import { DjinniParser } from './djinni.parser.js';
import { DJINNI_CONFIG } from './djinni.config.js';
import { buildDjinniUrl } from './djinni-url.builder.js';
import type { DjinniRawJob } from './djinni.schema.js';
import { DjinniNormalizer } from './djinni.normalizer.js';

import type { JobSourceAdapter } from '../../common/interfaces/job-source-adapter.interface.js';

import type { NormalizedJob } from '../../common/schemas/normalized-job.schema.js';

/** Collect paginated JSON-LD results and keep the first posting for each identifier. */
@Injectable()
export class DjinniAdapter implements JobSourceAdapter<DjinniRawJob> {
  readonly source = JobSource.DJINNI;

  private readonly logger = new Logger(DjinniAdapter.name);

  constructor(
    private readonly httpService: HttpService,
    private readonly parser: DjinniParser,
    private readonly normalizer: DjinniNormalizer,
  ) {}

  /**
   * Convert one provider record into the shared vacancy format or throw on invalid
   * input.
   */
  normalizeJob(job: DjinniRawJob): NormalizedJob {
    return this.normalizer.normalize(job);
  }

  /** Stop on empty or repeated pages, a missing next link or the configured page limit. */
  async fetchJobs(): Promise<DjinniRawJob[]> {
    const uniqueJobs = new Map<number, DjinniRawJob>();

    let url: string | undefined = buildDjinniUrl(1);
    let page = 1;

    while (url && page <= DJINNI_CONFIG.maxPages) {
      this.logger.log(`Fetching page ${page}/${DJINNI_CONFIG.maxPages}`);

      const html = await this.httpService.getHtml(url);

      const jobs = this.parser.parse(html);

      if (!jobs.length) {
        this.logger.warn(`No jobs found on page ${page}`);
        break;
      }

      let newJobsCount = 0;

      for (const job of jobs) {
        if (!uniqueJobs.has(job.identifier)) {
          uniqueJobs.set(job.identifier, job);
          newJobsCount++;
        }
      }

      this.logger.log(
        `Page ${page}: ${jobs.length} parsed, ${newJobsCount} unique`,
      );

      if (newJobsCount === 0) {
        this.logger.warn('No new unique jobs');
        break;
      }

      url = this.parser.getNextPageUrl(html, url);

      if (!url) {
        this.logger.log('Last search page reached');
        break;
      }

      if (page >= DJINNI_CONFIG.maxPages) {
        this.logger.log('Pagination limit reached');
        break;
      }

      await delay(DJINNI_CONFIG.requestDelayMs);

      page++;
    }

    const jobs = Array.from(uniqueJobs.values());

    this.logger.log(`Total unique jobs: ${jobs.length}`);

    return jobs;
  }
}
