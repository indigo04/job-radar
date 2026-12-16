import { describe, expect, it } from 'vitest';

import { AxiosError } from 'axios';

import {
  createExecutionIssue,
  InvalidRawCollectionError,
} from './scrape-execution-error.js';

import { ExecutionInvariantError } from './scrape-execution-invariants.js';

describe('Execution error classification', () => {
  it.each([
    [403, 'HTTP_FORBIDDEN'],
    [429, 'HTTP_RATE_LIMITED'],
    [503, 'HTTP_ERROR'],
  ] as const)('classifies HTTP status %s', (status, expectedCode) => {
    const error = Object.assign(new AxiosError('Request failed'), {
      response: { status },
    });

    const issue = createExecutionIssue('FETCH', error);

    expect(issue).toMatchObject({
      stage: 'FETCH',
      code: expectedCode,
      httpStatus: status,
    });
  });

  it.each([
    ['ETIMEDOUT', 'NETWORK_TIMEOUT'],
    ['ECONNRESET', 'NETWORK_ERROR'],
  ] as const)('classifies network error %s', (code, expectedCode) => {
    const error = new AxiosError('Request failed', code);

    const issue = createExecutionIssue('FETCH', error);

    expect(issue.code).toBe(expectedCode);

    expect(issue.httpStatus).toBeUndefined();
  });

  it.each([
    ['FETCH', 'FETCH_FAILED'],
    ['NORMALIZE', 'NORMALIZATION_FAILED'],
    ['EXECUTE', 'EXECUTION_FAILED'],
  ] as const)('classifies generic %s errors', (stage, expectedCode) => {
    const issue = createExecutionIssue(
      stage,
      new Error('Unexpected failure'),
      2,
    );

    expect(issue).toEqual({
      stage,
      code: expectedCode,
      message: 'Unexpected failure',
      rawIndex: 2,
    });
  });

  it('classifies invalid raw collections', () => {
    const issue = createExecutionIssue(
      'FETCH',
      new InvalidRawCollectionError(),
    );

    expect(issue.code).toBe('INVALID_RAW_COLLECTION');
  });

  it('classifies invariant violations', () => {
    const issue = createExecutionIssue(
      'EXECUTE',
      new ExecutionInvariantError('Invalid counters'),
    );

    expect(issue).toEqual({
      stage: 'EXECUTE',
      code: 'RESULT_INVARIANT_VIOLATION',
      message: 'Invalid counters',
    });
  });
});

it('sanitizes non-Error throws and avoids leaking unrecognized transport details', () => {
  expect(createExecutionIssue('FETCH', 'a\x00b\x1fc\x7fd\u0080')).toMatchObject(
    { message: 'a b c d\u0080' },
  );
  expect(createExecutionIssue('FETCH', new AxiosError('sensitive'))).toEqual({
    stage: 'FETCH',
    code: 'FETCH_FAILED',
    message: 'HTTP request failed',
  });
});
