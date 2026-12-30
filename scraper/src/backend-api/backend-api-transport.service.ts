import { Inject, Injectable } from '@nestjs/common';
import axios, { isAxiosError, type AxiosResponse } from 'axios';
import type { z } from 'zod';
import type {
  AcquireScrapeRunInput,
  CompleteScrapeRunInput,
  HeartbeatScrapeRunInput,
} from '../types/backend-api.types.js';
import { BackendApiConfigService } from './backend-api-config.service.js';
import { BackendApiError } from './backend-api.errors.js';
import { BACKEND_API_LIMITS } from './backend-api.limits.js';
import { parseRetryAfter } from '../common/utils/retry.js';
import {
  type completeScrapeRunSchema,
  scrapeRunIdSchema,
} from './backend-api.schemas.js';

import type {
  PublicationSource,
  PublicationReport,
} from './publication-check.schema.js';

/** Only the allowlisted internal operations can receive the backend credential. */
export type BackendApiRequest =
  | { operation: 'sources' }
  | { operation: 'due'; body: { source: PublicationSource } }
  | { operation: 'report'; body: PublicationReport }
  | { operation: 'acquire'; body: AcquireScrapeRunInput }
  | { operation: 'heartbeat'; runId: string; body: HeartbeatScrapeRunInput }
  | {
      operation: 'complete';
      runId: string;
      // Zod validates FAILED jobs at runtime but infers an array instead of the empty tuple.
      body: CompleteScrapeRunInput | z.output<typeof completeScrapeRunSchema>;
    };

/** Construct a relative route from fixed segments and a validated UUID. */
function route(request: BackendApiRequest): string {
  switch (request.operation) {
    case 'due':
    case 'report':
      return '/internal/publications/' + request.operation;
    case 'sources':
      return '/internal/sources';
    case 'acquire':
      return '/internal/scrape-runs/acquire';
    case 'heartbeat':
    case 'complete': {
      const id = scrapeRunIdSchema.safeParse(request.runId);
      if (!id.success) throw new BackendApiError({ kind: 'INVALID_REQUEST' });
      return `/internal/scrape-runs/${id.data}/${request.operation}`;
    }
    default:
      throw new BackendApiError({ kind: 'INVALID_REQUEST' });
  }
}

/** Measure the exact UTF-8 JSON sent on the wire, including the lease envelope. */
function serialize(body: object): string {
  let json: string | undefined;
  try {
    json = JSON.stringify(body);
  } catch {
    throw new BackendApiError({ kind: 'INVALID_REQUEST' });
  }

  if (json === undefined)
    throw new BackendApiError({ kind: 'INVALID_REQUEST' });
  if (Buffer.byteLength(json) > BACKEND_API_LIMITS.bodyBytes) {
    throw new BackendApiError({ kind: 'PAYLOAD_TOO_LARGE' });
  }
  return json;
}

/** Execute a single authenticated request independently of public source traffic. */
@Injectable()
export class BackendApiTransportService {
  private readonly http = axios.create({
    adapter: 'http',
    proxy: false,
    maxRedirects: 0,
    maxBodyLength: BACKEND_API_LIMITS.bodyBytes,
    maxContentLength: BACKEND_API_LIMITS.bodyBytes,
    // Preserve the exact serialized body and handle non-JSON errors by status.
    transformRequest: [],
    responseType: 'text',
    validateStatus: null,
  });

  constructor(
    @Inject(BackendApiConfigService)
    private readonly config: Pick<BackendApiConfigService, 'getConfig'>,
  ) {}

  /**
   * Resolve credentials lazily and validate the response before returning it.
   * A timeout can occur after a commit. The caller owns any replay decision.
   */
  async request<T>(
    request: BackendApiRequest,
    schema: z.ZodType<T>,
  ): Promise<T> {
    const path = route(request);
    const data =
      request.operation === 'sources' ? undefined : serialize(request.body);
    let config;
    try {
      config = this.config.getConfig();
    } catch {
      throw new BackendApiError({ kind: 'CONFIGURATION' });
    }

    const timeout =
      request.operation === 'complete'
        ? config.completionTimeoutMs
        : config.timeoutMs;
    // Bound the entire exchange, including responses trickling in before socket timeouts.
    const signal = AbortSignal.timeout(timeout);
    let response: AxiosResponse<string>;
    try {
      response = await this.http.request<string>({
        url: config.baseUrl + path,
        method: data === undefined ? 'GET' : 'POST',
        headers: {
          Authorization: `Bearer ${config.apiKey}`,
          Accept: 'application/json',
          ...(data === undefined ? {} : { 'Content-Type': 'application/json' }),
        },
        data,
        timeout,
        signal,
      });
    } catch (error) {
      const code = isAxiosError(error) ? error.code : undefined;
      if (signal.aborted || code === 'ECONNABORTED' || code === 'ETIMEDOUT') {
        throw new BackendApiError({ kind: 'TIMEOUT' });
      }
      if (code === 'ERR_BAD_RESPONSE') {
        throw new BackendApiError({ kind: 'INVALID_RESPONSE' });
      }
      throw new BackendApiError({ kind: 'NETWORK' });
    }

    if (response.status !== 200) {
      throw BackendApiError.fromHttp(
        response.status,
        response.data,
        parseRetryAfter(response.headers['retry-after']),
      );
    }

    const contentType = response.headers['content-type'];
    try {
      if (
        typeof contentType === 'string' &&
        /^application\/json(?:\s*;|$)/i.test(contentType)
      ) {
        return schema.parse(JSON.parse(response.data));
      }
    } catch {
      // Neither JSON syntax errors nor Zod diagnostics may escape with raw input.
    }
    throw new BackendApiError({ kind: 'INVALID_RESPONSE' });
  }
}
