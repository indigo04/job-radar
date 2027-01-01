import {
  publicationRequest,
  publicationTargets,
  publicationReport,
  publicationReceipt,
} from '../internal-api/schemas/publication-check.schema.js';
import { applyDecorators } from '@nestjs/common';
import {
  ApiOperation,
  ApiResponse,
  ApiSecurity,
  ApiTags,
} from '@nestjs/swagger';
import { z } from 'zod';
import { JobSource } from '../generated/prisma/enums.js';
import {
  acquireScrapeRunSchema,
  heartbeatScrapeRunSchema,
  completeScrapeRunSchema,
} from '../internal-api/schemas/scrape-run.schema.js';
import { sourceExecutionCountsSchema } from '../internal-api/schemas/source-execution.schema.js';
import { body, failure, identifier, ok, ref, schema } from './common.js';

const time = z.iso.datetime();
const count = z.int().nonnegative();
const attempt = {
  runId: z.uuid(),
  requestId: z.uuid(),
  source: z.enum(JobSource),
  startedAt: time,
  replayed: z.boolean(),
};
const renewal = {
  runId: z.uuid(),
  leaseExpiresAt: time,
  heartbeatIntervalSeconds: z.int().positive(),
};

export const ingestionSchemas = {
  PublicationRequest: schema(publicationRequest),
  PublicationTargets: schema(publicationTargets),
  PublicationReport: schema(publicationReport),
  PublicationReceipt: schema(publicationReceipt),
  InternalHealth: schema(z.strictObject({ status: z.literal('ok') })),
  SourceRegistry: schema(
    z.strictObject({
      sources: z.array(
        z.strictObject({
          name: z.enum(JobSource),
          baseUrl: z.url(),
          isEnabled: z.boolean(),
          lastAttemptAt: time.nullable(),
          lastSuccessAt: time.nullable(),
        }),
      ),
    }),
  ),
  AcquireRequest: schema(acquireScrapeRunSchema),
  HeartbeatRequest: schema(heartbeatScrapeRunSchema),
  CompleteRequest: schema(completeScrapeRunSchema),
  Lease: schema(
    z.strictObject({
      ...attempt,
      ...renewal,
      recentExternalIds: z
        .array(z.string().min(1))
        .max(5000)
        .optional()
        .describe(
          'Scheduled Robota.ua and Web3.career runs can skip detail requests for these active IDs observed within six hours.',
        ),
    }),
  ),
  Renewal: schema(z.strictObject(renewal)),
  Receipt: schema(
    z.strictObject({
      ...attempt,
      status: z.enum(['SUCCESS', 'PARTIAL', 'FAILED']),
      finishedAt: time,
      durationMs: count,
      counts: sourceExecutionCountsSchema,
      persistence: z.strictObject({
        jobsFound: count,
        jobsCreated: count,
        jobsUpdated: count,
        jobsSkipped: count,
      }),
    }),
  ),
};

export const internal = applyDecorators(
  ApiTags('Scraper'),
  ApiSecurity('IngestionKey'),
  failure(401, 'Missing or invalid internal API key.'),
);
export const health = applyDecorators(
  ApiOperation({ summary: 'Check internal routing and authentication' }),
  ok('InternalHealth', 'Authenticated.'),
);
export const sources = applyDecorators(
  ApiOperation({
    summary:
      'List sources including disabled providers and freshness timestamps',
  }),
  ok('SourceRegistry', 'Only successful collections advance lastSuccessAt.'),
);
export const duePublications = applyDecorators(
  ApiOperation({
    summary:
      'Find up to three active listings absent for six hours and unchecked for a day',
  }),
  body('PublicationRequest', 'Use after a successful scheduled import.'),
  ok(
    'PublicationTargets',
    'Visit the original pages independently of the feed.',
  ),
  failure(400, 'Invalid source.', 'ValidationError'),
);
export const reportPublications = applyDecorators(
  ApiOperation({
    summary:
      'Record original page evidence and hide explicitly closed listings',
  }),
  body(
    'PublicationReport',
    'Echo each snapshot with the inspection result. Use UNKNOWN for ambiguous or unavailable pages.',
  ),
  ok(
    'PublicationReceipt',
    'Count of applied results. Stale and duplicate checks are ignored.',
  ),
  failure(400, 'Invalid publication evidence.', 'ValidationError'),
);
const leaseErrors = applyDecorators(
  ApiResponse({
    status: 400,
    description:
      'Malformed JSON, invalid UUID or invalid payload. Validation errors include up to 20 issue paths.',
    schema: { oneOf: [ref('ValidationError'), ref('HttpError')] },
  }),
  failure(503, 'DATABASE_CLOCK_CONFLICT', 'LeaseError'),
);
const runErrors = applyDecorators(
  leaseErrors,
  identifier('Scrape run'),
  failure(403, 'LEASE_TOKEN_INVALID', 'LeaseError'),
  failure(404, 'SCRAPE_RUN_NOT_FOUND', 'LeaseError'),
);
const conflicts = 'SOURCE_DISABLED, LEASE_INACTIVE, LEASE_EXPIRED';
export const acquire = applyDecorators(
  ApiOperation({ summary: 'Acquire an exclusive lease for one provider' }),
  body(
    'AcquireRequest',
    'Generate a request UUID and a random 32-byte lowercase hex token. Retry with the same pair.',
  ),
  ok('Lease', 'New or replayed active lease.'),
  leaseErrors,
  failure(404, 'SOURCE_NOT_FOUND', 'LeaseError'),
  failure(
    409,
    'SOURCE_DISABLED, SOURCE_ALREADY_RUNNING, ACQUIRE_REQUEST_CONFLICT, ACQUIRE_REQUEST_INACTIVE',
    'LeaseError',
  ),
);
export const heartbeat = applyDecorators(
  ApiOperation({ summary: 'Renew an active scrape lease' }),
  runErrors,
  body(
    'HeartbeatRequest',
    'Use the token from acquisition before the lease expires.',
  ),
  ok('Renewal', 'New expiry and heartbeat interval.'),
  failure(409, conflicts, 'LeaseError'),
);
export const complete = applyDecorators(
  ApiOperation({
    summary: 'Commit one terminal provider result',
    description:
      'Use the original token and retry the identical result after an ambiguous reply. Replays return the original totals without duplicating writes, metrics or alerts.',
  }),
  runErrors,
  body(
    'CompleteRequest',
    'Jobs must belong to the source and have unique external IDs. Use trimmed text, credential-free HTTP(S) links, distinct skills and ordered salary bounds with at most two decimal places. When fetched is known it equals normalized + rejected + duplicates. Partial results require both valid and rejected jobs. Never submit locally skipped runs.',
  ),
  ok('Receipt', 'Committed timing, job counters and persistence totals.'),
  failure(
    409,
    conflicts + ', COMPLETION_CONFLICT, COMPLETION_SOURCE_MISMATCH',
    'LeaseError',
  ),
);
