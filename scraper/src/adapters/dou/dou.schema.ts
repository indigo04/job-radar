import { z } from 'zod';

/** Validate the card identity, company, display fields and promotion flag. */
export const douListJobSchema = z.object({
  externalId: z.string().regex(/^\d+$/),

  title: z.string().trim().min(1),

  company: z.string().trim().min(1),

  companyLogo: z.url().optional(),

  url: z.url(),

  location: z.string().optional(),

  salaryText: z.string().optional(),

  shortDescription: z.string().optional(),

  dateText: z.string().optional(),

  isHot: z.boolean().default(false),
});

/** Require a vacancy ID, URL and nonempty feed description. */
export const douRssJobSchema = z.object({
  externalId: z.string().regex(/^\d+$/),

  url: z.url(),

  description: z.string().trim().min(1),

  publishedAt: z.iso.datetime().optional(),
});

/** Validate joined DOU vacancies and initialize missing discovery lists. */
export const douRawJobSchema = douListJobSchema.extend({
  description: z.string().trim().min(1),

  publishedAt: z.iso.datetime().optional(),

  searchCategories: z.array(z.string()).default([]),

  searchKeywords: z.array(z.string()).default([]),

  experienceRanges: z.array(z.string()).default([]),
});

/** Validated fields available on a DOU search card. */
export type DouListJob = z.infer<typeof douListJobSchema>;

/** Feed fields matched to a search card by external ID. */
export type DouRssJob = z.infer<typeof douRssJobSchema>;

/** Joined vacancy with all matching categories, keywords and experience bands. */
export type DouRawJob = z.infer<typeof douRawJobSchema>;
