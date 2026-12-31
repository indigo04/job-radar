import { z } from 'zod';

/** Snapshot fields tie evidence to a single posting and version. */
export const publicationRequest = z.strictObject({
  source: z.enum([
    'DJINNI',
    'DOU',
    'ROBOTA_UA',
    'JOBICO',
    'ASHBY_WEB3',
    'LEVER_WEB3',
    'CAREERS',
    'WEB3_CAREER',
    'FIND_WEB3',
  ]),
});
const target = z.strictObject({
  id: z.uuid(),
  externalId: z.string().min(1),
  url: z.url(),
  title: z.string().min(1),
  lastSeenAt: z.iso.datetime(),
  statusCheckedAt: z.iso.datetime().nullable(),
});
export const publicationTargets = z.strictObject({
  targets: z.array(target).max(3),
});
export const publicationReport = publicationRequest.extend({
  checks: z
    .array(target.extend({ result: z.enum(['LISTED', 'CLOSED', 'UNKNOWN']) }))
    .min(1)
    .max(3),
});
export const publicationReceipt = z.strictObject({
  applied: z.int().min(0).max(3),
});
export type PublicationSource = z.infer<typeof publicationRequest>['source'];
export type PublicationReport = z.infer<typeof publicationReport>;
