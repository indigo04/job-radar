import { z } from 'zod';

import { JobSource, ScrapeTrigger } from '../../generated/prisma/client.js';

import { sourceExecutionSchema } from './source-execution.schema.js';

/** Require a UUID for the run identifier in internal routes. */
export const scrapeRunIdSchema = z.uuid();

/** Validate the lowercase hexadecimal secret presented by a lease owner. */
export const leaseTokenSchema = z
  .string()
  .regex(/^[a-f0-9]{64}$/u, 'Expected a 256-bit hexadecimal lease token');

/** Bind the idempotency key, trigger and requested source to a lease token. */
export const acquireScrapeRunSchema = z.strictObject({
  requestId: z.uuid(),

  source: z.enum(JobSource),

  trigger: z.enum(ScrapeTrigger),

  leaseToken: leaseTokenSchema,
});

/** Accept only the current owner's lease token for renewal. */
export const heartbeatScrapeRunSchema = z.strictObject({
  leaseToken: leaseTokenSchema,
});

/** Validate the lease token and complete source result together. */
export const completeScrapeRunSchema = z.strictObject({
  leaseToken: leaseTokenSchema,

  result: sourceExecutionSchema,
});

/** Source, trigger, client request ID and token for an acquisition attempt. */
export type AcquireScrapeRunInput = z.infer<typeof acquireScrapeRunSchema>;

/** Proof of ownership sent when extending a running lease. */
export type HeartbeatScrapeRunInput = z.infer<typeof heartbeatScrapeRunSchema>;

/** Lease credentials paired with a terminal execution payload. */
export type CompleteScrapeRunInput = z.infer<typeof completeScrapeRunSchema>;
