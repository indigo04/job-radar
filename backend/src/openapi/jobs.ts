import { applyDecorators } from '@nestjs/common';
import { ApiOperation, ApiQuery, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import {
  Currency,
  EmploymentType,
  EnglishLevel,
  JobCategory,
  JobSource,
  Seniority,
  WorkFormat,
} from '../generated/prisma/enums.js';
import { levels, proficiencyLevels } from '../matching/profile.js';
import { failure, identifier, ok, schema } from './common.js';

const score = z.int().min(0).max(100);
const text = z.string();
const time = z.iso.datetime();
const criterion = z.strictObject({
  weight: z.number(),
  assessed: z.boolean(),
  points: z.number(),
});
const proficiency = z.enum(proficiencyLevels).nullable();

/** Stored match evidence is versioned separately from the public route. */
const evidence = z.object({
  version: z.int(),
  exclusionReason: text.nullable().optional(),
  role: text,
  locationPolicy: text.nullable(),
  locationReason: text.nullable(),
  criteria: z.strictObject({
    skills: criterion,
    experience: criterion,
    role: criterion,
    work: criterion,
    english: criterion,
    salary: criterion,
  }),
  skills: z.array(
    z.object({
      skill: text,
      priority: z.enum(['required', 'listed', 'preferred']),
      requiredLevel: proficiency,
      weight: z.number(),
      matched: z.boolean(),
      level: proficiency,
      fit: z.number(),
    }),
  ),
  experienceMonths: z.int().nullable(),
  requiredYears: z.number().nullable(),
  seniority: text.nullable(),
  jobLevels: z.array(text),
  directions: z.array(text),
  formats: z.array(text),
  location: text.nullable(),
  englishRequired: z.enum(EnglishLevel),
  englishProfile: z.enum(levels).nullable(),
  acceptedFormats: z.array(text),
  salaryReason: text,
  tracks: z.array(z.strictObject({ role: text, score })),
});

// Prisma serializes Decimal amounts as strings, including whole currency units.
const amount = z
  .string()
  .regex(/^\d+(?:\.\d{1,2})?$/u)
  .nullable();
const summary = z.strictObject({
  id: z.uuid(),
  title: text,
  company: text,
  companyLogo: text.nullable(),
  category: z.enum(JobCategory),
  seniority: z.enum(Seniority),
  location: text.nullable(),
  workFormat: z.enum(WorkFormat),
  salaryMin: amount,
  salaryMax: amount,
  currency: z.enum(Currency).nullable(),
  source: z.strictObject({ name: z.enum(JobSource) }),
  closedAt: time
    .nullable()
    .describe(
      'When JobRadar confirmed closure of this posting. Null while active.',
    ),
  activityAt: time
    .nullable()
    .describe(
      'Latest publication or discovery across grouped listings. Null for a single listing.',
    ),
  publications: z
    .array(
      z.strictObject({
        id: z.uuid(),
        name: z.enum(JobSource),
        url: z.url(),
        opened: z
          .boolean()
          .optional()
          .describe(
            'Owner session only. Records a source click, never an application.',
          ),
        publishedAt: time.nullable(),
        firstSeenAt: time,
      }),
    )
    .describe(
      'List items include matching postings in the requested view. Detail includes only active application links and can be empty.',
    ),
  publishedAt: time.nullable(),
  firstSeenAt: time,
  matchScore: score.nullable(),
  skills: z.array(z.strictObject({ name: text })),
});

export const jobSchemas = {
  VacancyPage: schema(
    z.strictObject({
      total: z.int().nonnegative(),
      items: z.array(summary),
      page: z.int().positive(),
      pageSize: z.int().positive(),
      hasNext: z.boolean(),
    }),
  ),
  Vacancy: schema(
    summary.extend({
      history: z
        .array(
          z.strictObject({
            jobId: z.uuid(),
            name: z.enum(JobSource),
            kind: z.enum(['FIRST_SEEN', 'CLOSED', 'REOPENED', 'REPUBLISHED']),
            observedAt: time,
            previousPublishedAt: time.nullable(),
            publishedAt: time.nullable(),
          }),
        )
        .describe(
          'Observed transitions for related postings, most recent first. Published dates are recorded for renewals.',
        ),
      description: text,
      url: z.url(),
      externalId: text,
      employmentType: z.enum(EmploymentType),
      englishLevel: z.enum(EnglishLevel),
      experienceYears: z.number().nullable(),
      lastSeenAt: time,
      matchDetails: evidence.nullable(),
    }),
  ),
};

export const vacancies = applyDecorators(
  ApiTags('Vacancies'),
  ApiSecurity('OwnerSession'),
  ApiSecurity('SecureOwnerSession'),
  ApiSecurity('ReadKey'),
  failure(
    401,
    'A valid owner session or server read key is required. An Authorization header takes precedence.',
  ),
  failure(503, 'Owner authentication is unavailable.'),
);

/** Derive the parsed query types, numeric bounds and defaults from the controller schema. */
export function listVacancies(query: z.ZodObject) {
  const fields = schema(query, 'output').properties!;
  return applyDecorators(
    ApiOperation({
      summary: 'Search active or archived vacancies',
      description:
        'Defaults to newest active listings. Use sort=score for best match. Use view=archive for confirmed closures, newest closure first by default. Excludes explicit occupation, primary stack and experience mismatches before pagination. Case-insensitive literal search over title, company, description and skills. Filters combine with AND. One publication must satisfy all filters. Related publications share one item before pagination, with the newest matching posting as representative. Score ties use latest activity, first observation and ID. Unscored jobs are included unless minScore is supplied.',
    }),
    ...Object.entries(fields).map(([name, field]) =>
      ApiQuery({ name, required: false, schema: field }),
    ),
    ok('VacancyPage', 'Matching page and total count before pagination.'),
    failure(
      400,
      'Unknown filter, unsupported value or out-of-range pagination.',
    ),
  );
}

export const vacancy = applyDecorators(
  ApiOperation({
    summary: 'Get an active or archived posting and its publication history',
  }),
  identifier('Vacancy'),
  ok(
    'Vacancy',
    'Requested posting, related application links and optional assessment.',
  ),
  failure(400, 'Invalid vacancy UUID.'),
  failure(
    404,
    'Vacancy is missing, hidden without a confirmed closure or outside the development feed.',
  ),
);
