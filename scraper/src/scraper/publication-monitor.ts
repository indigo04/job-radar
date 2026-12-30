import { Inject, Injectable, Logger } from '@nestjs/common';
import { load } from 'cheerio';
import { BackendApiClientService } from '../backend-api/backend-api-client.service.js';
import type {
  PublicationSource,
  PublicationReport,
} from '../backend-api/publication-check.schema.js';
import { delay } from '../common/utils/delay.js';
import { HttpService } from '../http/http.service.js';

const paths = {
  DJINNI: /^https:\/\/djinni\.co\/jobs\/(\d+)(?:-[a-z0-9-]+)?\/$/iu,
  DOU: /^https:\/\/jobs\.dou\.ua\/companies\/[\w-]+\/vacancies\/(\d+)\/$/iu,
};

/** Only trust a provider marker in the original title, never mentions in the description. */
export function inspectListing(
  source: PublicationSource,
  title: string,
  html: string,
): 'CLOSED' | 'LISTED' | 'UNKNOWN' {
  const heading = load(html)('h1').first();
  const text = heading.text().replace(/\s+/gu, ' ').trim();
  const expected = title.replace(/\s+/gu, ' ').trim();
  if (text === expected) return 'LISTED';
  if (source === 'DOU')
    return text.replace(/\s+\(вакансія неактивна\)$/iu, '') === expected
      ? 'CLOSED'
      : 'UNKNOWN';
  const badge = heading.find('.badge').text().trim();
  if (
    /^(?:Неактивна|Inactive)$/iu.test(badge) &&
    text === expected + ' ' + badge
  )
    return 'CLOSED';
  return 'UNKNOWN';
}

/** Bound optional traffic and isolate page failures from committed scrape results. */
@Injectable()
export class PublicationMonitor {
  private readonly logger = new Logger(PublicationMonitor.name);
  constructor(
    @Inject(BackendApiClientService)
    private readonly api: Pick<
      BackendApiClientService,
      'duePublications' | 'reportPublications'
    >,
    @Inject(HttpService) private readonly http: Pick<HttpService, 'getListing'>,
  ) {}

  /** Stop this provider on the first transport error, including rate limits. */
  async review(source: PublicationSource): Promise<void> {
    try {
      const { targets } = await this.api.duePublications(source);
      const checks: PublicationReport['checks'] = [];
      for (const target of targets) {
        if (paths[source].exec(target.url)?.[1] !== target.externalId) {
          checks.push({ ...target, result: 'UNKNOWN' });
          continue;
        }
        await delay(2000);
        try {
          const html = await this.http.getListing(target.url);
          checks.push({
            ...target,
            result: inspectListing(source, target.title, html),
          });
        } catch {
          checks.push({ ...target, result: 'UNKNOWN' });
          break;
        }
      }
      if (checks.length) {
        const { applied } = await this.api.reportPublications({
          source,
          checks,
        });
        this.logger.log({
          event: 'publications.checked',
          source,
          applied,
          results: checks.map((check) => check.result),
        });
      }
    } catch {
      this.logger.warn({ event: 'publications.check_failed', source });
    }
  }
}
