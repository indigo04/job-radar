import { Inject, Injectable } from '@nestjs/common';
import { isAxiosError } from 'axios';
import { JobSource } from '../../common/enums/job.enums.js';
import type { JobSourceAdapter } from '../../common/interfaces/job-source-adapter.interface.js';
import { delay } from '../../common/utils/delay.js';
import { HttpService } from '../../http/http.service.js';
import { developerListing } from '../developer-listing.js';
import { ListingNormalizer, type TextListing } from '../listing.normalizer.js';
import {
  type CareerCard,
  careerDetail,
  careerJobs,
  findCards,
  findDetail,
} from './boards.parser.js';

/** Bound direct public HTML reads and keep the scraper key out of provider requests. */
@Injectable()
abstract class PublicBoard implements JobSourceAdapter<
  TextListing | { failedPage: string }
> {
  abstract readonly source: JobSource;
  abstract fetchJobs(): Promise<(TextListing | { failedPage: string })[]>;
  constructor(
    @Inject(HttpService) private readonly http: Pick<HttpService, 'get'>,
    @Inject(ListingNormalizer)
    private readonly normalizer: Pick<ListingNormalizer, 'normalizeListing'>,
  ) {}
  protected async read(url: string) {
    await delay(2000);
    return this.http.get<string>(url, {
      maxContentLength: 5 * 1024 * 1024,
      maxRedirects: 0,
    });
  }
  /** Use the shared skill and experience extractors for both boards. */
  normalizeJob(job: TextListing | { failedPage: string }) {
    if ('failedPage' in job)
      throw Error('Unavailable public page: ' + job.failedPage);
    return this.normalizer.normalizeListing(this.source, job);
  }
}

/** Prefer embedded postings and resolve each remaining developer ID at most once. */
@Injectable()
export class Web3CareerAdapter extends PublicBoard {
  readonly source = JobSource.WEB3_CAREER;
  async fetchJobs(recentExternalIds: readonly string[] = []) {
    const unique = new Map<string, CareerCard | TextListing>();
    const failed: { failedPage: string }[] = [];
    const categories = ['solidity', 'front-end', 'full-stack', 'dev+remote'];
    for (const category of categories) {
      try {
        const jobs = careerJobs(
          await this.read('https://web3.career/' + category + '-jobs'),
        );
        for (const job of jobs) {
          if ('description' in job || !unique.has(job.externalId))
            unique.set(job.externalId, job);
        }
      } catch (error) {
        // Keep the original transport failure if there are no usable results.
        if (failed.length === categories.length - 1) throw error;
        failed.push({ failedPage: category });
      }
    }
    const fresh = new Set(recentExternalIds);
    const listings: TextListing[] = [];
    for (const card of unique.values()) {
      try {
        if (!('description' in card) && fresh.has(card.externalId)) continue;
        const job =
          'description' in card
            ? card
            : careerDetail(card, await this.read(card.url));
        if (developerListing(job)) listings.push(job);
      } catch (error) {
        const status = isAxiosError(error) ? error.response?.status : undefined;
        if (status === 404 || status === 410) continue;
        failed.push({ failedPage: 'job ' + card.externalId });
        // Stop requesting details if the board denies access or throttles the client.
        if (status === 403 || status === 429) break;
      }
    }
    return [...listings, ...failed];
  }
}

/** Only open developer listings from the first public engineering page. */
@Injectable()
export class FindWeb3Adapter extends PublicBoard {
  readonly source = JobSource.FIND_WEB3;
  async fetchJobs() {
    const cards = findCards(
      await this.read('https://findweb3.com/jobs/engineering'),
    );
    const jobs: TextListing[] = [];
    for (const card of cards) {
      const job = findDetail(card, await this.read(card.url));
      if (developerListing(job)) jobs.push(job);
    }
    return jobs;
  }
}
