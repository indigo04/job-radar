import { Inject, Injectable } from '@nestjs/common';
import { JobCategory, JobSource } from '../../common/enums/job.enums.js';
import type { JobSourceAdapter } from '../../common/interfaces/job-source-adapter.interface.js';
import { delay } from '../../common/utils/delay.js';
import { HttpService } from '../../http/http.service.js';
import { ListingNormalizer, type TextListing } from '../listing.normalizer.js';
import { developerListing, developerTitle } from '../developer-listing.js';
import { careerBoards } from './career-boards.js';
import { breezyCards, breezyDetail, breezyEmployers } from './breezy.js';
import { openings, pages, readPosting } from './careers.parser.js';

type Entry = TextListing | { failedEmployer: string };

/** Keep employer-advertised relocation and remote options, including regional restrictions. */
function accessible(job: TextListing) {
  return (
    job.locationTypeText === 'remote' ||
    /\b(?:relocation (?:support|package|assistance|offered|available)|open to relocation|willing to relocate)\b|релокаці[яюї]/iu.test(
      job.description,
    )
  );
}

/** Collect public company pages without a browser, login or access to backend credentials. */
@Injectable()
export class CareersAdapter implements JobSourceAdapter<Entry> {
  readonly source = JobSource.CAREERS;
  constructor(
    @Inject(HttpService) private readonly http: Pick<HttpService, 'get'>,
    @Inject(ListingNormalizer)
    private readonly normalizer: Pick<ListingNormalizer, 'normalizeListing'>,
  ) {}

  /** Never follow a redirect away from an allowlisted employer or document path. */
  private async request<T>(url: string) {
    await delay(2000);
    return this.http.get<T>(url, {
      maxContentLength: 5 * 1024 * 1024,
      maxRedirects: 0,
    });
  }

  /** Preserve other employers on failure. Rejected records prevent a false success timestamp. */
  async fetchJobs() {
    const result: Entry[] = [];
    for (const page of pages) {
      try {
        const cards = openings(page, await this.request<string>(page.index));
        for (const card of cards) {
          const listing = readPosting(
            page,
            card,
            await this.request<string>(card.url),
          );
          if (developerListing(listing)) result.push(listing);
        }
      } catch {
        result.push({ failedEmployer: page.company });
      }
    }
    for (const board of careerBoards) {
      for (const [slug, company] of Object.entries(board.employers)) {
        try {
          const response = await this.request<unknown>(board.url(slug));
          const listings = board.parse(response, slug, company, developerTitle);
          result.push(...listings.filter(accessible).filter(developerListing));
        } catch {
          result.push({ failedEmployer: company });
        }
      }
    }
    for (const [slug, company] of Object.entries(breezyEmployers)) {
      try {
        const raw = await this.request<unknown>(
          'https://' + slug + '.breezy.hr/json',
        );
        for (const card of breezyCards(raw, slug, company)) {
          const listing = breezyDetail(
            card,
            await this.request<string>(card.url),
          );
          if (developerListing(listing)) result.push(listing);
        }
      } catch {
        result.push({ failedEmployer: company });
      }
    }
    return result;
  }

  /** Surface failed boards in the standard per-source issue report without leaking response data. */
  normalizeJob(entry: Entry) {
    if ('failedEmployer' in entry)
      throw new Error('Failed careers page for ' + entry.failedEmployer);
    const job = this.normalizer.normalizeListing(this.source, entry);
    // Some employer cards identify a role by framework without a separate discipline.
    if (
      job.category === JobCategory.OTHER &&
      /\breact(?:\.?js)? (?:developer|engineer)\b/iu.test(job.title)
    )
      return { ...job, category: JobCategory.FRONTEND };
    return job;
  }
}
