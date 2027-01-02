import { systemSchema } from './system-health.js';
import { z } from 'zod';
import {
  JobSource,
  ScrapeStatus,
  ScrapeTrigger,
} from '../generated/prisma/client.js';
import { issueCodeSchema } from '../internal-api/schemas/source-execution.schema.js';

/** Bound the history per enabled source, independently of other sources' activity. */
export const historyLimit = 10;
export const healthCode = issueCodeSchema.or(
  z.enum(['LEASE_EXPIRED', 'SOURCE_DISABLED']),
);
const count = z.int().nonnegative();

/** Public-to-owner projection. Never include a provider message, request or credential. */
export const sourcesSchema = z.array(
  z.strictObject({
    name: z.enum(JobSource),
    lastSuccessAt: z.iso.datetime().nullable(),
    runs: z
      .array(
        z.strictObject({
          trigger: z.enum(ScrapeTrigger),
          status: z.enum(ScrapeStatus),
          startedAt: z.iso.datetime(),
          finishedAt: z.iso.datetime().nullable(),
          jobsNormalized: count,
          jobsCreated: count,
          jobsRejected: count,
          code: healthCode.nullable(),
          httpStatus: z.int().min(100).max(599).nullable(),
        }),
      )
      .max(historyLimit),
  }),
);

export const sourceHealthSchema = z.strictObject({
  sources: sourcesSchema,
  system: systemSchema,
});
