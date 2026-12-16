import { Prisma } from '../../generated/prisma/client.js';

import type { IngestionJob } from '../schemas/ingestion-job.schema.js';

/**
 * Convert optional scalars to database nulls, preserving zero values and decimal
 * precision.
 */
export function mapJobSnapshot(job: IngestionJob) {
  return {
    title: job.title,
    company: job.company,
    companyLogo: job.companyLogo ?? null,

    description: job.description,
    url: job.url,

    category: job.category,
    seniority: job.seniority,
    workFormat: job.workFormat,
    employmentType: job.employmentType,
    englishLevel: job.englishLevel,

    location: job.location ?? null,

    experienceYears: job.experienceYears ?? null,

    salaryMin:
      job.salaryMin === undefined
        ? null
        : new Prisma.Decimal(job.salaryMin.toString()),

    salaryMax:
      job.salaryMax === undefined
        ? null
        : new Prisma.Decimal(job.salaryMax.toString()),

    currency: job.currency ?? null,

    publishedAt:
      job.publishedAt === undefined ? null : new Date(job.publishedAt),
  };
}

/**
 * Comparable vacancy fields independent of observation timestamps and skill
 * relations.
 */
export type JobSnapshot = ReturnType<typeof mapJobSnapshot>;

/** Compare decimals by magnitude and dates by epoch time rather than object identity. */
function areValuesEqual(left: unknown, right: unknown): boolean {
  if (left instanceof Prisma.Decimal && right instanceof Prisma.Decimal) {
    return left.equals(right);
  }

  if (left instanceof Date && right instanceof Date) {
    return left.getTime() === right.getTime();
  }

  return left === right;
}

/** Report whether any incoming scalar differs from the stored snapshot. */
export function hasJobSnapshotChanged(
  existing: JobSnapshot,
  incoming: JobSnapshot,
): boolean {
  const keys = Object.keys(incoming) as (keyof JobSnapshot)[];

  return keys.some((key) => !areValuesEqual(existing[key], incoming[key]));
}
