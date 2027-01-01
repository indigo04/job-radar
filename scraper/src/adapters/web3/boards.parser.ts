import { load } from 'cheerio';
import { z } from 'zod';
import { htmlToText } from '../../common/utils/html-to-text.js';
import { normalizeText } from '../../common/utils/normalize-text.js';
import type { TextListing } from '../listing.normalizer.js';
import { developerTitle } from '../developer-listing.js';

const text = z.string().trim().min(1);
/** Convert legacy timestamps to ISO before validating the calendar date and explicit zone. */
const postedAt = z
  .string()
  .transform((value) =>
    value.replace(
      /^(\d{4}-\d\d-\d\d) (\d\d:\d\d:\d\d) ([+-]\d\d)(\d\d)$/u,
      '$1T$2$3:$4',
    ),
  )
  .pipe(z.iso.datetime({ offset: true }))
  .transform((value) => new Date(value).toISOString());

const posting = z.object({
  '@type': z.literal('JobPosting'),
  title: text,
  description: text,
  datePosted: postedAt,
  hiringOrganization: z.object({ name: text }),
  employmentType: text.optional(),
});

/** Listing cards can omit punctuation that is present in the JSON-LD. */
function key(value: string) {
  return normalizeText(value)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}+#]/gu, '');
}

/** Repair escaped list tags and missing line breaks in flattened Web3.career text. */
function postingText(value: string) {
  const plain = htmlToText(value)
    .replace(/(?:^|\s)\/?(?:ul|ol|p|br|li|h[1-6])&gt;\s*/giu, '\n')
    .replace(/(?<!\S)\/?(?:strong|em|b|i|span)&gt;[ \t]*/giu, ' ')
    .replace(/&amp;/gu, '&')
    .replace(
      /(?<=[a-z.])(?=(?:Have |Bring |At least )?\d+\+? years?\b)/gu,
      '\n',
    )
    .replace(/(?<=experience)(?=Have |Bring |Build )/gu, '\n');
  return text.parse(normalizeText(plain).replace(/\n{3,}/gu, '\n\n'));
}

/** A category can list a job without embedding its structured description. */
export type CareerCard = Pick<
  TextListing,
  'externalId' | 'title' | 'company' | 'url' | 'city' | 'locationTypeText'
>;

/** Ignore unrelated schema blocks such as FAQ and breadcrumbs. */
function postings($: ReturnType<typeof load>) {
  const jobs = [] as z.infer<typeof posting>[];
  for (const block of $('script[type="application/ld+json"]')) {
    const value = $(block).text();
    if (!value.includes('"JobPosting"')) continue;
    jobs.push(posting.parse(JSON.parse(value)));
  }
  return jobs;
}

/** The card supplies the workplace. The full posting supplies the original date. */
function complete(card: CareerCard, job: z.infer<typeof posting>): TextListing {
  return {
    ...card,
    title: job.title,
    publishedAt: job.datePosted,
    description: postingText(job.description),
    employmentTypeText: job.employmentType,
  };
}

/** Verify the exact canonical URL and employer. Card titles can be abbreviated. */
export function careerDetail(card: CareerCard, html: string): TextListing {
  const $ = load(html);
  const jobs = postings($);
  if (
    $('link[rel="canonical"]').attr('href') !== card.url ||
    jobs.length !== 1 ||
    key(jobs[0].hiringOrganization.name) !== key(card.company)
  )
    throw new Error('Mismatched Web3.career job');
  return complete(card, jobs[0]);
}

/** Pair unambiguous embedded descriptions or return validated cards for detail lookup. */
export function careerJobs(html: string): (CareerCard | TextListing)[] {
  const $ = load(html);
  const rows = $('tr[data-jobid]');
  if (!rows.length) throw new Error('Missing Web3.career listings');
  const jobs = postings($);
  const result: (CareerCard | TextListing)[] = [];
  for (const row of rows) {
    const id = text.parse($(row).attr('data-jobid'));
    const title = text.parse($(row).find('.job-title-mobile a').first().text());
    const company = text.parse(
      $(row).find('.job-company-location h3').first().text(),
    );
    const path = text.parse(
      $(row).find('.job-title-mobile a').first().attr('href'),
    );
    if (!/^\/[a-z0-9_-]+\/\d+$/iu.test(path) || path.split('/')[2] !== id)
      throw new Error('Unexpected Web3.career link');
    if (!developerTitle(title)) continue;
    const city = normalizeText(
      $(row).find('.job-location-mobile').text().replace('📍', ''),
    ).trim();
    const card = {
      externalId: id,
      title,
      company,
      url: 'https://web3.career' + path,
      city,
      locationTypeText: /^remote\b/iu.test(city) ? 'remote' : undefined,
    };
    const matches = jobs.filter(
      (j) =>
        key(j.title) === key(title) &&
        key(j.hiringOrganization.name) === key(company),
    );
    if (matches.length === 1) result.push(complete(card, matches[0]));
    else if (!matches.length) result.push(card);
  }
  return result;
}

const findOrigin = 'https://findweb3.com';
type FindCard = Pick<TextListing, 'externalId' | 'title' | 'url'>;

/** Resolve only FindWeb3 detail links with a provider-issued ID. */
export function findCards(html: string): FindCard[] {
  const $ = load(html);
  const cards = $('a[href^="/job/"]');
  if (!cards.length) throw new Error('Missing FindWeb3 listings');
  const unique = new Map<string, FindCard>();
  for (const card of cards) {
    const path = z
      .string()
      .regex(/^\/job\/[a-f0-9]{24}$/u)
      .parse($(card).attr('href'));
    const title = text.parse($(card).find('[class*="_rowTitle__"]').text());
    if (developerTitle(title))
      unique.set(path, {
        externalId: path.slice(5),
        title,
        url: findOrigin + path,
      });
  }
  return [...unique.values()];
}

/** Use the original posting date and description, excluding recommended jobs and apply links. */
export function findDetail(card: FindCard, html: string): TextListing {
  const $ = load(html);
  const header = $('main h1').first();
  if (header.text().trim() !== card.title)
    throw new Error('Mismatched FindWeb3 job');
  const section = header.closest('section');
  const details = section
    .find('ul[aria-label="Key details"] li')
    .toArray()
    .map((li) => $(li).text().trim());
  const city = section
    .find('p span')
    .first()
    .text()
    .replace(/^\s*·\s*/u, '')
    .trim();
  const description = htmlToText($.html($('main article .prose').first()), [
    'iframe',
    'form',
  ]);
  return {
    ...card,
    company: text.parse(section.find('p strong').first().text()),
    description: text.parse(description),
    city,
    publishedAt: z.iso
      .datetime({ offset: true })
      .parse(section.find('time').attr('datetime')),
    locationTypeText: details
      .find((x) => /^(?:remote|hybrid|on-site)\b/iu.test(x))
      ?.split(' · ')[0]
      .toLowerCase()
      .replace('on-site', 'office'),
    employmentTypeText: details.find((x) =>
      /^(?:full-time|part-time|contract|internship)$/iu.test(x),
    ),
  };
}
