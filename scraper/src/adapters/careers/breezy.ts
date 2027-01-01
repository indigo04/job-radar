import { load } from 'cheerio';
import { z } from 'zod';
import { htmlToText } from '../../common/utils/html-to-text.js';
import { developerTitle } from '../developer-listing.js';
import type { TextListing } from '../listing.normalizer.js';

/** Direct employer feeds with authenticated application forms excluded from collection. */
export const breezyEmployers = {
  'gen-tech': 'Genesis',
  uptech: 'Uptech',
  '6037': '6037',
  codeminders: 'Codeminders',
  betterme: 'BetterMe',
  kindgeeks: 'Kindgeek',
  leobit: 'Leobit',
  'jetthoughts-llc': 'JetThoughts',
  beetsbytes: 'BeetsBytes',
  beter: 'BETER',
  'helpware-inc': 'Helpware',
  'atlas-technica': 'Atlas Technica',
  apriorit: 'Apriorit',
  developex: 'Developex',
  'gunzilla-games': 'Gunzilla Games',
} as const;

const text = z.string().trim().min(1);
const card = z.object({
  id: z.string().regex(/^[a-f\d]{12,16}$/u),
  friendly_id: z.string().regex(/^[\w-]+$/u),
  url: z.url(),
  name: text,
  published_date: z.iso.datetime({ offset: true }),
  location: z.object({
    name: text,
    is_remote: z.boolean().optional(),
    remote_details: z.object({ value: text }).nullish(),
  }),
  company: z.object({ friendly_id: text }),
});

/** Bind every detail request to its configured employer and use the immutable ID across renames. */
export function breezyCards(value: unknown, slug: string, company: string) {
  return z
    .array(z.object({ name: text }).passthrough())
    .parse(value)
    .filter((row) => developerTitle(row.name))
    .map((row) => {
      const data = card.parse(row);
      if (
        data.company.friendly_id !== slug ||
        !data.friendly_id.startsWith(data.id + '-') ||
        data.url !== 'https://' + slug + '.breezy.hr/p/' + data.friendly_id
      )
        throw Error('Unexpected Breezy posting');
      const mode = data.location.remote_details?.value;
      return {
        title: data.name,
        company,
        externalId: 'breezy:' + slug + ':' + data.id,
        url: data.url,
        publishedAt: data.published_date,
        city:
          mode === 'remote-location'
            ? 'Remote only in ' + data.location.name
            : data.location.name,
        locationTypeText:
          mode === 'hybrid'
            ? 'hybrid'
            : data.location.is_remote
              ? 'remote'
              : undefined,
      };
    });
}

/** Ignore tracking, application forms and related jobs. Reject expired or redirected postings. */
export function breezyDetail(
  entry: ReturnType<typeof breezyCards>[number],
  html: string,
): TextListing {
  const $ = load(html);
  const structured = $('script[type="application/ld+json"]').first().text();
  // Some employers omit structured data. Bind fallback HTML to the canonical posting and title.
  if (!structured) {
    const description = htmlToText(
      $.html($('.position-description .description').first()),
      ['script', 'style', 'iframe', 'form'],
    );
    if (
      $('link[rel="canonical"]').attr('href') !== entry.url ||
      $('h1').first().text().trim() !== entry.title ||
      !description
    )
      throw Error('Invalid Breezy page');
    return { ...entry, description };
  }
  const post = z
    .object({
      '@type': z.literal('JobPosting'),
      identifier: z.object({ value: text }),
      description: text,
    })
    .parse(JSON.parse(structured));
  const description = htmlToText(post.description, [
    'script',
    'style',
    'iframe',
    'form',
  ]);
  if (!entry.externalId.endsWith(':' + post.identifier.value) || !description)
    throw Error('Invalid Breezy details');
  return { ...entry, description };
}
