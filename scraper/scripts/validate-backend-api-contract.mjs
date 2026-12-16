// Compare scraper and backend schemas using both compiled applications.
import assert from 'node:assert/strict';
import fs from 'node:fs';

import * as scraperEnums from '../dist/common/enums/job.enums.js';
import * as backendEnums from '../../backend/dist/generated/prisma/enums.js';
import {
  checkBackendErrors,
  checkClientExchange,
} from './backend-api-contract-fixture.mjs';
import { BACKEND_API_LIMITS } from '../dist/backend-api/backend-api.limits.js';

import {
  scrapeRunIdSchema,
  acquireScrapeRunSchema,
  heartbeatScrapeRunSchema,
  completeScrapeRunSchema,
} from '../dist/backend-api/backend-api.schemas.js';

import { INGESTION_LIMITS } from '../../backend/dist/internal-api/schemas/ingestion.limits.js';

import {
  scrapeRunIdSchema as backendRunIdSchema,
  acquireScrapeRunSchema as backendAcquireSchema,
  heartbeatScrapeRunSchema as backendHeartbeatSchema,
  completeScrapeRunSchema as backendCompleteSchema,
} from '../../backend/dist/internal-api/schemas/scrape-run.schema.js';

import { hashCompletionResult } from '../../backend/dist/internal-api/ingestion/completion-hash.js';

const BASELINE = 'diagnostics/jobico-final-baseline';

const LEASE_TOKEN = 'a'.repeat(64);

const REQUEST_ID = '550e8400-e29b-41d4-a716-446655440001';

const EXPECTED = {
  DJINNI: {
    jobs: 60,
    hashPrefix: '7ea74490c0fc7447',
  },

  DOU: {
    jobs: 21,
    hashPrefix: '709dd90ee4db7abd',
  },

  JOBICO: {
    jobs: 494,
    hashPrefix: 'f6f8cf94eee750cd',
  },
};

// ================================================
// Compare ingestion limits.
// ================================================

assert.deepStrictEqual(BACKEND_API_LIMITS, INGESTION_LIMITS);
for (const [key, values] of Object.entries(scraperEnums)) {
  assert.deepStrictEqual(values, backendEnums[key], key);
}
console.log('[PASS] Limits and vacancy enums match');

/** Check both the intended verdict and the exact value that survives each parser. */
function compare(name, scraperSchema, backendSchema, input, accepted) {
  const scraper = scraperSchema.safeParse(input);
  const backend = backendSchema.safeParse(input);
  assert.equal(
    scraper.success,
    accepted,
    'Unexpected scraper verdict for ' + name,
  );
  assert.equal(
    backend.success,
    accepted,
    'Unexpected backend verdict for ' + name,
  );
  if (accepted) {
    assert.deepStrictEqual(scraper.data, backend.data, name);
    assert.deepStrictEqual(
      scraper.data,
      input,
      'Payload rewritten for ' + name,
    );
  }
}

const acquisition = {
  requestId: REQUEST_ID,
  source: 'DOU',
  trigger: 'MANUAL',
  leaseToken: LEASE_TOKEN,
};
for (const source of Object.values(backendEnums.JobSource)) {
  for (const trigger of Object.values(backendEnums.ScrapeTrigger)) {
    compare(
      source + ' ' + trigger,
      acquireScrapeRunSchema,
      backendAcquireSchema,
      { ...acquisition, source, trigger },
      true,
    );
  }
}
for (const patch of [
  { requestId: 'not-a-uuid' },
  { source: 'UNKNOWN' },
  { trigger: 'CRON' },
  { unexpected: true },
]) {
  compare(
    'invalid ' + Object.keys(patch)[0],
    acquireScrapeRunSchema,
    backendAcquireSchema,
    { ...acquisition, ...patch },
    false,
  );
}
for (const [leaseToken, valid] of [
  [LEASE_TOKEN, true],
  [LEASE_TOKEN.slice(1), false],
  [LEASE_TOKEN + 'a', false],
  [LEASE_TOKEN.toUpperCase(), false],
  ['g'.repeat(64), false],
]) {
  compare(
    'acquire token',
    acquireScrapeRunSchema,
    backendAcquireSchema,
    { ...acquisition, leaseToken },
    valid,
  );
  compare(
    'heartbeat token',
    heartbeatScrapeRunSchema,
    backendHeartbeatSchema,
    { leaseToken },
    valid,
  );
}
compare(
  'heartbeat extra key',
  heartbeatScrapeRunSchema,
  backendHeartbeatSchema,
  { leaseToken: LEASE_TOKEN, source: 'DOU' },
  false,
);
for (const [id, valid] of [
  [REQUEST_ID, true],
  ['../acquire', false],
  ['', false],
  [REQUEST_ID + '?query', false],
]) {
  compare('run ID', scrapeRunIdSchema, backendRunIdSchema, id, valid);
}
const errorCodes = checkBackendErrors();
console.log('[PASS] Acquire, heartbeat, run IDs and backend error codes match');

// Compare all baseline vacancies.
// ================================================

const results = [];
const uniqueSkills = new Set();

let totalJobs = 0;
let relations = 0;

let djinniPayload;

for (const [source, expected] of Object.entries(EXPECTED)) {
  const jobs = JSON.parse(
    fs.readFileSync(
      `${BASELINE}/${source.toLowerCase()}-normalized.json`,
      'utf8',
    ),
  );

  assert.equal(jobs.length, expected.jobs);

  const payload = {
    leaseToken: LEASE_TOKEN,

    result: {
      source,

      status: 'SUCCESS',

      startedAt: '2026-12-08T12:00:00.000Z',
      finishedAt: '2026-12-08T12:00:01.000Z',

      durationMs: 1000,

      counts: {
        fetched: jobs.length,
        normalized: jobs.length,
        rejected: 0,
        duplicates: 0,
      },

      jobs,
      issues: [],
    },
  };

  const scraperPayload = completeScrapeRunSchema.parse(payload);

  const backendPayload = backendCompleteSchema.parse(payload);

  assert.deepStrictEqual(
    scraperPayload,
    payload,
    `${source}: Scraper schema modified payload`,
  );

  assert.deepStrictEqual(
    scraperPayload,
    backendPayload,
    `${source}: Scraper and Backend schemas differ`,
  );

  const hash = hashCompletionResult(scraperPayload.result);

  assert.equal(hash, hashCompletionResult(backendPayload.result));

  assert.ok(
    hash.startsWith(expected.hashPrefix),

    `${source}: baseline hash changed`,
  );

  const payloadBytes = Buffer.byteLength(
    JSON.stringify(scraperPayload),
    'utf8',
  );

  assert.ok(payloadBytes <= BACKEND_API_LIMITS.bodyBytes);

  await checkClientExchange(payload);
  totalJobs += jobs.length;

  for (const job of jobs) {
    for (const skill of job.skills) {
      uniqueSkills.add(skill);
      relations++;
    }
  }

  if (source === 'DJINNI') {
    djinniPayload = payload;
  }

  results.push({
    source,
    jobs: jobs.length,
    payloadBytes,
    hash: hash.slice(0, 16) + '...',
    status: 'PASSED',
  });
}

assert.equal(totalJobs, 575);
assert.equal(uniqueSkills.size, 142);
assert.equal(relations, 1152);

console.table(results);

console.log('[PASS] All 575 baseline payloads match Backend');

// ================================================
// Compare edge cases.
// ================================================

assert.ok(djinniPayload);

const originalJob = djinniPayload.result.jobs[0];

const singleJobPayload = {
  ...djinniPayload,

  result: {
    ...djinniPayload.result,

    counts: {
      fetched: 1,
      normalized: 1,
      rejected: 0,
      duplicates: 0,
    },

    jobs: [originalJob],
  },
};

/** Replace a fixture vacancy to exercise client and server contract boundaries. */
function replaceJob(overrides) {
  return {
    ...singleJobPayload,

    result: {
      ...singleJobPayload.result,

      jobs: [
        {
          ...originalJob,
          ...overrides,
        },
      ],
    },
  };
}

const edgeCases = [
  [
    'Valid zero salary',
    replaceJob({
      salaryMin: 0,
      salaryMax: 0,
    }),
    true,
  ],
  [
    'Valid decimal salary',
    replaceJob({
      salaryMin: 1000.25,
      salaryMax: 1500.75,
    }),
    true,
  ],
  [
    'Untrimmed title',
    replaceJob({
      title: ' Junior Developer ',
    }),
    false,
  ],
  [
    'Missing required enum',
    replaceJob({
      seniority: undefined,
    }),
    false,
  ],
  [
    'Unknown field',
    replaceJob({
      unexpectedField: true,
    }),
    false,
  ],
  [
    'Duplicate skills',
    replaceJob({
      skills: ['React', 'React'],
    }),
    false,
  ],
  [
    'Invalid salary precision',
    replaceJob({
      salaryMin: 1000.123,
      salaryMax: 1500,
    }),
    false,
  ],
  [
    'Non-HTTP job URL',
    replaceJob({
      url: 'ftp://example.com/jobs/123',
    }),
    false,
  ],
  [
    'URL with credentials',
    replaceJob({
      url: 'https://user:password@example.com/job',
    }),
    false,
  ],
  [
    'Invalid text character',
    replaceJob({
      description: 'Invalid\u0000description',
    }),
    false,
  ],
  [
    'Excessive title length',
    replaceJob({
      title: 'x'.repeat(BACKEND_API_LIMITS.titleLength + 1),
    }),
    false,
  ],
  [
    'SKIPPED execution',
    {
      ...singleJobPayload,

      result: {
        ...singleJobPayload.result,
        status: 'SKIPPED',
      },
    },
    false,
  ],
  [
    'Invalid duration',
    {
      ...singleJobPayload,

      result: {
        ...singleJobPayload.result,
        durationMs: 0.5,
      },
    },
    false,
  ],
];

const rejection = {
  stage: 'VALIDATE',
  code: 'INVALID_NORMALIZED_JOB',
  rawIndex: 1,
  message: 'invalid',
};
const fetchIssue = {
  stage: 'FETCH',
  code: 'HTTP_RATE_LIMITED',
  httpStatus: 429,
  message: 'rate limited',
};

/** Build terminal outcomes from the same job and clock as the baseline. */
function outcome(status, fetched, jobs, issues, duplicates = 0) {
  return {
    leaseToken: LEASE_TOKEN,
    result: {
      ...singleJobPayload.result,
      status,
      jobs,
      issues,
      counts: {
        fetched,
        normalized: jobs.length,
        rejected: fetched === null ? 0 : issues.length,
        duplicates,
      },
    },
  };
}

const partial = outcome('PARTIAL', 3, [originalJob], [rejection], 1);
const failed = outcome('FAILED', null, [], [fetchIssue]);
const extraExchanges = [
  outcome('SUCCESS', 0, [], []),
  partial,
  failed,
  outcome('FAILED', 1, [], [{ ...rejection, rawIndex: 0 }]),
];
for (const payload of extraExchanges) {
  compare(
    payload.result.status,
    completeScrapeRunSchema,
    backendCompleteSchema,
    payload,
    true,
  );
  await checkClientExchange(payload);
}

edgeCases.push(
  ['URL with NUL', replaceJob({ url: 'https://example.org/a\0b' }), false],
  [
    'Invalid logo Unicode',
    replaceJob({ companyLogo: 'https://example.org/\ud800' }),
    false,
  ],
  [
    'URL with outer spaces',
    replaceJob({ url: ' https://example.org/ ' }),
    false,
  ],
  [
    'Line break in logo',
    replaceJob({ companyLogo: 'https://example.org/a\nb' }),
    false,
  ],
  [
    'Valid Unicode URL',
    replaceJob({ url: 'https://example.org/робота/🚀' }),
    true,
  ],
  [
    'Maximum title',
    replaceJob({ title: 'x'.repeat(BACKEND_API_LIMITS.titleLength) }),
    true,
  ],
  [
    'Invalid completion token',
    { ...singleJobPayload, leaseToken: 'bad' },
    false,
  ],
  [
    'Invalid run envelope',
    { ...singleJobPayload, requestId: REQUEST_ID },
    false,
  ],
  ['Source mismatch', replaceJob({ source: 'DOU' }), false],
  [
    'Duplicate job IDs',
    outcome('SUCCESS', 2, [originalJob, originalJob], []),
    false,
  ],
  [
    'Duplicate rejection index',
    outcome('FAILED', 2, [], [rejection, rejection]),
    false,
  ],
  ['Index outside batch', outcome('FAILED', 1, [], [rejection]), false],
  [
    'Contradictory HTTP code',
    outcome('FAILED', null, [], [{ ...fetchIssue, httpStatus: 403 }]),
    false,
  ],
  ['Missing fetch issue', outcome('FAILED', null, [], []), false],
  [
    'Partial without a valid job',
    outcome('PARTIAL', 1, [], [{ ...rejection, rawIndex: 0 }]),
    false,
  ],
  ['Inconsistent fetch total', outcome('SUCCESS', 2, [originalJob], []), false],
  [
    'Maximum duration',
    {
      ...failed,
      result: {
        ...failed.result,
        durationMs: BACKEND_API_LIMITS.maxDurationMs,
      },
    },
    true,
  ],
  [
    'Reversed timestamps',
    {
      ...partial,
      result: { ...partial.result, finishedAt: '2025-01-01T00:00:00Z' },
    },
    false,
  ],
);

for (const [name, input, expected] of edgeCases) {
  compare(
    name,
    completeScrapeRunSchema,
    backendCompleteSchema,
    input,
    expected,
  );
  console.log('[PASS] ' + name);
}

assert.equal(edgeCases.length, 31);
assert.equal(results.length + extraExchanges.length, 7);

console.table({
  jobs: totalJobs,
  uniqueSkills: uniqueSkills.size,
  relations,
  edgeCases: edgeCases.length,
  errorCodes,
  clientExchanges: results.length + extraExchanges.length,
});

console.log('\nBACKEND API CONTRACT VALIDATION: PASSED');
