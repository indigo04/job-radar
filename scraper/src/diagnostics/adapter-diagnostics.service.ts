import { Logger } from '@nestjs/common';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

import type { JobSourceAdapter } from '../common/interfaces/job-source-adapter.interface.js';
import type { NormalizedJob } from '../common/schemas/normalized-job.schema.js';

/** Raw record and zero-based index retained for diagnosing a normalization error. */
interface NormalizationFailure<TRawJob> {
  index: number;
  error: string;
  rawJob: TRawJob;
}

/**
 * Capture raw provider responses and summarize normalized fields in a timestamped
 * directory.
 */
export class AdapterDiagnosticsService {
  private readonly logger = new Logger(AdapterDiagnosticsService.name);

  private readonly outputDirectory: string;

  constructor() {
    const runId = new Date().toISOString().replace(/[:.]/g, '-');

    this.outputDirectory = resolve(process.cwd(), 'diagnostics', runId);
  }

  /**
   * Save raw records, normalized jobs, failures and summary before surfacing
   * normalization errors.
   */
  async run<TRawJob>(adapter: JobSourceAdapter<TRawJob>): Promise<void> {
    const source = adapter.source.toLowerCase();

    const startedAt = new Date();

    this.logger.log(`Starting diagnostics for ${adapter.source}`);

    await mkdir(this.outputDirectory, {
      recursive: true,
    });

    const rawJobs = await adapter.fetchJobs();

    await this.saveJson(`${source}-raw.json`, rawJobs);

    const normalizedJobs: NormalizedJob[] = [];

    const failures: NormalizationFailure<TRawJob>[] = [];

    for (const [index, rawJob] of rawJobs.entries()) {
      try {
        const normalizedJob = adapter.normalizeJob(rawJob);

        normalizedJobs.push(normalizedJob);
      } catch (error) {
        failures.push({
          index,
          error: error instanceof Error ? error.message : String(error),
          rawJob,
        });
      }
    }

    const finishedAt = new Date();

    const summary = {
      source: adapter.source,

      startedAt: startedAt.toISOString(),
      finishedAt: finishedAt.toISOString(),

      durationMs: finishedAt.getTime() - startedAt.getTime(),

      counts: {
        raw: rawJobs.length,
        normalized: normalizedJobs.length,
        failed: failures.length,

        duplicateExternalIds:
          normalizedJobs.length -
          new Set(normalizedJobs.map((job) => job.externalId)).size,
      },

      distribution: {
        category: this.countBy(normalizedJobs, (job) => job.category),

        seniority: this.countBy(normalizedJobs, (job) => job.seniority),

        workFormat: this.countBy(normalizedJobs, (job) => job.workFormat),

        employmentType: this.countBy(
          normalizedJobs,
          (job) => job.employmentType,
        ),

        englishLevel: this.countBy(normalizedJobs, (job) => job.englishLevel),

        currency: this.countBy(normalizedJobs, (job) => job.currency),
      },

      fieldCoverage: {
        experienceYears: this.getCoverage(
          normalizedJobs,
          (job) => job.experienceYears !== undefined,
        ),

        salary: this.getCoverage(
          normalizedJobs,
          (job) => job.salaryMin !== undefined || job.salaryMax !== undefined,
        ),

        publishedAt: this.getCoverage(
          normalizedJobs,
          (job) => job.publishedAt !== undefined,
        ),

        skills: this.getCoverage(
          normalizedJobs,
          (job) => job.skills.length > 0,
        ),

        companyLogo: this.getCoverage(normalizedJobs, (job) =>
          Boolean(job.companyLogo),
        ),

        location: this.getCoverage(normalizedJobs, (job) =>
          Boolean(job.location),
        ),
      },

      topSkills: this.getTopSkills(normalizedJobs),
    };

    await this.saveJson(`${source}-normalized.json`, normalizedJobs);

    await this.saveJson(`${source}-failures.json`, failures);

    await this.saveJson(`${source}-summary.json`, summary);

    console.table(
      normalizedJobs.map((job) => ({
        id: job.externalId,
        title: job.title,
        category: job.category,
        seniority: job.seniority,
        experience: job.experienceYears ?? '-',
        english: job.englishLevel,
        employment: job.employmentType,
        format: job.workFormat,
        salaryMin: job.salaryMin ?? '-',
        salaryMax: job.salaryMax ?? '-',
        currency: job.currency ?? '-',
        skills: job.skills.length,
      })),
    );

    console.dir(summary, {
      depth: null,
      colors: true,
    });

    this.logger.log(
      `${adapter.source}: raw=${rawJobs.length}, ` +
        `normalized=${normalizedJobs.length}, ` +
        `failed=${failures.length}`,
    );

    this.logger.log(`Diagnostics saved to ${this.outputDirectory}`);

    if (failures.length > 0) {
      throw new Error(
        `${adapter.source}: ${failures.length} normalization failures`,
      );
    }
  }

  /** Count normalized jobs by field value, including a bucket for missing data. */
  private countBy(
    jobs: NormalizedJob[],
    selector: (job: NormalizedJob) => string | undefined,
  ): Record<string, number> {
    const result: Record<string, number> = {};

    for (const job of jobs) {
      const key = selector(job) ?? 'MISSING';

      result[key] = (result[key] ?? 0) + 1;
    }

    return result;
  }

  /** Compute field presence as a percentage or null for an empty sample. */
  private getCoverage(
    jobs: NormalizedJob[],
    predicate: (job: NormalizedJob) => boolean,
  ) {
    const present = jobs.filter(predicate).length;

    return {
      present,
      missing: jobs.length - present,

      percentage:
        jobs.length === 0
          ? null
          : Number(((present / jobs.length) * 100).toFixed(2)),
    };
  }

  /**
   * Rank at most 30 technologies by the number of distinct job records mentioning each
   * one.
   */
  private getTopSkills(jobs: NormalizedJob[]): Array<{
    skill: string;
    count: number;
  }> {
    const counts = new Map<string, number>();

    for (const job of jobs) {
      for (const skill of new Set(job.skills)) {
        counts.set(skill, (counts.get(skill) ?? 0) + 1);
      }
    }

    return [...counts.entries()]
      .map(([skill, count]) => ({
        skill,
        count,
      }))
      .sort((a, b) => b.count - a.count || a.skill.localeCompare(b.skill))
      .slice(0, 30);
  }

  /** Write an indented UTF-8 report under the current diagnostic run directory. */
  private async saveJson(filename: string, data: unknown): Promise<void> {
    const filepath = resolve(this.outputDirectory, filename);

    await writeFile(filepath, JSON.stringify(data, null, 2), 'utf-8');

    this.logger.log(`Saved ${filename}`);
  }
}
