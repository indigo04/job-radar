import { expect, it } from 'vitest';
import { summarizeWeb3Check } from './web3-check.js';

const counts = { fetched: 1, normalized: 1, rejected: 0, duplicates: 0 };

it('requires at least one validated listing', () => {
  for (const normalized of [0, 1]) {
    const result = summarizeWeb3Check({
      status: 'SUCCESS',
      counts: { ...counts, fetched: normalized, normalized },
      issues: [],
    });
    expect(result.ok).toBe(normalized === 1);
    expect(result.summary.counts.normalized).toBe(normalized);
  }
});

it.each(['PARTIAL', 'FAILED'] as const)(
  'fails closed on %s without publishing raw issues',
  (status) => {
    const issue = {
      code: 'NORMALIZATION_FAILED',
      stage: 'NORMALIZE',
      message: 'private',
    } as const;
    const normalized = status === 'PARTIAL' ? 1 : 0;
    const totals = {
      ...counts,
      fetched: 2 + normalized,
      normalized,
      rejected: 2,
    };
    expect(
      summarizeWeb3Check({ status, counts: totals, issues: [issue, issue] }),
    ).toEqual({
      ok: false,
      summary: { status, counts: totals, errors: [issue.code] },
    });
  },
);
