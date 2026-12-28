import { developerListing } from '../developer-listing.js';
import { Injectable, Logger } from '@nestjs/common';

import { HttpService } from '../../http/http.service.js';

import { JobSource } from '../../common/enums/job.enums.js';

import type { JobSourceAdapter } from '../../common/interfaces/job-source-adapter.interface.js';

import type { NormalizedJob } from '../../common/schemas/normalized-job.schema.js';

import { JOBICO_CONFIG } from './jobico.config.js';

import { JobicoParser } from './jobico.parser.js';

import { JobicoNormalizer } from './jobico.normalizer.js';

import type { JobicoRawJob } from './jobico.schema.js';

/** Retrieve the Jobico XML feed through the size-limited HTTP client. */
@Injectable()
export class JobicoAdapter implements JobSourceAdapter<JobicoRawJob> {
  readonly source = JobSource.JOBICO;

  private readonly logger = new Logger(JobicoAdapter.name);

  constructor(
    private readonly httpService: HttpService,
    private readonly parser: JobicoParser,
    private readonly normalizer: JobicoNormalizer,
  ) {}

  /** Download and validate one feed snapshot, returning its raw vacancies. */
  async fetchJobs(): Promise<JobicoRawJob[]> {
    this.logger.log('Fetching Jobico XML feed');

    const xml = await this.httpService.getXml(
      JOBICO_CONFIG.feedUrl,
      JOBICO_CONFIG.maxFeedBytes,
    );

    const jobs = this.parser.parseFeed(xml);

    this.logger.log(`Total Jobico vacancies: ${jobs.length}`);

    // Filtering here keeps the raw parser and offline snapshot replays lossless.
    return jobs.filter(developerListing);
  }

  /**
   * Convert one provider record into the shared vacancy format or throw on invalid
   * input.
   */
  normalizeJob(job: JobicoRawJob): NormalizedJob {
    return this.normalizer.normalize(job);
  }
}
