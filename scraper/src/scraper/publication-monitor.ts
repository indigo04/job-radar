import { Inject, Injectable, Logger } from '@nestjs/common';
import { isAxiosError } from 'axios';
import { planVisit, type Visit } from './publication-target.js';
import {
  inspectJobico,
  inspectPage,
  inspectRobota,
  type Result,
} from './publication-evidence.js';
import { BackendApiClientService } from '../backend-api/backend-api-client.service.js';
import type {
  PublicationSource,
  PublicationReport,
} from '../backend-api/publication-check.schema.js';
import { delay } from '../common/utils/delay.js';
import { HttpService } from '../http/http.service.js';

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
    @Inject(HttpService)
    private readonly http: Pick<HttpService, 'getListing' | 'getJobicoListing'>,
  ) {}

  /** Separate provider evidence from transient transport errors. */
  private async inspect(
    source: PublicationSource,
    visit: Visit,
    target: { title: string; externalId: string },
  ): Promise<Result> {
    if (visit.kind === 'jobico')
      return inspectJobico(
        await this.http.getJobicoListing(visit.slug),
        visit.slug,
        target.title,
      );
    const body = await this.http.getListing(visit.url);
    if (visit.kind === 'robota')
      return inspectRobota(body, visit.company, target.externalId);
    return inspectPage(source, target.title, body);
  }

  /** Stop this provider on the first transport error, including rate limits. */
  async review(source: PublicationSource): Promise<void> {
    try {
      const { targets } = await this.api.duePublications(source);
      const checks: PublicationReport['checks'] = [];
      for (const target of targets) {
        const visit = planVisit(source, target.externalId, target.url);
        if (!visit) {
          checks.push({ ...target, result: 'UNKNOWN' });
          continue;
        }
        await delay(2000);
        try {
          const result = await this.inspect(source, visit, target);
          checks.push({
            ...target,
            result,
          });
        } catch (error) {
          // Only the canonical posting itself can declare permanent removal.
          if (
            visit.kind === 'page' &&
            source !== 'DOU' &&
            source !== 'DJINNI' &&
            isAxiosError(error) &&
            error.response?.status === 410
          ) {
            checks.push({ ...target, result: 'CLOSED' });
            continue;
          }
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
