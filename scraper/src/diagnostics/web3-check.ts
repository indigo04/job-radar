import type { CompletableSourceExecution } from '../types/backend-api.types.js';

/** The ingest schema requires a description. Empty or partial runs cannot prove recovery. */
export function summarizeWeb3Check({
  status,
  counts,
  issues,
}: Pick<CompletableSourceExecution, 'status' | 'counts' | 'issues'>) {
  return {
    ok: status === 'SUCCESS' && counts.normalized > 0,
    summary: {
      status,
      counts,
      // Only stable codes belong in public logs, never URLs or exception text.
      errors: [...new Set(issues.map(({ code }) => code))],
    },
  };
}
