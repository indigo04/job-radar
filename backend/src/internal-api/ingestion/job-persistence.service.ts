import { Injectable } from '@nestjs/common';

import type { Prisma, Source } from '../../generated/prisma/client.js';

import type { IngestionJob } from '../schemas/ingestion-job.schema.js';

import {
  mapJobSnapshot,
  hasJobSnapshotChanged,
  type JobSnapshot,
} from './job-snapshot.js';
import type {
  JobPersistenceResult,
  DetailedJobPersistenceResult,
} from './job-persistence-result.js';

/** Source identity used to scope writes and verify the adapter name. */
type PersistenceSource = Pick<Source, 'id' | 'name'>;

/**
 * Snapshot awaiting an update by database ID, retaining the external ID for
 * reporting.
 */
interface ChangedJob {
  readonly id: string;
  readonly externalId: string;
  readonly snapshot: JobSnapshot;
  readonly reopen: boolean;
  readonly events: Prisma.PublicationEventCreateWithoutJobInput[];
}

/**
 * Compare snapshots within a source and update observation times for unchanged
 * records.
 */
@Injectable()
export class JobPersistenceService {
  /** Persist one observation and return aggregate write counts. */
  async persist(
    tx: Prisma.TransactionClient,
    source: PersistenceSource,
    jobs: readonly IngestionJob[],
    observedAt: Date,
  ): Promise<JobPersistenceResult> {
    const result = await this.persistDetailed(tx, source, jobs, observedAt);

    return result.counts;
  }

  /**
   * Insert new jobs in bulk and update changed rows individually. Reject stale
   * observations or inconsistent write counts.
   */
  async persistDetailed(
    tx: Prisma.TransactionClient,
    source: PersistenceSource,
    jobs: readonly IngestionJob[],
    observedAt: Date,
  ): Promise<DetailedJobPersistenceResult> {
    this.assertInput(source, jobs, observedAt);

    if (jobs.length === 0) {
      return {
        counts: {
          jobsFound: 0,
          jobsCreated: 0,
          jobsUpdated: 0,
          jobsSkipped: 0,
        },

        createdExternalIds: [],
        updatedExternalIds: [],
        republishedExternalIds: [],
      };
    }

    const existingJobs = await tx.job.findMany({
      where: {
        sourceId: source.id,

        externalId: {
          in: jobs.map((job) => job.externalId),
        },
      },
    });

    const existingByExternalId = new Map(
      existingJobs.map((job) => [job.externalId, job]),
    );

    const toCreate: Prisma.JobCreateManyInput[] = [];

    const toUpdate: ChangedJob[] = [];

    const unchangedIds: string[] = [];
    const republishedExternalIds: string[] = [];

    for (const incoming of jobs) {
      const snapshot = mapJobSnapshot(incoming);

      const existing = existingByExternalId.get(incoming.externalId);

      if (!existing) {
        toCreate.push({
          ...snapshot,

          sourceId: source.id,

          externalId: incoming.externalId,

          firstSeenAt: observedAt,
          lastSeenAt: observedAt,
        });

        continue;
      }

      if (observedAt.getTime() < existing.lastSeenAt.getTime()) {
        throw new Error('Job observation precedes its lastSeenAt');
      }

      // A feed observation supersedes a previous closure, even for unchanged text.
      const reopen = existing.statusCheckResult === 'CLOSED';
      if (hasJobSnapshotChanged(existing, snapshot) || reopen) {
        const events: Prisma.PublicationEventCreateWithoutJobInput[] = [];
        if (reopen) events.push({ kind: 'REOPENED', observedAt });
        // Compare the provider's dates, never the time elapsed since our last scrape.
        // Filling in a missing date or correcting a typo is not a new publication.
        if (
          existing.publishedAt &&
          snapshot.publishedAt &&
          snapshot.publishedAt.getTime() - existing.publishedAt.getTime() >=
            86_400_000
        ) {
          republishedExternalIds.push(incoming.externalId);
          events.push({
            kind: 'REPUBLISHED',
            observedAt,
            previousPublishedAt: existing.publishedAt,
            publishedAt: snapshot.publishedAt,
          });
        }
        toUpdate.push({
          id: existing.id,
          reopen,
          events,
          externalId: existing.externalId,
          snapshot,
        });
      } else {
        unchangedIds.push(existing.id);
      }
    }

    // Create new jobs in a single database operation.

    if (toCreate.length > 0) {
      const created = await tx.job.createMany({
        data: toCreate,
      });

      if (created.count !== toCreate.length) {
        throw new Error('Unexpected number of created jobs');
      }
    }

    // Each changed job has its own snapshot.

    for (const changed of toUpdate) {
      await tx.job.update({
        where: {
          id: changed.id,
        },

        data: {
          ...changed.snapshot,
          ...(changed.events.length
            ? {
                events: { create: changed.events },
                openedBy: { deleteMany: {} },
              }
            : {}),
          ...(changed.reopen
            ? { isActive: true, statusCheckedAt: null, statusCheckResult: null }
            : {}),

          lastSeenAt: observedAt,
        },
      });
    }

    // Unchanged jobs only need observation metadata.

    if (unchangedIds.length > 0) {
      const touched = await tx.job.updateMany({
        where: {
          sourceId: source.id,

          id: {
            in: unchangedIds,
          },
        },

        data: {
          lastSeenAt: observedAt,
        },
      });

      if (touched.count !== unchangedIds.length) {
        throw new Error('Unexpected number of unchanged jobs');
      }
    }

    const result: JobPersistenceResult = {
      jobsFound: jobs.length,

      jobsCreated: toCreate.length,
      jobsUpdated: toUpdate.length,
      jobsSkipped: unchangedIds.length,
    };

    if (
      result.jobsFound !==
      result.jobsCreated + result.jobsUpdated + result.jobsSkipped
    ) {
      throw new Error('Invalid job persistence counters');
    }

    return {
      counts: result,

      createdExternalIds: toCreate.map((job) => job.externalId),

      updatedExternalIds: toUpdate.map((job) => job.externalId),
      republishedExternalIds,
    };
  }

  /**
   * Require a finite observation date and unique external IDs belonging to the
   * selected source.
   */
  private assertInput(
    source: PersistenceSource,

    jobs: readonly IngestionJob[],

    observedAt: Date,
  ): void {
    if (
      !(observedAt instanceof Date) ||
      !Number.isFinite(observedAt.getTime())
    ) {
      throw new Error('Invalid job observation timestamp');
    }

    const externalIds = new Set<string>();

    for (const job of jobs) {
      if (job.source !== source.name) {
        throw new Error('Job source mismatch during persistence');
      }

      if (externalIds.has(job.externalId)) {
        throw new Error('Duplicate external ID during persistence');
      }

      externalIds.add(job.externalId);
    }
  }
}
