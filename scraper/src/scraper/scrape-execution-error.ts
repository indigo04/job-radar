import { isAxiosError } from 'axios';

import { ExecutionInvariantError } from './scrape-execution-invariants.js';
import type { JobSource } from '../common/enums/job.enums.js';
import type { CompletableSourceExecution } from '../types/backend-api.types.js';

import type {
  SourceExecutionErrorCode,
  SourceExecutionIssue,
  SourceExecutionStage,
} from '../types/source-execution-result.js';

/** Signal that an adapter broke the array contract before normalization could start. */
export class InvalidRawCollectionError extends Error {
  constructor() {
    super('Adapter returned an invalid raw jobs collection');

    this.name = 'InvalidRawCollectionError';
  }
}

const TIMEOUT_CODES = new Set(['ECONNABORTED', 'ETIMEDOUT']);

const NETWORK_CODES = new Set([
  'ECONNRESET',
  'ECONNREFUSED',
  'ENOTFOUND',
  'EAI_AGAIN',
  'ERR_NETWORK',
  'EPIPE',
]);

const DEFAULT_CODES: Record<SourceExecutionStage, SourceExecutionErrorCode> = {
  FETCH: 'FETCH_FAILED',
  NORMALIZE: 'NORMALIZATION_FAILED',
  VALIDATE: 'INVALID_NORMALIZED_JOB',
  EXECUTE: 'EXECUTION_FAILED',
};

/** Describe a failed execution without carrying uncommitted jobs into the totals. */
export function failedExecution(
  source: JobSource,
  timing: Pick<
    CompletableSourceExecution,
    'startedAt' | 'finishedAt' | 'durationMs'
  >,
  error: unknown,
): CompletableSourceExecution {
  return {
    source,
    status: 'FAILED',
    startedAt: timing.startedAt,
    finishedAt: timing.finishedAt,
    durationMs: timing.durationMs,
    counts: { fetched: null, normalized: 0, rejected: 0, duplicates: 0 },
    jobs: [],
    issues: [createExecutionIssue('EXECUTE', error)],
  };
}

/**
 * Replace ASCII control characters and limit diagnostic messages to 1,000 UTF-16
 * code units.
 */
function getErrorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);

  return message.replace(/(?=\p{ASCII})\p{Cc}/gu, ' ').slice(0, 1000);
}

/** Classify transport and processing failures without exposing raw Axios errors. */
export function createExecutionIssue(
  stage: SourceExecutionStage,
  error: unknown,
  rawIndex?: number,
): SourceExecutionIssue {
  const context = {
    stage,

    ...(rawIndex !== undefined ? { rawIndex } : {}),
  };

  if (error instanceof ExecutionInvariantError) {
    return {
      ...context,
      code: 'RESULT_INVARIANT_VIOLATION',
      message: getErrorMessage(error),
    };
  }

  if (error instanceof InvalidRawCollectionError) {
    return {
      ...context,
      code: 'INVALID_RAW_COLLECTION',
      message: getErrorMessage(error),
    };
  }

  if (isAxiosError(error)) {
    const status = error.response?.status;

    if (status === 403) {
      return {
        ...context,
        code: 'HTTP_FORBIDDEN',
        httpStatus: status,
        message: 'HTTP request forbidden',
      };
    }

    if (status === 429) {
      return {
        ...context,
        code: 'HTTP_RATE_LIMITED',
        httpStatus: status,
        message: 'HTTP rate limit exceeded',
      };
    }

    if (
      typeof status === 'number' &&
      Number.isInteger(status) &&
      status >= 100 &&
      status <= 599
    ) {
      return {
        ...context,
        code: 'HTTP_ERROR',
        httpStatus: status,
        message: `HTTP request failed with status ${status}`,
      };
    }

    if (TIMEOUT_CODES.has(error.code ?? '')) {
      return {
        ...context,
        code: 'NETWORK_TIMEOUT',
        message: 'HTTP request timed out',
      };
    }

    if (NETWORK_CODES.has(error.code ?? '')) {
      return {
        ...context,
        code: 'NETWORK_ERROR',
        message: 'HTTP network error',
      };
    }

    return {
      ...context,
      code: DEFAULT_CODES[stage],
      message: 'HTTP request failed',
    };
  }

  return {
    ...context,
    code: DEFAULT_CODES[stage],
    message: getErrorMessage(error),
  };
}
