import { load } from 'cheerio';
import { z } from 'zod';
import type { PublicationSource } from '../backend-api/publication-check.schema.js';

export type Result = 'LISTED' | 'CLOSED' | 'UNKNOWN';

/** A Robota search can miss a listing. Require its own boolean and both public IDs. */
export function inspectRobota(
  body: string,
  company: string,
  id: string,
): Result {
  const header = z
    .object({ id: z.int(), notebookId: z.int(), isActive: z.boolean() })
    .safeParse(JSON.parse(body));
  if (
    !header.success ||
    String(header.data.id) !== id ||
    String(header.data.notebookId) !== company
  )
    return 'UNKNOWN';
  return header.data.isActive ? 'LISTED' : 'CLOSED';
}

/** The successful full XML import precedes this independent public slug lookup. */
export function inspectJobico(
  value: unknown,
  slug: string,
  title: string,
): Result {
  const reply = z
    .object({
      jsonrpc: z.literal('2.0'),
      id: z.literal(1),
      error: z.never().optional(),
      result: z.object({
        isError: z.literal(false).optional(),
        structuredContent: z.union([
          z.strictObject({ found: z.literal(false) }),
          z.object({
            found: z.literal(true),
            slug: z.literal(slug),
            title: z.literal(title),
          }),
        ]),
      }),
    })
    .safeParse(value);
  if (!reply.success) return 'UNKNOWN';
  return reply.data.result.structuredContent.found ? 'LISTED' : 'CLOSED';
}

const clean = (text: string) => text.replace(/\s+/gu, ' ').trim();

/** Match job identity before trusting a status label. Dates and description text are insufficient. */
export function inspectPage(
  source: PublicationSource,
  title: string,
  html: string,
): Result {
  const $ = load(html);
  const heading = $('h1').first();
  const text = clean(heading.text());
  const expected = clean(title);
  if (source === 'DJINNI' || source === 'DOU') {
    if (text === expected) return 'LISTED';
    if (source === 'DOU')
      return text.replace(/\s+\(вакансія неактивна\)$/iu, '') === expected
        ? 'CLOSED'
        : 'UNKNOWN';
    const badge = heading.find('.badge').text().trim();
    return /^(?:Неактивна|Inactive)$/iu.test(badge) &&
      text === expected + ' ' + badge
      ? 'CLOSED'
      : 'UNKNOWN';
  }
  // Employer and Web3 templates can put the exact title in JobPosting instead of h1.
  const structured = $('script[type="application/ld+json"]')
    .toArray()
    .some((script) => {
      try {
        const job = z
          .object({ '@type': z.literal('JobPosting'), title: z.string() })
          .parse(JSON.parse($(script).text()));
        return clean(load(job.title).text()) === expected;
      } catch {
        return false;
      }
    });
  if (!structured && text !== expected) return 'UNKNOWN';
  const status = clean(
    $('[data-job-status], .job-status, .posting-status').first().text(),
  );
  const closed =
    /^(?:(?:this )?(?:job|position|vacancy)(?: (?:is|has))? )?(?:closed|expired|no longer available|no longer accepting applications|been filled)[.!]?$|^вакансія (?:закрита|неактивна)$/iu;
  const apply = $('a[href],button:enabled')
    .toArray()
    .some((node) => /^apply\b|^відгукнутися/iu.test(clean($(node).text())));
  if (closed.test(status)) return apply ? 'UNKNOWN' : 'CLOSED';
  return structured || apply ? 'LISTED' : 'UNKNOWN';
}
