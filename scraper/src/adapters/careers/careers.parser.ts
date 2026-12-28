import { load } from 'cheerio';
import { htmlToText } from '../../common/utils/html-to-text.js';
import { normalizeText } from '../../common/utils/normalize-text.js';
import { developerTitle } from '../developer-listing.js';
import type { TextListing } from '../listing.normalizer.js';

/** Each index and detail selector belongs to a known employer template. */
export const pages = [
  {
    company: 'WebbyLab',
    index: 'https://webbylab.com/vacancies/',
    path: '/vacancies/',
    section: '.section__vacancies-list',
    link: 'a.vacancy-preview',
    title: '.title',
    location: '.location',
    format: '.type',
    details: '.sidebar-content .content',
  },
  {
    company: 'Cleveroad',
    index: 'https://career.cleveroad.com/vacancies',
    path: '/vacancies/',
    section: '.jobs',
    link: 'a.job-link',
    title: '.job-title',
    location: '.job-info > div:first-child',
    format: '.job-info > div:nth-child(3)',
    details: '.job-details .w-richtext',
  },
  {
    company: 'Softjourn',
    index: 'https://softjourn.com/careers/vacancies',
    path: '/careers/vacancies/',
    section: 'main',
    link: 'a[href^="/careers/vacancies/"]',
    title: 'h3',
    location: 'span',
    format: 'p',
    details: '.careers-vacancy-description',
  },
] as const;

type Page = (typeof pages)[number];
type Card = Omit<TextListing, 'description'>;

/** Accept a single same-origin vacancy slug. Remove query and fragment before fetching. */
export function openings(page: Page, html: string): Card[] {
  const $ = load(html);
  const section = $(page.section);
  if (!section.length) throw new Error('Missing careers section');
  const cards = new Map<string, Card>();
  for (const el of section.find(page.link)) {
    const card = $(el);
    const title = normalizeText(card.find(page.title).first().text());
    if (!title) throw new Error('Missing vacancy title');
    if (!developerTitle(title)) continue;
    const url = new URL(card.attr('href') ?? '', page.index);
    const slug = url.pathname.slice(page.path.length).replace(/\/$/u, '');
    if (
      url.origin !== new URL(page.index).origin ||
      url.username ||
      url.password ||
      !url.pathname.startsWith(page.path) ||
      !/^[\w-]{1,200}$/u.test(slug)
    )
      throw new Error('Invalid career posting link');
    const format = normalizeText(card.find(page.format).first().text());
    cards.set(slug, {
      externalId: page.company + ':' + slug,
      company: page.company,
      title,
      url: url.origin + url.pathname,
      city: normalizeText(card.find(page.location).first().text()),
      locationTypeText: /\bremot(?:e|ely)\b|віддален/iu.test(format)
        ? 'remote'
        : format,
    });
  }
  return [...cards.values()];
}

/** Discard navigation, application forms and recruiter widgets from job requirements. */
export function readPosting(page: Page, card: Card, html: string): TextListing {
  const $ = load(html);
  const body = $(page.details);
  body.find('figure:has(img):has(~ p a[rel="Linkedin"])').each((_, figure) => {
    $(figure).nextAll().remove();
    $(figure).remove();
  });
  const description = htmlToText($.html(body), [
    'form',
    'script',
    'style',
    'iframe',
    'aside',
    'noscript',
  ]);
  if (!description || normalizeText($('h1').first().text()) !== card.title)
    throw new Error('Unexpected vacancy detail page');
  return { ...card, description };
}
