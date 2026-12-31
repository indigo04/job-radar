import { expect, it } from 'vitest';
import {
  inspectJobico,
  inspectPage,
  inspectRobota,
} from './publication-evidence.js';

it.each([
  [42, 7, true, 'LISTED'],
  [42, 7, false, 'CLOSED'],
  [42, 8, false, 'UNKNOWN'],
  [41, 7, false, 'UNKNOWN'],
  [42, 7, 'false', 'UNKNOWN'],
] as const)(
  'checks Robota IDs %s/%s and flag %s',
  (id, notebookId, isActive, state) => {
    expect(
      inspectRobota(JSON.stringify({ id, notebookId, isActive }), '7', '42'),
    ).toBe(state);
  },
);

it('requires a valid Jobico response for the requested slug', () => {
  const check = (structuredContent: unknown, isError = false) =>
    inspectJobico(
      { jsonrpc: '2.0', id: 1, result: { structuredContent, isError } },
      'developer',
      'Developer',
    );
  expect(check({ found: true, slug: 'developer', title: 'Developer' })).toBe(
    'LISTED',
  );
  expect(check({ found: true, slug: 'other', title: 'Developer' })).toBe(
    'UNKNOWN',
  );
  expect(check({ found: false })).toBe('CLOSED');
  expect(check({ found: false }, true)).toBe('UNKNOWN');
  expect(check({ found: false, error: 'timeout' })).toBe('UNKNOWN');
  expect(inspectJobico({ error: 404 }, 'developer', 'Developer')).toBe(
    'UNKNOWN',
  );
});

const job = '<h1>Engineer</h1>';
const closed = '<div class="job-status">This job is no longer available.</div>';
const apply = '<a href="/apply">Apply now</a>';
const schema =
  '<script type="application/ld+json">{"@type":"JobPosting","title":"Engineer","validThrough":"2020-01-01"}</script>';
it.each([
  [job + closed, 'CLOSED'],
  [job + closed + apply, 'UNKNOWN'],
  [job + apply + '<p>Position closed</p>', 'LISTED'],
  [job + '<div role="status">Closed</div>', 'UNKNOWN'],
  [job + '<div class="posting-status">Closed on weekends</div>', 'UNKNOWN'],
  [schema + apply, 'LISTED'],
  [schema, 'LISTED'],
  [schema + closed, 'CLOSED'],
  ['<h1>Other</h1>' + closed, 'UNKNOWN'],
  ['<script type="application/ld+json">broken</script>' + closed, 'UNKNOWN'],
  ['<h1>Engineer</h1><button disabled>Apply</button>', 'UNKNOWN'],
] as const)(
  'combines identity, status and application controls in %s',
  (html, state) => {
    expect(inspectPage('WEB3_CAREER', 'Engineer', html)).toBe(state);
  },
);
