/// <reference lib="esnext.temporal" />
import { load } from 'cheerio';
import { z } from 'zod';
import { normalizeText } from '../../common/utils/normalize-text.js';
import { normalizeCategoryFromTitle } from '../../common/normalizers/category.normalizer.js';
import { JobCategory } from '../../common/enums/job.enums.js';
import type { TextListing } from '../listing.normalizer.js';

const id = z.int().positive();
const text = z.string().trim().min(1);
const amount = z.number().nonnegative().nullish();
const search = z.object({
  start: z.int().nonnegative(),
  total: z.int().nonnegative(),
  errorMessage: z.literal('').nullish(),
  documents: z.array(z.object({ id, name: text })),
});
const details = z.object({
  id,
  notebookId: id,
  name: text,
  companyName: text,
  description: text,
  cityName: z.string().nullish(),
  date: z.string().nullish(),
  salary: amount,
  salaryFrom: amount,
  salaryTo: amount,
  clusters: z
    .array(z.object({ groups: z.array(z.object({ name: text })) }))
    .nullish(),
});

/** Ignore promoted and domain-only matches before requesting full descriptions. */
function developer(title: string): boolean {
  if (
    /викладач|преподавател|вчител|\b(?:instructor|teacher|tutor)\b/iu.test(
      title,
    )
  )
    return false;
  const role = normalizeCategoryFromTitle(title);
  if (role !== undefined) return role !== JobCategory.OTHER;
  return (
    /\b(?:developer|programmer|software engineer|web engineer|react|javascript|typescript|node\.?js|nestjs)\b|розробни[кц]|програміст|разработчик/iu.test(
      title,
    ) &&
    !/\b(?:manager|analyst|designer|lead generation|support|sdet|test automation|lawyer)\b|менеджер|аналітик/iu.test(
      title,
    )
  );
}

/** Check the offset so a repeated page cannot silently hide newer listings. */
export function searchPage(value: unknown, offset: number) {
  const page = search.parse(value);
  if (page.start !== offset || (!page.documents.length && page.total > offset))
    throw new Error('Invalid Robota.ua search offset or empty page');
  return {
    ids: page.documents
      .filter((item) => developer(item.name))
      .map((item) => item.id),
    more: offset + page.documents.length < page.total,
  };
}

/** Normalize the API's UAH values. Zero means undisclosed, including for one-sided bounds. */
function salary(job: z.infer<typeof details>): string | undefined {
  const low = job.salaryFrom;
  const high = job.salaryTo;
  if (low && high) return low + '-' + high + ' UAH';
  if (low) return 'from ' + low + ' UAH';
  if (high) return 'up to ' + high + ' UAH';
  return job.salary ? job.salary + ' UAH' : undefined;
}

/** Map named features only. A city or an unfamiliar schedule code cannot establish attendance. */
function features(groups: string[]) {
  const remote = groups.some((v) => /удал[её]нн|віддален|дистанційн/iu.test(v));
  const hybrid = groups.some((v) => /гібрид|гибрид/iu.test(v));
  const full = groups.some((v) =>
    /^(?:полная занятость|повна зайнятість)$/iu.test(v),
  );
  const part = groups.some((v) =>
    /^(?:неполная занятость|неповна зайнятість)$/iu.test(v),
  );
  return {
    locationTypeText: hybrid ? 'hybrid' : remote ? 'remote' : undefined,
    employmentTypeText:
      full === part ? undefined : full ? 'full-time' : 'part-time',
  };
}

/** Retain only public vacancy fields. Ignore contact, tracking and geolocation properties. */
export function parseRobotaJob(
  value: unknown,
  expected: number,
): TextListing | undefined {
  const header = z
    .object({ id: z.literal(expected), isActive: z.boolean() })
    .parse(value);
  if (!header.isActive) return;
  const job = details.parse(value);
  if (!developer(job.name)) return;
  const $ = load(job.description);
  $('script,style,noscript,iframe').remove();
  $('p,li,div,br,h1,h2,h3,h4,tr').after('\n');
  const description = normalizeText($('body').text()).replace(
    /\n{3,}/gu,
    '\n\n',
  );
  if (!description) throw new Error('Missing Robota.ua vacancy description');
  const groups =
    job.clusters?.flatMap((c) => c.groups.map((g) => g.name)) ?? [];
  return {
    externalId: String(job.id),
    title: job.name,
    company: job.companyName,
    url: 'https://robota.ua/company' + job.notebookId + '/vacancy' + job.id,
    city: job.cityName?.trim(),
    salaryText: salary(job),
    description,
    // Offset-free timestamps are Kyiv wall time. Use the day-specific UTC offset, including DST.
    publishedAt: publication(job.date),
    ...features(groups),
  };
}

/** Resolve local civil time independently of the runner's time zone. */
function publication(date: string | null | undefined) {
  if (!date) return;
  if (z.iso.datetime({ offset: true }).safeParse(date).success) return date;
  const local = z.iso.datetime({ local: true }).parse(date);
  return Temporal.PlainDateTime.from(local)
    .toZonedDateTime('Europe/Kyiv')
    .toInstant()
    .toString({ smallestUnit: 'millisecond' });
}
