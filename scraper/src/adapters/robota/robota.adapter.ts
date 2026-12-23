import { Inject, Injectable } from '@nestjs/common';
import { isAxiosError } from 'axios';
import { JobSource } from '../../common/enums/job.enums.js';
import type { JobSourceAdapter } from '../../common/interfaces/job-source-adapter.interface.js';
import { delay } from '../../common/utils/delay.js';
import { HttpService } from '../../http/http.service.js';
import { ListingNormalizer, type TextListing } from '../listing.normalizer.js';
import { parseRobotaJob, searchPage } from './robota.parser.js';

const endpoint = 'https://api.rabota.ua/vacancy/';
export const robotaKeywords = [
  'frontend',
  'fullstack',
  'react',
  'node.js',
  'typescript',
  'javascript',
  'web3',
  'solidity',
  'blockchain',
] as const;
const pageSize = 50;

/** Search the public vacancy API and retrieve each matching posting once per run. */
@Injectable()
export class RobotaAdapter implements JobSourceAdapter<TextListing> {
  readonly source = JobSource.ROBOTA_UA;
  constructor(
    @Inject(HttpService) private readonly http: Pick<HttpService, 'get'>,
    @Inject(ListingNormalizer)
    private readonly normalizer: Pick<ListingNormalizer, 'normalizeListing'>,
  ) {}

  /** Respect the shared provider delay and never follow an application or tracking URL. */
  private async read(path: string) {
    await delay(2000);
    return this.http.get<unknown>(endpoint + path, {
      headers: { Accept: 'application/json' },
      maxContentLength: 2 * 1024 * 1024,
    });
  }

  /** Abort an incomplete search instead of recording a successful truncated snapshot. */
  async fetchJobs(
    recentExternalIds: readonly string[] = [],
  ): Promise<TextListing[]> {
    const fresh = new Set(recentExternalIds);
    const ids = new Set<number>();
    for (const term of robotaKeywords) {
      for (let page = 0; ; page++) {
        const query = new URLSearchParams({
          keyWords: term,
          count: String(pageSize),
          page: String(page),
        });
        const result = searchPage(
          await this.read('search?' + query),
          page * pageSize,
        );
        for (const id of result.ids) ids.add(id);
        if (!result.more) break;
        if (page >= 9) throw new Error('Robota.ua search exceeded ten pages');
      }
    }
    const jobs: TextListing[] = [];
    for (const id of ids) {
      if (fresh.has(String(id))) continue;
      try {
        const job = parseRobotaJob(await this.read('?id=' + id), id);
        if (job) jobs.push(job);
      } catch (error) {
        // A listing can close between discovery and the detail request.
        if (!isAxiosError(error) || error.response?.status !== 404) throw error;
      }
    }
    return jobs;
  }

  /** Derive the same skills, role and work constraints as the XML importer. */
  normalizeJob(job: TextListing) {
    return this.normalizer.normalizeListing(this.source, job);
  }
}
