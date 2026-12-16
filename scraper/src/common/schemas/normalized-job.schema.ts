import { z } from 'zod';

import {
  JobSource,
  JobCategory,
  Seniority,
  WorkFormat,
  EmploymentType,
  EnglishLevel,
  Currency,
} from '../enums/job.enums.js';

/**
 * Validate cross-source fields, default missing classifications and check salary
 * ordering.
 */
export const normalizedJobSchema = z
  .object({
    source: z.enum(JobSource),

    externalId: z.string().trim().min(1),

    title: z.string().trim().min(1),
    company: z.string().trim().min(1),
    companyLogo: z.url().optional(),

    description: z.string().trim().min(1),
    url: z.url(),

    category: z.enum(JobCategory).default(JobCategory.OTHER),

    seniority: z.enum(Seniority).default(Seniority.UNKNOWN),

    workFormat: z.enum(WorkFormat).default(WorkFormat.UNKNOWN),

    employmentType: z.enum(EmploymentType).default(EmploymentType.UNKNOWN),

    englishLevel: z.enum(EnglishLevel).default(EnglishLevel.UNKNOWN),

    location: z.string().optional(),

    experienceYears: z.number().nonnegative().optional(),

    salaryMin: z.number().nonnegative().optional(),
    salaryMax: z.number().nonnegative().optional(),

    currency: z.enum(Currency).optional(),

    skills: z.array(z.string().trim().min(1)).default([]),

    publishedAt: z.iso.datetime({ offset: true }).optional(),
  })
  .refine(
    (job) =>
      job.salaryMin === undefined ||
      job.salaryMax === undefined ||
      job.salaryMin <= job.salaryMax,
    {
      message: 'salaryMin must not exceed salaryMax',
      path: ['salaryMin'],
    },
  );

/**
 * Common vacancy fields after normalization, with unavailable optional values
 * omitted.
 */
export type NormalizedJob = z.infer<typeof normalizedJobSchema>;
