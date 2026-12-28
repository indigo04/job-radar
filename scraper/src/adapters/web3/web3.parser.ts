import { load } from 'cheerio';
import { z } from 'zod';
import { normalizeText } from '../../common/utils/normalize-text.js';
import type { TextListing } from '../listing.normalizer.js';

const text = z.string().trim().min(1);
const ashby = z.object({
  id: z.uuid(),
  title: text,
  descriptionPlain: text,
  location: text,
  secondaryLocations: z.array(z.object({ location: text })),
  publishedAt: z.iso.datetime({ offset: true }),
  workplaceType: z.string().nullish(),
  employmentType: text,
  jobUrl: z.url(),
});
const lever = z.object({
  id: z.uuid(),
  text,
  descriptionPlain: z.string(),
  additionalPlain: z.string().nullish(),
  lists: z.array(z.object({ text: z.string(), content: z.string() })),
  createdAt: z.int().positive(),
  workplaceType: z.string().nullish(),
  hostedUrl: z.url(),
  categories: z.object({
    location: text,
    allLocations: z.array(text).optional(),
    commitment: z.string().optional(),
  }),
});

/** Only explicit developer roles qualify. Industry and employer boilerplate are not role evidence. */
function developer(input: string) {
  const title = normalizeText(input);
  if (
    /\b(?:qa|sdet|test(?:ing)?|tester|quality assurance|business develop(?:er|ment)|analyst|marketing|sales|manager|director|recruiter|advocate|relations|support|compliance|aml|kyc|investigator|security|audit(?:or)?|devops|infrastructure|reliability|machine learning|data engineer|android|ios|mobile|react native|solutions|designer)\b/iu.test(
      title,
    )
  )
    return false;
  return (
    /\b(?:engineer|developer|programmer|intern)\b/iu.test(title) &&
    /\b(?:front[ -]?end|back[ -]?end|full[ -]?stack|software|web3?|dapps?|blockchain|protocol|smart[ -]?contracts?|solidity|evm|react|node\.?js|typescript|javascript|indexer)\b/iu.test(
      title,
    )
  );
}

/** Prefer explicit workplace metadata. Ashby's isRemote also includes hybrid jobs. */
function hints(workplace: string | null | undefined, commitment?: string) {
  const places: Record<string, string> = {
    remote: 'remote',
    hybrid: 'hybrid',
    onsite: 'office',
    'on-site': 'office',
  };
  const terms: Record<string, string> = {
    fulltime: 'full-time',
    parttime: 'part-time',
    internship: 'internship',
    intern: 'internship',
    contract: 'contract',
  };
  return {
    locationTypeText: places[workplace?.toLowerCase() ?? ''],
    employmentTypeText:
      terms[commitment?.replace(/[- ]/gu, '').toLowerCase() ?? ''],
  };
}

/** Check the board and immutable posting UUID before exposing an external link. */
function posting(
  board: string,
  company: string,
  id: string,
  origin: string,
  url: string,
) {
  const expected = origin + '/' + board + '/' + id;
  if (url !== expected) throw new Error('Unexpected posting URL');
  return { externalId: board + ':' + id, company, url };
}

/** Only listed Ashby jobs may appear in discovery, even if other records are included. */
export function parseAshby(
  value: unknown,
  board: string,
  company: string,
  selectTitle: (title: string) => boolean = developer,
): TextListing[] {
  const { jobs } = z
    .object({
      jobs: z.array(
        z.object({ isListed: z.boolean(), title: text }).passthrough(),
      ),
    })
    .parse(value);
  return jobs
    .filter((j) => j.isListed && selectTitle(j.title))
    .map((raw) => {
      const j = ashby.parse(raw);
      return {
        ...posting(board, company, j.id, 'https://jobs.ashbyhq.com', j.jobUrl),
        title: j.title,
        description: normalizeText(j.descriptionPlain),
        publishedAt: j.publishedAt,
        city: [
          ...new Set([
            j.location,
            ...j.secondaryLocations.map((x) => x.location),
          ]),
        ].join(', '),
        ...hints(j.workplaceType, j.employmentType),
      };
    });
}

/** Lever separates responsibilities and requirements into HTML lists. Preserve their headings. */
export function parseLever(
  value: unknown,
  board: string,
  company: string,
  selectTitle: (title: string) => boolean = developer,
): TextListing[] {
  const jobs = z.array(z.object({ text }).passthrough()).parse(value);
  return jobs
    .filter((j) => selectTitle(j.text))
    .map((raw) => {
      const j = lever.parse(raw);
      const sections = j.lists.map((section) => {
        const $ = load(section.content);
        $('style,script,noscript,iframe').remove();
        $('li,p,br,div').after('\n');
        return section.text + '\n' + $('body').text();
      });
      const description = normalizeText(
        [j.descriptionPlain, ...sections, j.additionalPlain].join('\n\n'),
      );
      if (!description) throw new Error('Missing Lever posting description');
      return {
        ...posting(board, company, j.id, 'https://jobs.lever.co', j.hostedUrl),
        title: j.text,
        description,
        publishedAt: new Date(j.createdAt).toISOString(),
        city: j.categories.allLocations?.join(', ') || j.categories.location,
        ...hints(j.workplaceType, j.categories.commitment),
      };
    });
}
