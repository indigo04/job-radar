import { Injectable } from '@nestjs/common';

import type { Prisma, Source } from '../../generated/prisma/client.js';

import type { IngestionJob } from '../schemas/ingestion-job.schema.js';

import { hasSkillSetChanged } from './skill-set.js';

/** Source identity used to scope writes and verify the adapter name. */
type PersistenceSource = Pick<Source, 'id' | 'name'>;

/** Existing job and complete replacement list of canonical skill names. */
interface ChangedSkillRelations {
  readonly jobId: string;
  readonly externalId: string;
  readonly skills: readonly string[];
}

/** External IDs whose skill sets changed during synchronization. */
export interface SkillPersistenceResult {
  readonly changedExternalIds: readonly string[];
}

const SKILL_CHUNK_SIZE = 500;

/** Synchronize job relations against a skill dictionary shared by all sources. */
@Injectable()
export class SkillPersistenceService {
  /**
   * Replace changed sets only. Every incoming job must already exist in the
   * transaction.
   */
  async synchronize(
    tx: Prisma.TransactionClient,
    source: PersistenceSource,
    jobs: readonly IngestionJob[],
  ): Promise<SkillPersistenceResult> {
    if (jobs.length === 0) {
      return {
        changedExternalIds: [],
      };
    }

    const externalIds = new Set<string>();

    for (const job of jobs) {
      if (job.source !== source.name) {
        throw new Error('Job source mismatch during skill synchronization');
      }

      if (externalIds.has(job.externalId)) {
        throw new Error('Duplicate external ID during skill synchronization');
      }

      externalIds.add(job.externalId);
    }

    const storedJobs = await tx.job.findMany({
      where: {
        sourceId: source.id,

        externalId: {
          in: [...externalIds],
        },
      },

      select: {
        id: true,
        externalId: true,

        skills: {
          select: {
            name: true,
          },
        },
      },
    });

    const storedByExternalId = new Map(
      storedJobs.map((job) => [job.externalId, job]),
    );

    const changed: ChangedSkillRelations[] = [];

    for (const incoming of jobs) {
      const stored = storedByExternalId.get(incoming.externalId);

      if (!stored) {
        throw new Error('Job must exist before skill synchronization');
      }

      const existingSkills = stored.skills.map((skill) => skill.name);

      if (hasSkillSetChanged(existingSkills, incoming.skills)) {
        changed.push({
          jobId: stored.id,
          externalId: stored.externalId,
          skills: incoming.skills,
        });
      }
    }

    if (changed.length === 0) {
      return {
        changedExternalIds: [],
      };
    }

    const requiredSkillNames = [
      ...new Set(changed.flatMap((job) => job.skills)),
    ].sort();

    const skillIds = await this.resolveSkillIds(tx, requiredSkillNames);

    for (const job of changed) {
      const relations = job.skills.map((name) => {
        const id = skillIds.get(name);

        if (!id) {
          throw new Error('Skill dictionary resolution failed');
        }

        return { id };
      });

      await tx.job.update({
        where: {
          id: job.jobId,
        },

        data: {
          skills: {
            set: relations,
          },
        },
      });
    }

    return {
      changedExternalIds: changed.map((job) => job.externalId),
    };
  }

  /**
   * Resolve names in bounded batches and reread concurrent inserts before linking
   * jobs.
   */
  private async resolveSkillIds(
    tx: Prisma.TransactionClient,

    names: readonly string[],
  ): Promise<Map<string, string>> {
    const ids = new Map<string, string>();

    for (let offset = 0; offset < names.length; offset += SKILL_CHUNK_SIZE) {
      const chunk = names.slice(offset, offset + SKILL_CHUNK_SIZE);

      const existing = await tx.skill.findMany({
        where: {
          name: {
            in: chunk,
          },
        },

        select: {
          id: true,
          name: true,
        },
      });

      for (const skill of existing) {
        ids.set(skill.name, skill.id);
      }

      const missing = chunk.filter((name) => !ids.has(name));

      if (missing.length === 0) {
        continue;
      }

      await tx.skill.createMany({
        data: missing.map((name) => ({
          name,
        })),

        skipDuplicates: true,
      });

      const resolved = await tx.skill.findMany({
        where: {
          name: {
            in: missing,
          },
        },

        select: {
          id: true,
          name: true,
        },
      });

      for (const skill of resolved) {
        ids.set(skill.name, skill.id);
      }
    }

    if (ids.size !== names.length) {
      throw new Error('Incomplete skill dictionary resolution');
    }

    return ids;
  }
}
