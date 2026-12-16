import { Injectable, Logger } from '@nestjs/common';

import {
  douRawJobSchema,
  type DouListJob,
  type DouRssJob,
  type DouRawJob,
} from './dou.schema.js';

import type { DouSearchQuery } from './dou.config.js';

/** Join DOU cards with their descriptions and preserve all discovery filters. */
@Injectable()
export class DouMerger {
  private readonly logger = new Logger(DouMerger.name);

  /** Emit only IDs present in both inputs and record the originating search. */
  merge(
    listJobs: DouListJob[],
    rssJobs: DouRssJob[],
    query: DouSearchQuery,
    experienceRange: string,
  ): DouRawJob[] {
    const rssMap = new Map(rssJobs.map((job) => [job.externalId, job]));

    const jobs: DouRawJob[] = [];

    for (const listJob of listJobs) {
      const rssJob = rssMap.get(listJob.externalId);

      if (!rssJob) {
        this.logger.warn(
          `RSS data not found for vacancy ${listJob.externalId}`,
        );

        continue;
      }

      const job = douRawJobSchema.parse({
        ...listJob,

        description: rssJob.description,
        publishedAt: rssJob.publishedAt,

        searchCategories: query.category ? [query.category] : [],

        searchKeywords: query.search ? [query.search] : [],

        experienceRanges: [experienceRange],
      });

      jobs.push(job);
    }

    const listIds = new Set(listJobs.map((job) => job.externalId));

    const unmatchedRssJobs = rssJobs.filter(
      (job) => !listIds.has(job.externalId),
    );

    if (unmatchedRssJobs.length > 0) {
      this.logger.warn(
        `${unmatchedRssJobs.length} RSS vacancies missing from HTML`,
      );
    }

    this.logger.log(`Merged ${jobs.length} vacancies`);

    return jobs;
  }

  /** Prefer the most recent publication and union query metadata across duplicate IDs. */
  deduplicate(jobs: DouRawJob[]): DouRawJob[] {
    const uniqueJobs = new Map<string, DouRawJob>();

    for (const job of jobs) {
      const existing = uniqueJobs.get(job.externalId);

      if (!existing) {
        uniqueJobs.set(job.externalId, job);
        continue;
      }

      const latest =
        (job.publishedAt ?? '') > (existing.publishedAt ?? '') ? job : existing;

      uniqueJobs.set(job.externalId, {
        ...latest,

        companyLogo:
          latest.companyLogo ?? existing.companyLogo ?? job.companyLogo,

        searchCategories: this.unique([
          ...existing.searchCategories,
          ...job.searchCategories,
        ]),

        searchKeywords: this.unique([
          ...existing.searchKeywords,
          ...job.searchKeywords,
        ]),

        experienceRanges: this.unique([
          ...existing.experienceRanges,
          ...job.experienceRanges,
        ]),
      });
    }

    return Array.from(uniqueJobs.values());
  }

  /** Remove duplicate labels without changing their first-seen order. */
  private unique(values: string[]): string[] {
    return Array.from(new Set(values));
  }
}
