import { z } from 'zod';

// Only stable codes from the internal API may cross the transport boundary.
// Error bodies, validation paths and Axios configs can all contain credentials.
const backendFailureSchema = z.object({
  code: z.enum([
    'VALIDATION_FAILED',
    'SOURCE_NOT_FOUND',
    'SOURCE_DISABLED',
    'SOURCE_ALREADY_RUNNING',
    'ACQUIRE_REQUEST_CONFLICT',
    'ACQUIRE_REQUEST_INACTIVE',
    'DATABASE_CLOCK_CONFLICT',
    'SCRAPE_RUN_NOT_FOUND',
    'LEASE_TOKEN_INVALID',
    'LEASE_INACTIVE',
    'LEASE_EXPIRED',
    'COMPLETION_CONFLICT',
    'COMPLETION_SOURCE_MISMATCH',
  ]),
});

/** Stable domain identifiers returned by backend validation and lease endpoints. */
export type BackendErrorCode = z.infer<typeof backendFailureSchema>['code'];

/** Distinguish local rejection, ambiguous delivery and a definite HTTP response. */
export type BackendApiFailure =
  | { kind: 'CONFIGURATION' | 'INVALID_REQUEST' | 'PAYLOAD_TOO_LARGE' }
  | { kind: 'TIMEOUT' | 'NETWORK' | 'INVALID_RESPONSE' }
  | {
      kind: 'HTTP';
      status: number;
      code?: BackendErrorCode;
      retryAfterMs?: number;
    };

/** Safe to log. Never attach the original exception, URL, headers or payload. */
export class BackendApiError extends Error {
  constructor(readonly failure: BackendApiFailure) {
    super(
      failure.kind === 'HTTP'
        ? `Backend API returned HTTP ${failure.status}`
        : `Backend API failure: ${failure.kind}`,
    );
    this.name = 'BackendApiError';
  }

  /** Preserve the HTTP status even when a gateway returns HTML or an unknown code. */
  static fromHttp(
    status: number,
    body: string,
    retryAfterMs?: number,
  ): BackendApiError {
    let data: unknown;
    try {
      data = JSON.parse(body);
    } catch {
      // A gateway may reject the request before it reaches Nest.
    }

    const parsed = backendFailureSchema.safeParse(data);
    return new BackendApiError({
      kind: 'HTTP',
      status,
      code: parsed.data?.code,
      ...(retryAfterMs !== undefined ? { retryAfterMs } : {}),
    });
  }
}
