// Exercise the compiled request and response producers without ports, credentials or PostgreSQL.
import 'reflect-metadata';
import assert from 'node:assert/strict';
import { BackendApiClientService } from '../dist/backend-api/backend-api-client.service.js';
import { BackendApiError } from '../dist/backend-api/backend-api.errors.js';
import { InternalSourcesService } from '../../backend/dist/internal-api/internal-sources.service.js';
import { InternalSourcesController } from '../../backend/dist/internal-api/internal-sources.controller.js';
import { InternalScrapeRunsController } from '../../backend/dist/internal-api/internal-scrape-runs.controller.js';
import { ScrapeRunLeaseService } from '../../backend/dist/internal-api/lease/scrape-run-lease.service.js';
import { parseLeaseConfig } from '../../backend/dist/internal-api/lease/lease.config.js';
import * as leaseErrors from '../../backend/dist/internal-api/lease/lease-errors.js';
import { TransactionalIngestionService } from '../../backend/dist/internal-api/ingestion/transactional-ingestion.service.js';
import { ZodValidationPipe } from '../../backend/dist/common/pipes/zod-validation.pipe.js';
import {
  scrapeRunIdSchema,
  acquireScrapeRunSchema,
  heartbeatScrapeRunSchema,
  completeScrapeRunSchema,
} from '../../backend/dist/internal-api/schemas/scrape-run.schema.js';

const runId = '550e8400-e29b-41d4-a716-446655440000';
const requestId = '550e8400-e29b-41d4-a716-446655440001';
const startedAt = new Date('2026-12-08T11:59:58Z');

/** Serialize across both boundaries so accidental undefined fields or Dates cannot pass by reference. */
function wire(value) {
  return JSON.parse(JSON.stringify(value));
}

/**
 * Supply the database clock, locked source and a single run. The backend services
 * themselves produce the lease, replay flags, completion digest and response fields.
 */
function fixture(payload) {
  const source = { id: 'source', name: payload.result.source, isEnabled: true };
  let now = startedAt;
  let run;
  let writes = 0;
  const tx = {
    // Row locks bind a source or run ID. The clock query has no parameters.
    $queryRaw(_sql, ...params) {
      if (!params.length) return [{ now }];
      assert.equal(params.length, 1);
      assert.ok(params[0] === source.name || params[0] === run?.id);
      return [source];
    },
    source: { update: ({ data }) => Object.assign(source, data) },
    scrapeRun: {
      findUnique({ where }) {
        return run &&
          Object.entries(where).every(([key, value]) => run[key] === value)
          ? run
          : null;
      },
      findFirst: () => null,
      create({ data }) {
        assert.equal(run, undefined);
        run = { id: runId, ...data };
        return run;
      },
      update({ where, data }) {
        assert.equal(where.id, runId);
        return Object.assign(run, data);
      },
    },
  };
  const db = {
    $transaction: (work) => work(tx),
    source: {
      findMany: () => [
        {
          ...source,
          baseUrl: 'https://example.org',
          lastAttemptAt: null,
          lastSuccessAt: null,
        },
      ],
    },
  };
  const config = { getConfig: () => parseLeaseConfig({}) };
  const persistence = {
    persist(_tx, owner, jobs) {
      assert.equal(owner.name, source.name);
      assert.deepEqual(jobs, payload.result.jobs);
      writes++;
      return {
        jobsFound: jobs.length,
        jobsCreated: jobs.length,
        jobsUpdated: 0,
        jobsSkipped: 0,
      };
    },
  };
  const registry = new InternalSourcesController(
    new InternalSourcesService(db),
  );
  const worker = { wake() {} };
  const queue = { targets: [] };
  const runs = new InternalScrapeRunsController(
    new ScrapeRunLeaseService(db, config, worker, queue),
    new TransactionalIngestionService(db, config, persistence, worker, queue),
  );

  // Invoke the real handlers with the backend's input schemas. The client picks
  // the response schema, just as it does with its production HTTP transport.
  const client = new BackendApiClientService({
    async request(request, schema) {
      const { operation, body, runId: id } = wire(request);
      let response;
      switch (operation) {
        case 'sources':
          response = await registry.list();
          break;
        case 'acquire':
          response = await runs.acquire(acquireScrapeRunSchema.parse(body));
          break;
        case 'heartbeat':
          now = new Date(startedAt.getTime() + 60_000);
          response = await runs.heartbeat(
            scrapeRunIdSchema.parse(id),
            heartbeatScrapeRunSchema.parse(body),
          );
          break;
        case 'complete':
          assert.deepEqual(body, payload);
          response = await runs.complete(
            scrapeRunIdSchema.parse(id),
            completeScrapeRunSchema.parse(body),
          );
          break;
        default:
          assert.fail('Unexpected client operation');
      }
      const json = wire(response);
      const parsed = schema.parse(json);
      assert.deepEqual(parsed, json);
      return parsed;
    },
  });
  return { client, writeCount: () => writes };
}

/** Check all four methods, including acquisition and completion replay without a second write. */
export async function checkClientExchange(payload) {
  const { client, writeCount } = fixture(payload);
  const { leaseToken, result } = payload;
  const { source, counts, durationMs, status } = result;
  const registry = await client.getSources();
  assert.deepEqual(
    registry.sources.map((item) => item.name),
    [source],
  );
  const input = { requestId, leaseToken, source, trigger: 'MANUAL' };
  const lease = await client.acquire(input);
  assert.equal(lease.runId, runId);
  assert.equal(lease.replayed, false);
  assert.deepEqual(await client.acquire(input), { ...lease, replayed: true });
  const renewal = await client.heartbeat(lease.runId, { leaseToken });
  assert.ok(
    Date.parse(renewal.leaseExpiresAt) > Date.parse(lease.leaseExpiresAt),
  );
  assert.equal(
    renewal.heartbeatIntervalSeconds,
    lease.heartbeatIntervalSeconds,
  );
  const receipt = await client.complete(lease.runId, payload);
  assert.deepEqual(receipt, {
    runId,
    requestId,
    source,
    status,
    counts,
    durationMs,
    replayed: false,
    startedAt: startedAt.toISOString(),
    finishedAt: new Date(startedAt.getTime() + 60_000).toISOString(),
    persistence: {
      jobsFound: counts.normalized,
      jobsCreated: counts.normalized,
      jobsUpdated: 0,
      jobsSkipped: 0,
    },
  });
  assert.deepEqual(await client.complete(lease.runId, payload), {
    ...receipt,
    replayed: true,
  });
  assert.equal(writeCount(), 1);
}

/** Verify each emitted domain code survives the client's safe error projection. */
export function checkBackendErrors() {
  const errors = Object.values(leaseErrors).map((create) => create());
  const pipe = new ZodValidationPipe(heartbeatScrapeRunSchema);
  assert.throws(
    () => pipe.transform({ leaseToken: 'invalid' }),
    (error) => {
      assert.equal(error.getStatus(), 400);
      assert.equal(error.getResponse().code, 'VALIDATION_FAILED');
      errors.push(error);
      return true;
    },
  );
  const statuses = {};
  for (const error of errors) {
    const status = error.getStatus();
    const body = error.getResponse();
    const decoded = BackendApiError.fromHttp(status, JSON.stringify(body));
    assert.ok(body.code);
    assert.deepEqual(decoded.failure, {
      kind: 'HTTP',
      status,
      code: body.code,
    });
    statuses[body.code] = status;
  }
  // A status change can alter how the caller handles a lost lease or a retry.
  assert.deepEqual(statuses, {
    VALIDATION_FAILED: 400,
    LEASE_TOKEN_INVALID: 403,
    SOURCE_NOT_FOUND: 404,
    SCRAPE_RUN_NOT_FOUND: 404,
    SOURCE_DISABLED: 409,
    SOURCE_ALREADY_RUNNING: 409,
    ACQUIRE_REQUEST_CONFLICT: 409,
    ACQUIRE_REQUEST_INACTIVE: 409,
    LEASE_INACTIVE: 409,
    LEASE_EXPIRED: 409,
    COMPLETION_CONFLICT: 409,
    COMPLETION_SOURCE_MISMATCH: 409,
    DATABASE_CLOCK_CONFLICT: 503,
  });
  assert.equal(Object.keys(statuses).length, errors.length);
  return errors.length;
}
