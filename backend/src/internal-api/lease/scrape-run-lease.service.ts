import { Inject, Injectable } from '@nestjs/common';
import type { SourceState } from '../../notifications/source-alerts.js';
import { NotificationWorker } from '../../notifications/notification-worker.js';
import { NotificationQueue } from '../../notifications/notification-queue.js';
import {
  lockSourceForRun,
  failScrapeRun,
  expireScrapeRun,
} from './lease-transaction.js';
import {
  Prisma,
  ScrapeStatus,
  type ScrapeRun,
  type JobSource,
} from '../../generated/prisma/client.js';
import {
  sourceNotFound,
  sourceDisabled,
  sourceAlreadyRunning,
  acquireRequestConflict,
  acquireRequestInactive,
  databaseClockConflict,
  scrapeRunNotFound,
  invalidLeaseToken,
  leaseInactive,
  leaseExpired,
} from './lease-errors.js';
import { PrismaService } from '../../prisma/prisma.service.js';

import type {
  AcquireScrapeRunInput,
  HeartbeatScrapeRunInput,
} from '../schemas/scrape-run.schema.js';

import { LeaseConfigService } from './lease-config.service.js';

import { hashLeaseToken, verifyLeaseToken } from './lease-token.js';

import {
  calculateInitialLeaseExpiresAt,
  calculateRenewedLeaseExpiresAt,
  isLeaseActive,
} from './lease-policy.js';

import { readDatabaseTime } from './database-time.js';
import type { LeaseHeartbeatResult } from './lease-heartbeat-result.js';
import type { LeaseAcquisitionResult } from './lease-acquisition-result.js';

/** Minimal source fields selected under the acquisition row lock. */
type LockedSource = SourceState;

/** Distinguish renewal from terminal changes that must commit before an HTTP error. */
type HeartbeatOutcome =
  | {
      readonly kind: 'RENEWED';
      readonly result: LeaseHeartbeatResult;
    }
  | {
      readonly kind: 'EXPIRED';
    }
  | {
      readonly kind: 'DISABLED';
    };

/** Coordinate exclusive per-source execution using database time and row locks. */
@Injectable()
export class ScrapeRunLeaseService {
  constructor(
    @Inject(PrismaService)
    private readonly prisma: Pick<PrismaService, '$transaction'>,

    @Inject(LeaseConfigService)
    private readonly leaseConfig: Pick<LeaseConfigService, 'getConfig'>,
    @Inject(NotificationWorker)
    private readonly worker: Pick<NotificationWorker, 'wake'>,
    @Inject(NotificationQueue)
    private readonly queue: Pick<NotificationQueue, 'targets'>,
  ) {}

  /**
   * Retry a unique-key race once after rollback so a concurrent request can be
   * replayed or rejected.
   */
  async acquire(input: AcquireScrapeRunInput): Promise<LeaseAcquisitionResult> {
    const leaseTokenHash = hashLeaseToken(input.leaseToken);

    try {
      return await this.acquireTransaction(input, leaseTokenHash);
    } catch (error) {
      // Different sources are locked independently.
      // A globally unique requestId can still collide
      // across two concurrent transactions.

      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        // The failed transaction has been rolled back.
        // Re-read the committed state in a new one.

        return this.acquireTransaction(input, leaseTokenHash);
      }

      throw error;
    }
  }

  /**
   * Check the token and time under lock. Commit terminal failure before reporting
   * expiry or disablement.
   */
  async heartbeat(
    runId: string,
    input: HeartbeatScrapeRunInput,
  ): Promise<LeaseHeartbeatResult> {
    let alertQueued = false;
    const outcome = await this.prisma.$transaction<HeartbeatOutcome>(
      async (tx) => {
        const source = await lockSourceForRun(tx, runId);

        // Re-read the run after acquiring
        // the same Source lock used by acquire.

        const run = await tx.scrapeRun.findUnique({
          where: {
            id: runId,
          },
        });

        if (!run || run.sourceId !== source.id) {
          throw scrapeRunNotFound();
        }

        if (!verifyLeaseToken(input.leaseToken, run.leaseTokenHash)) {
          throw invalidLeaseToken();
        }

        if (run.status !== ScrapeStatus.RUNNING) {
          throw leaseInactive();
        }

        const now = await readDatabaseTime(tx);

        if (now.getTime() < run.startedAt.getTime()) {
          throw databaseClockConflict();
        }

        const config = this.leaseConfig.getConfig();

        const leaseExpiresAt = calculateRenewedLeaseExpiresAt(run, now, config);

        if (leaseExpiresAt === null) {
          alertQueued = await expireScrapeRun(
            tx,
            source,
            run.id,
            now,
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
            now,
            'Source disabled during execution',
          );

          return {
            kind: 'DISABLED',
          };
        }

        await tx.scrapeRun.update({
          where: {
            id: run.id,
          },

          data: {
            leaseExpiresAt,
          },
        });

        return {
          kind: 'RENEWED',

          result: {
            runId: run.id,

            leaseExpiresAt: leaseExpiresAt.toISOString(),

            heartbeatIntervalSeconds: config.heartbeatSeconds,
          },
        };
      },
      {
        isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted,

        maxWait: 5000,

        timeout: 15000,
      },
    );

    // The transaction has already committed.
    // Throwing here does not roll back terminal states.

    switch (outcome.kind) {
      case 'RENEWED':
        return outcome.result;

      case 'EXPIRED':
        if (alertQueued) this.worker.wake();
        throw leaseExpired();

      case 'DISABLED':
        throw sourceDisabled();
    }
  }

  /** Replay matching active requests or replace an expired owner atomically. */
  private async acquireTransaction(
    input: AcquireScrapeRunInput,
    leaseTokenHash: string,
  ): Promise<LeaseAcquisitionResult> {
    let alertQueued = false;
    const result = await this.prisma.$transaction(
      async (tx) => {
        const source = await this.lockSource(tx, input.source);

        if (!source.isEnabled) {
          throw sourceDisabled();
        }

        const now = await readDatabaseTime(tx);

        const config = this.leaseConfig.getConfig();

        // First, resolve idempotent acquire requests.

        const existing = await tx.scrapeRun.findUnique({
          where: {
            requestId: input.requestId,
          },
        });

        if (existing) {
          if (
            existing.sourceId !== source.id ||
            existing.trigger !== input.trigger ||
            !verifyLeaseToken(input.leaseToken, existing.leaseTokenHash)
          ) {
            throw acquireRequestConflict();
          }

          if (
            existing.status === ScrapeStatus.RUNNING &&
            now.getTime() < existing.startedAt.getTime()
          ) {
            throw databaseClockConflict();
          }

          if (
            existing.status !== ScrapeStatus.RUNNING ||
            !isLeaseActive(existing, now, config)
          ) {
            throw acquireRequestInactive();
          }

          return this.toAcquisitionResult(tx, existing, input.source, true);
        }

        // A new acquire request must not overlap
        // an existing active run.

        const running = await tx.scrapeRun.findFirst({
          where: {
            sourceId: source.id,
            status: ScrapeStatus.RUNNING,
          },
        });

        if (running) {
          if (now.getTime() < running.startedAt.getTime()) {
            throw databaseClockConflict();
          }

          if (isLeaseActive(running, now, config)) {
            throw sourceAlreadyRunning();
          }

          // Finalize the expired run before creating
          // a new one within the same transaction.

          alertQueued = await expireScrapeRun(
            tx,
            source,
            running.id,
            now,
            this.queue,
          );
        }

        const leaseExpiresAt = calculateInitialLeaseExpiresAt(now, config);

        const run = await tx.scrapeRun.create({
          data: {
            requestId: input.requestId,

            sourceId: source.id,

            status: ScrapeStatus.RUNNING,

            trigger: input.trigger,

            leaseTokenHash,

            leaseExpiresAt,

            startedAt: now,
          },
        });

        await tx.source.update({
          where: {
            id: source.id,
          },

          data: {
            lastAttemptAt: now,
          },
        });

        return this.toAcquisitionResult(tx, run, input.source, false);
      },
      {
        isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted,

        maxWait: 5000,

        timeout: 15000,
      },
    );
    if (alertQueued) this.worker.wake();
    return result;
  }

  /** Serialize competing acquisitions by source name and reject missing sources. */
  private async lockSource(
    tx: Prisma.TransactionClient,
    source: JobSource,
  ): Promise<LockedSource> {
    const rows = await tx.$queryRaw<LockedSource[]>`
      SELECT
        "id", "name"::text AS "name", "failureCount", "failureSince", "lastSuccessAt",
        "isEnabled"
      FROM public.sources
      WHERE "name" =
        CAST(${source} AS "JobSource")
      FOR UPDATE
    `;

    const row = rows[0];

    if (!row) {
      throw sourceNotFound();
    }

    return row;
  }

  /** Require an expiry and expose only public lease details to the client. */
  private async toAcquisitionResult(
    tx: Prisma.TransactionClient,
    run: ScrapeRun,
    source: JobSource,
    replayed: boolean,
  ): Promise<LeaseAcquisitionResult> {
    if (run.leaseExpiresAt === null) {
      throw new Error('Active run has no lease expiration');
    }

    // Anchor the six-hour window to the run so retries see the same cutoff.
    // Restrict hints to detail-based adapters. Manual imports always read all details.
    const hints: Pick<LeaseAcquisitionResult, 'recentExternalIds'> =
      (source === 'ROBOTA_UA' || source === 'WEB3_CAREER') &&
      run.trigger !== 'MANUAL'
        ? {
            recentExternalIds: (
              await tx.job.findMany({
                where: {
                  sourceId: run.sourceId,
                  isActive: true,
                  lastSeenAt: {
                    gt: new Date(run.startedAt.getTime() - 6 * 3600_000),
                  },
                },
                select: { externalId: true },
                orderBy: { externalId: 'asc' },
                take: 5000,
              })
            ).map((job) => job.externalId),
          }
        : {};

    return {
      ...hints,
      runId: run.id,

      requestId: run.requestId,

      source,

      startedAt: run.startedAt.toISOString(),

      leaseExpiresAt: run.leaseExpiresAt.toISOString(),

      heartbeatIntervalSeconds: this.leaseConfig.getConfig().heartbeatSeconds,

      replayed,
    };
  }
}
