import { Logger } from '@nestjs/common';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

import type { JobSourceAdapter } from '../common/interfaces/job-source-adapter.interface.js';
import type { NormalizedJob } from '../common/schemas/normalized-job.schema.js';

/** Previous and current values for one normalized field. */
interface FieldChange {
  field: keyof NormalizedJob;
  before: unknown;
  after: unknown;
}

/** Differences for one vacancy, identified by its provider ID. */
interface JobChange {
  externalId: string;
  title: string;
  company: string;
  changes: FieldChange[];
}

/** Raw record and zero-based index retained for diagnosing a normalization error. */
interface NormalizationFailure {
  index: number;
  error: string;
  rawJob: unknown;
}

/**
 * Replay saved records without networking and compare them to an existing normalized
 * snapshot.
 */
export class OfflineDiagnosticsService {
  private readonly logger = new Logger(OfflineDiagnosticsService.name);

  private readonly outputDirectory: string;

  constructor(private readonly inputDirectory: string) {
    const runId = new Date().toISOString().replace(/[:.]/g, '-');

    this.outputDirectory = resolve(
      process.cwd(),
      'diagnostics',
      `offline-${runId}`,
    );
  }

  /**
   * Save differences and fail on missing, added or rejected records. Field changes
   * remain available for review.
   */
  async run<TRawJob>(adapter: JobSourceAdapter<TRawJob>): Promise<void> {
    const source = adapter.source.toLowerCase();

    const rawJobs = await this.readJson<TRawJob[]>(`${source}-raw.json`);

    const previousJobs = await this.readJson<NormalizedJob[]>(
      `${source}-normalized.json`,
    );

    if (!Array.isArray(rawJobs) || !Array.isArray(previousJobs)) {
      throw new Error(`Invalid diagnostics files for ${source}`);
    }

    await mkdir(this.outputDirectory, {
      recursive: true,
    });

    const normalizedJobs: NormalizedJob[] = [];
    const failures: NormalizationFailure[] = [];

    for (const [index, rawJob] of rawJobs.entries()) {
      try {
        normalizedJobs.push(adapter.normalizeJob(rawJob));
      } catch (error) {
        failures.push({
          index,
          error: error instanceof Error ? error.message : String(error),
          rawJob,
        });
      }
    }

    const previousById = this.indexJobs(previousJobs);
    const currentById = this.indexJobs(normalizedJobs);

    const changes: JobChange[] = [];
    const added: NormalizedJob[] = [];
    const missing: NormalizedJob[] = [];

    for (const job of normalizedJobs) {
      const previous = previousById.get(job.externalId);

      if (!previous) {
        added.push(job);
        continue;
      }

      const fieldChanges = this.compareJobs(previous, job);

      if (fieldChanges.length > 0) {
        changes.push({
          externalId: job.externalId,
          title: job.title,
          company: job.company,
          changes: fieldChanges,
        });
      }
    }

    for (const job of previousJobs) {
      if (!currentById.has(job.externalId)) {
        missing.push(job);
      }
    }

    const fieldChangesCount: Record<string, number> = {};

    for (const job of changes) {
      for (const change of job.changes) {
        fieldChangesCount[change.field] =
          (fieldChangesCount[change.field] ?? 0) + 1;
      }
    }

    const experienceChanges = changes.flatMap((job) =>
      job.changes
        .filter((change) => change.field === 'experienceYears')
        .map((change) => ({
          externalId: job.externalId,
          title: job.title,
          company: job.company,
          before: change.before,
          after: change.after,
        })),
    );

    const summary = {
      source: adapter.source,

      counts: {
        raw: rawJobs.length,
        previous: previousJobs.length,
        normalized: normalizedJobs.length,
        failed: failures.length,
        changed: changes.length,
        unchanged: normalizedJobs.length - changes.length - added.length,
        added: added.length,
        missing: missing.length,
      },

      fieldChanges: fieldChangesCount,

      experience: {
        before: this.getExperienceCoverage(previousJobs),
        after: this.getExperienceCoverage(normalizedJobs),
        changed: experienceChanges.length,
      },
    };

    await this.saveJson(`${source}-normalized.json`, normalizedJobs);

    await this.saveJson(`${source}-changes.json`, changes);

    await this.saveJson(`${source}-experience-changes.json`, experienceChanges);

    await this.saveJson(`${source}-failures.json`, failures);

    await this.saveJson(`${source}-added.json`, added);

    await this.saveJson(`${source}-missing.json`, missing);

    await this.saveJson(`${source}-summary.json`, summary);

    this.logger.log(`Offline diagnostics completed for ${adapter.source}`);

    console.dir(summary, {
      depth: null,
      colors: true,
    });

    if (experienceChanges.length > 0) {
      console.table(experienceChanges);
    }

    this.logger.log(`Results saved to ${this.outputDirectory}`);

    if (failures.length > 0 || added.length > 0 || missing.length > 0) {
      throw new Error(`Unexpected normalization results for ${source}`);
    }
  }

  /** Index a snapshot by external ID and reject duplicate identities. */
  private indexJobs(jobs: NormalizedJob[]): Map<string, NormalizedJob> {
    const result = new Map<string, NormalizedJob>();

    for (const job of jobs) {
      if (result.has(job.externalId)) {
        throw new Error(`Duplicate externalId: ${job.externalId}`);
      }

      result.set(job.externalId, job);
    }

    return result;
  }

  /** Compare the union of fields, representing missing values as null in the report. */
  private compareJobs(
    previous: NormalizedJob,
    current: NormalizedJob,
  ): FieldChange[] {
    const fields = new Set<keyof NormalizedJob>([
      ...(Object.keys(previous) as (keyof NormalizedJob)[]),
      ...(Object.keys(current) as (keyof NormalizedJob)[]),
    ]);

    const changes: FieldChange[] = [];

    for (const field of fields) {
      const before = previous[field];
      const after = current[field];

      if (JSON.stringify(before) === JSON.stringify(after)) {
        continue;
      }

      changes.push({
        field,
        before: before ?? null,
        after: after ?? null,
      });
    }

    return changes;
  }

  /** Count jobs with a known experience requirement, including zero years. */
  private getExperienceCoverage(jobs: NormalizedJob[]) {
    const present = jobs.filter(
      (job) => job.experienceYears !== undefined,
    ).length;

    return {
      present,
      missing: jobs.length - present,
      percentage:
        jobs.length === 0
          ? null
          : Number(((present / jobs.length) * 100).toFixed(2)),
    };
  }

  /** Read a UTF-8 snapshot from the selected input directory. */
  private async readJson<T>(filename: string): Promise<T> {
    const content = await readFile(
      resolve(this.inputDirectory, filename),
      'utf-8',
    );

    return JSON.parse(content) as T;
  }

  /** Write an indented UTF-8 report under the current diagnostic run directory. */
  private async saveJson(filename: string, value: unknown): Promise<void> {
    await writeFile(
      resolve(this.outputDirectory, filename),
      JSON.stringify(value, null, 2),
      'utf-8',
    );
  }
}
