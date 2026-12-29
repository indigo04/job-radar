import { NotificationQueue } from '../../notifications/notification-queue.js';
import { MatchingService } from '../../matching/matching.service.js';
import { Inject, Injectable } from '@nestjs/common';

import type { Prisma, Source } from '../../generated/prisma/client.js';

import type { IngestionJob } from '../schemas/ingestion-job.schema.js';

import { JobPersistenceService } from './job-persistence.service.js';

import { SkillPersistenceService } from './skill-persistence.service.js';

import type { JobPersistenceResult } from './job-persistence-result.js';

/** Source identity used to scope writes and verify the adapter name. */
type PersistenceSource = Pick<Source, 'id' | 'name'> &
  Partial<Pick<Source, 'lastSuccessAt'>>;

/** Combine scalar and skill changes without double-counting a job. */
@Injectable()
export class JobIngestionPersistenceService {
  constructor(
    @Inject(JobPersistenceService)
    private readonly jobPersistence: Pick<
      JobPersistenceService,
      'persistDetailed'
    >,

    @Inject(SkillPersistenceService)
    private readonly skillPersistence: Pick<
      SkillPersistenceService,
      'synchronize'
    >,
    @Inject(MatchingService)
    private readonly matching: Pick<MatchingService, 'scoreObserved'>,
    @Inject(NotificationQueue)
    private readonly notifications: Pick<NotificationQueue, 'enqueue'>,
  ) {}

  /**
   * Write scalar fields before skills in the caller's transaction. Count skill-only
   * changes as updates.
   */
  async persist(
    tx: Prisma.TransactionClient,

    source: PersistenceSource,

    jobs: readonly IngestionJob[],

    observedAt: Date,
  ): Promise<JobPersistenceResult> {
    const scalarResult = await this.jobPersistence.persistDetailed(
      tx,
      source,
      jobs,
      observedAt,
    );

    const skillResult = await this.skillPersistence.synchronize(
      tx,
      source,
      jobs,
    );

    await this.matching.scoreObserved(
      tx,
      source.id,
      jobs.map((job) => job.externalId),
    );

    // The locked source still carries the previous success at this point.
    // Keep initial inventories silent, including partial attempts before the first success.
    if (
      ![
        'ROBOTA_UA',
        'ASHBY_WEB3',
        'LEVER_WEB3',
        'JOBICO',
        'CAREERS',
        'WEB3_CAREER',
        'FIND_WEB3',
      ].includes(source.name) ||
      source.lastSuccessAt
    ) {
      await this.notifications.enqueue(
        tx,
        source,
        [
          ...scalarResult.createdExternalIds,
          ...scalarResult.republishedExternalIds,
        ],
        observedAt,
      );
    }

    const createdIds = new Set(scalarResult.createdExternalIds);

    const updatedIds = new Set(scalarResult.updatedExternalIds);

    for (const externalId of skillResult.changedExternalIds) {
      if (!createdIds.has(externalId)) {
        updatedIds.add(externalId);
      }
    }

    const jobsFound = scalarResult.counts.jobsFound;

    const jobsCreated = createdIds.size;

    const jobsUpdated = updatedIds.size;

    const jobsSkipped = jobsFound - jobsCreated - jobsUpdated;

    if (jobsSkipped < 0) {
      throw new Error('Invalid combined persistence counters');
    }

    return {
      jobsFound,
      jobsCreated,
      jobsUpdated,
      jobsSkipped,
    };
  }
}
