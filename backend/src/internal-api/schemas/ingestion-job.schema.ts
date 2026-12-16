import { z } from 'zod';

import {
  JobSource,
  JobCategory,
  Seniority,
  WorkFormat,
  EmploymentType,
  EnglishLevel,
  Currency,
} from '../../generated/prisma/client.js';

import { INGESTION_LIMITS as LIMITS } from './ingestion.limits.js';

/** Bound text length and reject NUL or unpaired UTF-16 surrogates before persistence. */
function safeText(maxLength: number) {
  return z
    .string()
    .max(maxLength)
    .refine(
      (value) => !value.includes('\0') && !/\p{Surrogate}/u.test(value),
      'Text contains invalid Unicode characters',
    );
}

/** Require nonempty, already trimmed text that fits the storage limit. */
function requiredText(maxLength: number) {
  return safeText(maxLength).refine(
    (value) => value.length > 0 && value === value.trim(),
    'Expected non-empty trimmed text',
  );
}

// Check raw input first because URL parsing trims and strips line breaks and tabs.
const httpUrlSchema = safeText(LIMITS.urlLength)
  .refine((value) => value === value.trim() && !/[\t\r\n]/u.test(value))
  .pipe(z.url())
  .refine((value) => {
    try {
      const url = new URL(value);
      return (
        ['http:', 'https:'].includes(url.protocol) &&
        !url.username &&
        !url.password
      );
    } catch {
      return false;
    }
  }, 'Expected an HTTP or HTTPS URL without credentials');

const salarySchema = z
  .number()
  .nonnegative()
  .max(LIMITS.maxSalary)
  .refine(
    (value) => /^\d+(?:\.\d{1,2})?$/u.test(String(value)),
    'Salary must have at most two decimal places',
  );

/**
 * Validate one normalized job, including URL safety, salary bounds and unique
 * skills.
 */
export const ingestionJobSchema = z
  .strictObject({
    source: z.enum(JobSource),

    externalId: requiredText(LIMITS.externalIdLength),

    title: requiredText(LIMITS.titleLength),

    company: requiredText(LIMITS.companyLength),

    companyLogo: httpUrlSchema.optional(),

    description: requiredText(LIMITS.descriptionLength),

    url: httpUrlSchema,

    category: z.enum(JobCategory),

    seniority: z.enum(Seniority),

    workFormat: z.enum(WorkFormat),

    employmentType: z.enum(EmploymentType),

    englishLevel: z.enum(EnglishLevel),

    location: safeText(LIMITS.locationLength).optional(),

    experienceYears: z.number().nonnegative().optional(),

    salaryMin: salarySchema.optional(),

    salaryMax: salarySchema.optional(),

    currency: z.enum(Currency).optional(),

    skills: z.array(requiredText(LIMITS.skillLength)).max(LIMITS.maxSkills),

    publishedAt: z.iso.datetime({ offset: true }).optional(),
  })
  .superRefine((job, ctx) => {
    if (
      job.salaryMin !== undefined &&
      job.salaryMax !== undefined &&
      job.salaryMin > job.salaryMax
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['salaryMin'],
        message: 'salaryMin must not exceed salaryMax',
      });
    }

    if (new Set(job.skills).size !== job.skills.length) {
      ctx.addIssue({
        code: 'custom',
        path: ['skills'],
        message: 'Duplicate skills are not allowed',
      });
    }
  });

/** Validated vacancy payload accepted by the persistence layer. */
export type IngestionJob = z.infer<typeof ingestionJobSchema>;
