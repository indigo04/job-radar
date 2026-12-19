import { load } from 'cheerio';
import { buildDjinniUrl } from '../adapters/djinni/djinni-url.builder.js';
import { DOU_CONFIG } from '../adapters/dou/dou.config.js';
import { JobSource } from '../common/enums/job.enums.js';
import type { HttpService } from '../http/http.service.js';

// DOU's remote feed covers all professions. This hint never filters a full import.
const developerTitle =
  /front[\s-]?end|full[\s-]?stack|backend|java\s?script|typescript|\b(?:js|ts|web|node|nest|react|next|vue|angular)\b|web3|blockchain|solidity|smart contract|блокчейн|розробник/iu;

/** Read only stable public posting IDs. Feed URLs are fixed, never followed from XML. */
export async function feedSignal(
  source: JobSource,
  http: Pick<HttpService, 'getXml'>,
): Promise<string[]> {
  const djinni = source === JobSource.DJINNI;
  const url = djinni
    ? new URL(buildDjinniUrl())
    : new URL('/vacancies/feeds/?remote', DOU_CONFIG.baseUrl);
  if (djinni) url.pathname = '/jobs/rss/';
  const xml = await http.getXml(url.href, 4 * 1024 * 1024);
  const $ = load(xml, { xmlMode: true });
  if (!$('rss > channel').length) throw new Error('Invalid vacancy feed');
  const ids = new Set<string>();
  for (const item of $('channel > item')) {
    if (!djinni && !developerTitle.test($(item).find('title').text())) continue;
    const link = $(item).find('link').text();
    const match = (djinni ? /\/jobs\/(\d+)/u : /\/vacancies\/(\d+)/u).exec(
      link,
    );
    if (match) ids.add(match[1]);
  }
  return [...ids];
}
