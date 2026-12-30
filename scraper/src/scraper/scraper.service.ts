import { Inject, Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import type { ScrapeOptions } from '../types/scrape-options.js';
import type { CompletableSourceExecution } from '../types/backend-api.types.js';
import { BackendApiClientService } from '../backend-api/backend-api-client.service.js';
import { BackendApiError } from '../backend-api/backend-api.errors.js';
import { apiJobSchema } from '../backend-api/backend-api.schemas.js';
import { BackendScrapeRun } from './backend-scrape-run.js';
import {
  createExecutionIssue,
  failedExecution,
  InvalidRawCollectionError,
} from './scrape-execution-error.js';

import { assertSourceExecutionResult } from './scrape-execution-invariants.js';
import type { ScrapeExecutionResult } from '../types/scrape-execution-result.js';

import {
  summarizeSourceResults,
  resolveScrapeExecutionStatus,
} from './scrape-execution-summary.js';
import { AdapterRegistryService } from '../adapters/adapter-registry.service.js';

import { PublicationMonitor } from './publication-monitor.js';
import { JobSource } from '../common/enums/job.enums.js';

import type { JobSourceAdapter } from '../common/interfaces/job-source-adapter.interface.js';

import {
  normalizedJobSchema,
  type NormalizedJob,
} from '../common/schemas/normalized-job.schema.js';

import { ScraperConfigService } from './scraper-config.service.js';

import type {
  SourceExecutionResult,
  SourceExecutionIssue,
  SourceSkipReason,
} from '../types/source-execution-result.js';

const ingestibleJobSchema = normalizedJobSchema.pipe(apiJobSchema);

/** Capture ISO wall-clock boundaries and measure elapsed time with a monotonic clock. */
function createExecutionTimer() {
  const startedAt = new Date().toISOString();
  const started = performance.now();

  return () => ({
    startedAt,
    finishedAt: new Date().toISOString(),
    durationMs: Math.round(performance.now() - started),
  });
}

/**
 * Validate each normalized job against the storage limits before deduplication.
 * One unsendable record must not invalidate the entire source batch.
 */
export async function executeSourceAdapter<TRawJob>(
  adapter: JobSourceAdapter<TRawJob>,
  recentExternalIds?: readonly string[],
): Promise<CompletableSourceExecution> {
  const finish = createExecutionTimer();

  const source = adapter.source;

  const issues: SourceExecutionIssue[] = [];

  const jobs: NormalizedJob[] = [];

  const seenIds = new Set<string>();

  let rejected = 0;
  let duplicates = 0;

  let rawJobs: TRawJob[];

  // 1. Fetch.

  try {
    rawJobs = await adapter.fetchJobs(recentExternalIds);

    if (!Array.isArray(rawJobs)) {
      throw new InvalidRawCollectionError();
    }
  } catch (error) {
    return {
      source,
      status: 'FAILED',

      ...finish(),

      counts: {
        fetched: null,
        normalized: 0,
        rejected: 0,
        duplicates: 0,
      },

      jobs: [],

      issues: [createExecutionIssue('FETCH', error)],
    };
  }

  // 2. Normalize, validate and deduplicate.

  for (const [rawIndex, rawJob] of rawJobs.entries()) {
    let normalized: NormalizedJob;

    try {
      normalized = adapter.normalizeJob(rawJob);
    } catch (error) {
      rejected++;

      issues.push(createExecutionIssue('NORMALIZE', error, rawIndex));

      continue;
    }

    const validation = ingestibleJobSchema.safeParse(normalized);

    if (!validation.success) {
      rejected++;

      issues.push(
        createExecutionIssue(
          'VALIDATE',
          new Error(
            validation.error.issues
              .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
              .join('; '),
          ),
          rawIndex,
        ),
      );

      continue;
    }

    const job = validation.data;

    // An adapter must not return another source's jobs.

    if (job.source !== source) {
      rejected++;

      issues.push({
        stage: 'VALIDATE',
        code: 'SOURCE_MISMATCH',

        message:
          `Source mismatch: expected ${source}, ` + `received ${job.source}`,

        rawIndex,
      });

      continue;
    }

    // Only valid jobs participate in deduplication.

    if (seenIds.has(job.externalId)) {
      duplicates++;
      continue;
    }

    seenIds.add(job.externalId);

    jobs.push(job);
  }

  // 3. Build execution statistics.

  const counts = {
    fetched: rawJobs.length,
    normalized: jobs.length,
    rejected,
    duplicates,
  };

  // All received vacancies were rejected.

  if (jobs.length === 0 && rejected > 0) {
    return {
      source,
      status: 'FAILED',

      ...finish(),

      counts,
      jobs: [],
      issues,
    };
  }

  return {
    source,

    status: rejected > 0 ? 'PARTIAL' : 'SUCCESS',

    ...finish(),

    counts,
    jobs,
    issues,
  };
}

/** Describe a source that was never fetched without claiming a zero-sized response. */
function createSkippedResult(
  source: JobSource,
  skipReason: SourceSkipReason,
): SourceExecutionResult {
  const finish = createExecutionTimer();

  return {
    source,
    status: 'SKIPPED',
    skipReason,

    ...finish(),

    counts: {
      fetched: null,
      normalized: 0,
      rejected: 0,
      duplicates: 0,
    },

    jobs: [],
    issues: [],
  };
}

/** Apply adapter availability and local source policy before collection. */
@Injectable()
export class SourceExecutorService {
  constructor(
    @Inject(AdapterRegistryService)
    private readonly registry: Pick<
      AdapterRegistryService,
      'has' | 'withAdapter'
    >,
    @Inject(ScraperConfigService)
    private readonly config: Pick<ScraperConfigService, 'isSourceEnabled'>,
  ) {}

  /** Apply local policy before any registry request or lease acquisition. */
  getSkipReason(source: JobSource): SourceSkipReason | undefined {
    if (!this.registry.has(source)) {
      return 'NOT_REGISTERED';
    }

    if (!this.config.isSourceEnabled(source)) {
      return 'DISABLED';
    }
  }

  /** Dispatch a locally eligible source after the backend grants ownership. */
  async executeSource(
    source: JobSource,
    recentExternalIds?: readonly string[],
  ): Promise<CompletableSourceExecution> {
    return this.registry.withAdapter(source, (adapter) =>
      executeSourceAdapter(adapter, recentExternalIds),
    );
  }
}

/** Serialize local runs and isolate provider failures while aggregating results. */
@Injectable()
export class ScraperService {
  private readonly logger = new Logger(ScraperService.name);

  private running = false;

  constructor(
    @Inject(SourceExecutorService)
    private readonly sourceExecutor: Pick<
      SourceExecutorService,
      'executeSource' | 'getSkipReason'
    >,
    @Inject(BackendApiClientService)
    private readonly client: BackendApiClientService,
    @Inject(PublicationMonitor) private readonly monitor: PublicationMonitor,
  ) {}

  /**
   * Collect requested sources under a process-local lock and report overlapping
   * attempts as skipped.
   */
  async execute(options: ScrapeOptions): Promise<ScrapeExecutionResult> {
    if (!this.tryAcquireLock()) {
      return this.executeRun(options, true);
    }

    try {
      return await this.executeRun(options, false);
    } finally {
      this.releaseLock();
    }
  }

  /** Apply the manual run's source policy, ownership checks and lock to one source. */
  async executeSource(source: JobSource): Promise<SourceExecutionResult> {
    const run = await this.execute({ sources: [source], trigger: 'MANUAL' });
    return run.sourceResults[0];
  }

  /** Claim the local execution slot synchronously before starting asynchronous work. */
  private tryAcquireLock(): boolean {
    if (this.running) {
      return false;
    }

    this.running = true;

    return true;
  }

  /** Release the process-local slot after success or failure. */
  private releaseLock(): void {
    this.running = false;
  }

  /**
   * Visit each distinct source in request order and aggregate execution counters and
   * timing.
   */
  private async executeRun(
    options: ScrapeOptions,
    overlapping: boolean,
  ): Promise<ScrapeExecutionResult> {
    const finish = createExecutionTimer();

    const runId = randomUUID();

    const trigger = options.trigger;
    const backend = new BackendScrapeRun(
      this.client,
      trigger,
      options.minimumAgeMinutes,
    );

    const sources = [...new Set(options.sources)];

    const sourceResults: SourceExecutionResult[] = [];

    this.logger.log({
      event: 'scrape.started',
      runId,
      trigger,
      sources,
    });

    for (const source of sources) {
      const result = overlapping
        ? createSkippedResult(source, 'OVERLAPPING_RUN')
        : await this.executeSourceSafely(source, backend);

      sourceResults.push(result);

      this.logSourceResult(runId, result);
    }

    // Finish all feed imports and notification scheduling before inspecting older pages.
    if (trigger !== 'MANUAL') {
      for (const item of sourceResults) {
        if (
          item.status === 'SUCCESS' &&
          (item.source === JobSource.DJINNI || item.source === JobSource.DOU)
        )
          await this.monitor.review(item.source);
      }
    }

    const counts = summarizeSourceResults(sourceResults);

    const result: ScrapeExecutionResult = {
      trigger,

      status: resolveScrapeExecutionStatus(counts.sources),

      ...finish(),

      sources,
      sourceResults,
      counts,
    };

    this.logger.log({
      event: 'scrape.finished',
      runId,
      trigger,
      status: result.status,
      durationMs: result.durationMs,
      counts: result.counts,
    });

    return result;
  }

  /** Isolate backend failures by source and expose only classified API errors in logs. */
  private async executeSourceSafely(
    source: JobSource,
    backend: BackendScrapeRun,
  ): Promise<SourceExecutionResult> {
    const finish = createExecutionTimer();

    try {
      const outcome =
        this.sourceExecutor.getSkipReason(source) ??
        (await backend.execute(source, (ids) => this.collect(source, ids)));
      return typeof outcome === 'string'
        ? createSkippedResult(source, outcome)
        : outcome;
    } catch (error) {
      if (error instanceof BackendApiError) {
        this.logger.error({
          event: 'scrape.backend.failed',
          source,
          failure: error.failure,
        });
      }
      return failedExecution(source, finish(), error);
    }
  }

  /** Convert unexpected adapter and invariant failures into a terminal lease result. */
  private async collect(
    source: JobSource,
    recentExternalIds?: readonly string[],
  ): Promise<CompletableSourceExecution> {
    const finish = createExecutionTimer();
    try {
      const result = await this.sourceExecutor.executeSource(
        source,
        recentExternalIds,
      );
      assertSourceExecutionResult(result, source);
      return result;
    } catch (error) {
      return failedExecution(source, finish(), error);
    }
  }

  /** Log counts and distinct issue codes without dumping raw vacancy records. */
  private logSourceResult(runId: string, result: SourceExecutionResult): void {
    const payload = {
      event: 'scrape.source.finished',

      runId,

      source: result.source,
      status: result.status,

      durationMs: result.durationMs,

      counts: result.counts,

      issueCodes: [...new Set(result.issues.map((issue) => issue.code))],

      ...(result.status === 'SKIPPED' ? { skipReason: result.skipReason } : {}),
    };

    switch (result.status) {
      case 'FAILED':
        this.logger.error(payload);
        break;

      case 'PARTIAL':
        this.logger.warn(payload);
        break;

      default:
        this.logger.log(payload);
    }
  }
}
