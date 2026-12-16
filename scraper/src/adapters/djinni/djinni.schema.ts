import { z } from 'zod';

/** Validate the structured portion of a Djinni posting before reading card metadata. */
export const djinniJobPostingSchema = z.object({
  '@type': z.literal('JobPosting'),

  identifier: z.number().int().positive(),

  title: z.string().trim().min(1),
  description: z.string().trim().min(1),
  url: z.string().url(),

  category: z.string().optional(),
  industry: z.string().optional(),

  datePosted: z.string().optional(),
  validThrough: z.string().optional(),

  employmentType: z.string().optional(),
  jobLocationType: z.string().optional(),

  hiringOrganization: z.object({
    name: z.string().trim().min(1),
    sameAs: z.string().optional(),
  }),

  experienceRequirements: z
    .object({
      monthsOfExperience: z.number().nonnegative(),
    })
    .optional(),

  baseSalary: z
    .object({
      currency: z.string(),
      value: z.object({
        minValue: z.number().nonnegative().optional(),
        maxValue: z.number().nonnegative().optional(),
        unitText: z.string().optional(),
      }),
    })
    .optional(),
});

/** Parsed JSON-LD vacancy with optional salary and experience requirements. */
export type DjinniJobPosting = z.infer<typeof djinniJobPostingSchema>;

/** Structured posting enriched with location, language and work-format hints. */
export type DjinniRawJob = DjinniJobPosting & {
  location?: string;
  englishText?: string;
  workFormatText?: string;
};
