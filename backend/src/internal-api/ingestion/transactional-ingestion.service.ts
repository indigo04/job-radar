import { recordAutomaticResult } from '../../notifications/scraper-monitor.js';
import { recordSourceCheck } from '../../notifications/source-alerts.js';
import { NotificationQueue } from '../../notifications/notification-queue.js';
import { NotificationWorker } from '../../notifications/notification-worker.js';
import { Inject, Injectable, Optional } from '@nestjs/common';
import { TracerService } from '@nestjs/observe';
import { recordCompletion, type ScrapeMetrics } from './scrape-metrics.js';

import {
  Prisma,
  ScrapeStatus,
  type ScrapeRun,
  type JobSource,
} from '../../generated/prisma/client.js';

import { PrismaService } from '../../prisma/prisma.service.js';

import type { CompleteScrapeRunInput } from '../schemas/scrape-run.schema.js';

import { LeaseConfigService } from '../lease/lease-config.service.js';

import { verifyLeaseToken } from '../lease/lease-token.js';

import { isLeaseActive } from '../lease/lease-policy.js';

import { readDatabaseTime } from '../lease/database-time.js';

import {
  lockSourceForRun,
  failScrapeRun,
  expireScrapeRun,
} from '../lease/lease-transaction.js';

import {
  scrapeRunNotFound,
  invalidLeaseToken,
  leaseInactive,
  leaseExpired,
  sourceDisabled,
  databaseClockConflict,
  completionConflict,
  completionSourceMismatch,
} from '../lease/lease-errors.js';

import { JobIngestionPersistenceService } from './job-ingestion-persistence.service.js';
import { hashCompletionResult } from './completion-hash.js';

import type { IngestionCompletionResult } from './ingestion-completion-result.js';

/**
 * Separate committed terminal transitions from results that can be returned
 * immediately.
 */
type CompletionOutcome =
  | {
      readonly kind: 'COMPLETED';
      readonly result: IngestionCompletionResult;
    }
  | {
      readonly kind: 'EXPIRED';
    }
  | {
      readonly kind: 'DISABLED';
    };

/**
 * Serialize completion with lease operations and atomically persist vacancies and
 * run state.
 */
@Injectable()
export class TransactionalIngestionService {
  constructor(
    private readonly prisma: PrismaService,

    private readonly leaseConfig: LeaseConfigService,

    private readonly persistence: JobIngestionPersistenceService,
    @Inject(NotificationWorker)
    private readonly worker: Pick<NotificationWorker, 'wake'>,
    @Inject(NotificationQueue)
    private readonly queue: Pick<NotificationQueue, 'targets'>,
    @Optional()
    @Inject(TracerService)
    private readonly metrics?: ScrapeMetrics,
  ) {}

  /**
   * Verify ownership before replay. Commit pre-write expiry or disablement, but roll
   * back if the lease expires during persistence.
   */
  async complete(
    runId: string,
    input: CompleteScrapeRunInput,
  ): Promise<IngestionCompletionResult> {
    const completionHash = hashCompletionResult(input.result);

    let alertQueued = false;
    const outcome = await this.prisma.$transaction<CompletionOutcome>(
      async (tx) => {
        // All lease operations serialize on Source.

        const source = await lockSourceForRun(tx, runId);

        const run = await tx.scrapeRun.findUnique({
          where: {
            id: runId,
          },
        });

        if (!run || run.sourceId !== source.id) {
          throw scrapeRunNotFound();
        }

        // Verify ownership before inspecting
        // or returning completion state.

        if (!verifyLeaseToken(input.leaseToken, run.leaseTokenHash)) {
          throw invalidLeaseToken();
        }

        if (input.result.source !== source.name) {
          throw completionSourceMismatch();
        }

        // A committed completion can be replayed
        // even after a new lease has been acquired
        // or the Source has been disabled.

        if (run.status !== ScrapeStatus.RUNNING) {
          if (run.completionHash === null) {
            throw leaseInactive();
          }

          if (run.completionHash !== completionHash) {
            throw completionConflict();
          }

          return {
            kind: 'COMPLETED',

            result: this.toCompletionResult(run, source.name, true),
          };
        }

        const config = this.leaseConfig.getConfig();

        const observedAt = await readDatabaseTime(tx);

        if (observedAt.getTime() < run.startedAt.getTime()) {
          throw databaseClockConflict();
        }

        // Check the lease before writing Jobs.

        if (!isLeaseActive(run, observedAt, config)) {
          alertQueued = await expireScrapeRun(
            tx,
            source,
            run.id,
            observedAt,
            this.queue,
          );
          return {
            kind: 'EXPIRED',
          };
        }

        if (!source.isEnabled) {
          await failScrapeRun(
            tx,
            run.id,
            observedAt,
            'Source disabled during execution',
          );

          return {
            kind: 'DISABLED',
          };
        }

        const execution = input.result;

        // FAILED results contain no Jobs.
        // The persistence service handles empty
        // snapshots without database writes.

        const counts = await this.persistence.persist(
          tx,
          source,
          execution.jobs,
          observedAt,
        );

        if (counts.jobsFound !== execution.counts.normalized) {
          throw new Error(
            'Persistence count does not match normalized job count',
          );
        }

        // Recheck time after potentially expensive
        // Job and Skill persistence operations.

        const finishedAt = await readDatabaseTime(tx);

        if (finishedAt.getTime() < observedAt.getTime()) {
          throw databaseClockConflict();
        }

        if (!isLeaseActive(run, finishedAt, config)) {
          // Throw inside the transaction to roll
          // back all Job and Skill modifications.

          throw leaseExpired();
        }

        const issues = execution.issues.map((item) => ({
          stage: item.stage,
          code: item.code,
          message: item.message,

          ...(item.rawIndex !== undefined ? { rawIndex: item.rawIndex } : {}),

          ...(item.httpStatus !== undefined
            ? { httpStatus: item.httpStatus }
            : {}),
        }));

        const completedRun = await tx.scrapeRun.update({
          where: {
            id: run.id,
          },

          data: {
            status: execution.status,

            leaseExpiresAt: null,

            completionHash,

            finishedAt,

            jobsFetched: execution.counts.fetched,

            jobsNormalized: execution.counts.normalized,

            jobsRejected: execution.counts.rejected,

            jobsDuplicates: execution.counts.duplicates,

            jobsFound: counts.jobsFound,
            jobsCreated: counts.jobsCreated,
            jobsUpdated: counts.jobsUpdated,
            jobsSkipped: counts.jobsSkipped,

            durationMs: execution.durationMs,

            issues,

            errorMessage:
              execution.status === 'FAILED' ? 'Scraper execution failed' : null,
          },
        });

        alertQueued = await recordSourceCheck(
          tx,
          source,
          run.id,
          finishedAt,
          execution,
          this.queue,
        );
        // Both transitions may occur in the same completion, so always evaluate both.
        if (
          await recordAutomaticResult(tx, this.queue, run.trigger, finishedAt)
        )
          alertQueued = true;
        if (execution.status === 'SUCCESS') {
          await tx.source.update({
            where: {
              id: source.id,
            },

            data: {
              lastSuccessAt: finishedAt,
            },
          });
        }

        return {
          kind: 'COMPLETED',

          result: this.toCompletionResult(completedRun, source.name, false),
        };
      },
      {
        isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted,

        maxWait: 5000,

        timeout: 60_000,
      },
    );

    // Expected terminal-state changes have committed.

    switch (outcome.kind) {
      case 'COMPLETED':
        // A date advance can queue both channels even in an update-only run.
        if (
          !outcome.result.replayed &&
          (alertQueued ||
            outcome.result.persistence.jobsCreated > 0 ||
            outcome.result.persistence.jobsUpdated > 0)
        )
          this.worker.wake();
        if (this.metrics) recordCompletion(this.metrics, outcome.result);
        return outcome.result;

      case 'EXPIRED':
        if (alertQueued) this.worker.wake();
        throw leaseExpired();

      case 'DISABLED':
        throw sourceDisabled();
    }
  }

  /**
   * Validate stored terminal fields before reconstructing a fresh or replayed
   * response.
   */
  private toCompletionResult(
    run: ScrapeRun,
    source: JobSource,
    replayed: boolean,
  ): IngestionCompletionResult {
    if (
      run.finishedAt === null ||
      run.completionHash === null ||
      run.durationMs === null ||
      (run.status !== ScrapeStatus.SUCCESS &&
        run.status !== ScrapeStatus.PARTIAL &&
        run.status !== ScrapeStatus.FAILED)
    ) {
      throw new Error('Invalid completed scrape run state');
    }

    return {
      runId: run.id,
      requestId: run.requestId,
      source,
      status: run.status,

      startedAt: run.startedAt.toISOString(),
      finishedAt: run.finishedAt.toISOString(),
      durationMs: run.durationMs,

      counts: {
        fetched: run.jobsFetched,
        normalized: run.jobsNormalized,
        rejected: run.jobsRejected,
        duplicates: run.jobsDuplicates,
      },

      persistence: {
        jobsFound: run.jobsFound,
        jobsCreated: run.jobsCreated,
        jobsUpdated: run.jobsUpdated,
        jobsSkipped: run.jobsSkipped,
      },

      replayed,
    };
  }
}
