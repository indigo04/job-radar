import { z } from 'zod';

import { JOBICO_CONFIG } from './jobico.config.js';

const requiredTextSchema = z.string().trim().min(1);

const optionalTextSchema = requiredTextSchema.optional();

const jobicoJobUrlSchema = z
  .string()
  .trim()
  .pipe(z.url())
  .refine(
    (value) => {
      try {
        const url = new URL(value);

        return (
          url.origin === JOBICO_CONFIG.baseUrl &&
          /^\/jobs\/[^/]+\/?$/.test(url.pathname) &&
          !url.username &&
          !url.password
        );
      } catch {
        return false;
      }
    },
    {
      message: 'Invalid Jobico vacancy URL',
    },
  );

/**
 * Require a Jobico vacancy URL and complete core fields while preserving optional
 * provider text.
 */
export const jobicoRawJobSchema = z.object({
  externalId: requiredTextSchema,

  title: requiredTextSchema,

  company: requiredTextSchema,

  url: jobicoJobUrlSchema,

  description: requiredTextSchema,

  publishedAt: z.iso.datetime({
    offset: true,
  }),

  employmentTypeText: optionalTextSchema,

  locationTypeText: optionalTextSchema,

  country: optionalTextSchema,

  city: optionalTextSchema,

  salaryText: optionalTextSchema,
});

/** Parsed XML posting before cross-source normalization. */
export type JobicoRawJob = z.infer<typeof jobicoRawJobSchema>;
