import { Inject, Injectable } from '@nestjs/common';
import { JobCategory, JobSource } from '../../common/enums/job.enums.js';
import type { JobSourceAdapter } from '../../common/interfaces/job-source-adapter.interface.js';
import { delay } from '../../common/utils/delay.js';
import { HttpService } from '../../http/http.service.js';
import { ListingNormalizer, type TextListing } from '../listing.normalizer.js';
import { parseAshby, parseLever } from './web3.parser.js';

/** Fixed employer slugs keep the request origin independent of provider data. */
export const boards = {
  [JobSource.ASHBY_WEB3]: {
    employers: {
      '0x': '0x',
      alchemy: 'Alchemy',
      helius: 'Helius',
      'kraken.com': 'Kraken',
      morpho: 'Morpho',
      phantom: 'Phantom',
      uniswap: 'Uniswap Labs',
    },
    url: (slug: string) =>
      'https://api.ashbyhq.com/posting-api/job-board/' + slug,
    parse: parseAshby,
  },
  [JobSource.LEVER_WEB3]: {
    employers: {
      coingecko: 'CoinGecko',
      crypto: 'Crypto.com',
      offchainlabs: 'Offchain Labs',
      animocabrands: 'Animoca Brands',
    },
    url: (slug: string) =>
      'https://api.lever.co/v0/postings/' + slug + '?mode=json',
    parse: parseLever,
  },
};

/** A platform has one lease. Never advance freshness after a truncated board sweep. */
@Injectable()
abstract class Web3Board implements JobSourceAdapter<TextListing> {
  abstract readonly source: keyof typeof boards;
  constructor(
    @Inject(HttpService) private readonly http: Pick<HttpService, 'get'>,
    @Inject(ListingNormalizer)
    private readonly normalizer: Pick<ListingNormalizer, 'normalizeListing'>,
  ) {}

  /** Read each public employer feed once in sequence, with bounded response sizes. */
  async fetchJobs() {
    const config = boards[this.source];
    const jobs: TextListing[] = [];
    for (const [slug, name] of Object.entries(config.employers)) {
      await delay(2000);
      const raw = await this.http.get<unknown>(config.url(slug), {
        headers: { Accept: 'application/json' },
        maxContentLength: 5 * 1024 * 1024,
      });
      jobs.push(...config.parse(raw, slug, name));
    }
    return jobs;
  }

  /** Use shared evidence extraction and the normal ingestion contract. */
  normalizeJob(job: TextListing) {
    const result = this.normalizer.normalizeListing(this.source, job);
    // A protocol title alone could also describe networking software.
    if (
      result.category === JobCategory.OTHER &&
      /\b(?:protocol|evm|indexer)\b/iu.test(job.title) &&
      /\b(?:solidity|blockchain|ethereum|smart contracts?|web3|evm|solana)\b/iu.test(
        job.description,
      )
    )
      return { ...result, category: JobCategory.BLOCKCHAIN };
    return result;
  }
}

/** Collect public Ashby boards from selected Web3 employers. */
@Injectable()
export class AshbyWeb3Adapter extends Web3Board {
  readonly source = JobSource.ASHBY_WEB3;
}

/** Collect public Lever boards from selected Web3 employers. */
@Injectable()
export class LeverWeb3Adapter extends Web3Board {
  readonly source = JobSource.LEVER_WEB3;
}
