import { createHash } from 'node:crypto';

import type { SourceExecution } from '../schemas/source-execution.schema.js';

const HASH_VERSION = 'job-radar:source-completion:v1\n';

/**
 * Sort object keys recursively and omit undefined properties while preserving array
 * order.
 */
function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => canonicalize(item));
  }

  if (value !== null && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    // The default string sort uses UTF-16 code units independently of locale.
    return Object.fromEntries(
      Object.keys(record)
        .sort()
        .filter((key) => record[key] !== undefined)
        .map((key) => [key, canonicalize(record[key])]),
    );
  }

  return value;
}

/** Produce deterministic JSON for the validated execution payload. */
export function serializeCompletionResult(result: SourceExecution): string {
  return JSON.stringify(canonicalize(result));
}

/** Hash the versioned execution bytes with SHA-256 for idempotent completion. */
export function hashCompletionResult(result: SourceExecution): string {
  const serialized = serializeCompletionResult(result);

  return createHash('sha256')
    .update(HASH_VERSION, 'utf8')
    .update(serialized, 'utf8')
    .digest('hex');
}
