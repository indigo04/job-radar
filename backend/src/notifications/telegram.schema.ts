import { z } from 'zod';

/** Require the exact failed attempt seen by the owner and explicit confirmation of a missing message. */
export const retryTelegramSchema = z.strictObject({
  id: z.uuid(),
  updatedAt: z.iso.datetime(),
  confirmedMissing: z.literal(true),
});
/** Limit browser results to delivery metadata. Keep recipient details and message bodies private. */
export const receiptsSchema = z
  .array(
    z.strictObject({
      id: z.uuid(),
      title: z.string(),
      company: z.string(),
      status: z.enum(['SENT', 'FAILED', 'PENDING', 'PROCESSING']),
      attempts: z.number().int(),
      createdAt: z.iso.datetime(),
      updatedAt: z.iso.datetime(),
      reason: z.string().nullable(),
      retried: z.boolean(),
    }),
  )
  .max(20);
