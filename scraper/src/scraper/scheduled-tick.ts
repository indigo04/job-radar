import { Logger } from '@nestjs/common';
import { readFile, rename, writeFile } from 'node:fs/promises';
import { z } from 'zod';
import { JobSource } from '../common/enums/job.enums.js';
import type { HttpService } from '../http/http.service.js';
import type { ScraperService } from './scraper.service.js';
import { feedSignal } from './feed-signal.js';

const log = new Logger('ScheduledTick');
const minute = 60_000;
const checkpoint = z.object({
  ids: z.array(z.string()),
  checked: z.number(),
  retryAt: z.number(),
});

/** Losing the private RSS checkpoint only costs a new freshness check. */
async function restore(path: string) {
  try {
    return checkpoint.parse(JSON.parse(await readFile(path, 'utf8')));
  } catch {
    return { ids: [], checked: 0, retryAt: 0 };
  }
}

/**
 * Poll two small public feeds without waking PostgreSQL on quiet ticks.
 * The cache records hints only. A complete adapter run still requires a backend lease.
 */
async function watch(
  source: JobSource,
  scraper: Pick<ScraperService, 'execute'>,
  http: Pick<HttpService, 'getXml'>,
  now: number,
) {
  const path = '.jobradar-' + source + '.json';
  const state = await restore(path);
  if (now < state.retryAt) return true;
  const due =
    Math.floor(now / (20 * minute)) !==
    Math.floor(state.checked / (20 * minute));
  let ok = true;
  try {
    // Only Djinni and DOU have RSS hints. Other boards use the regular window.
    const ids =
      source === JobSource.DOU || source === JobSource.DJINNI
        ? await feedSignal(source, http)
        : [];
    const changed =
      state.checked !== 0 && ids.some((id) => !state.ids.includes(id));
    if (!due && !changed) {
      log.log({ event: 'scrape.feed.unchanged', source });
      return true;
    }
    const run = await scraper.execute({
      sources: [source],
      trigger: 'LOCAL',
      minimumAgeMinutes: changed ? 3 : 15,
    });
    const result = run.sourceResults[0];
    if (result.status === 'SUCCESS') {
      state.ids = ids;
      state.checked = now;
    } else if (result.status === 'SKIPPED') {
      // Keep unseen IDs pending when a concurrent run might have missed them.
      if (result.skipReason === 'FRESH' && !changed) {
        state.ids = ids;
        state.checked = now;
      }
      if (result.skipReason === 'DISABLED') state.retryAt = now + 20 * minute;
    } else {
      ok = false;
    }
  } catch {
    log.warn({ event: 'scrape.feed.failed', source });
    ok = false;
  }
  if (!ok) state.retryAt = now + 15 * minute;
  await writeFile(path + '.tmp', JSON.stringify(state), { mode: 0o600 });
  await rename(path + '.tmp', path);
  return ok;
}

/** Run once and exit. Fresh or leased sources are successful no-ops, partial writes are failures. */
export async function runTick(
  mode: 'WATCH' | 'FALLBACK',
  sources: readonly JobSource[],
  scraper: Pick<ScraperService, 'execute'>,
  http: Pick<HttpService, 'getXml'>,
) {
  if (
    !sources.length ||
    sources.some(
      (s) =>
        s !== JobSource.DJINNI &&
        s !== JobSource.DOU &&
        s !== JobSource.ROBOTA_UA &&
        s !== JobSource.ASHBY_WEB3 &&
        s !== JobSource.LEVER_WEB3 &&
        s !== JobSource.JOBICO &&
        s !== JobSource.CAREERS &&
        s !== JobSource.WEB3_CAREER &&
        s !== JobSource.FIND_WEB3,
    )
  )
    throw new Error(
      'Configure DJINNI, DOU, ROBOTA_UA, ASHBY_WEB3, LEVER_WEB3, JOBICO, CAREERS, WEB3_CAREER or FIND_WEB3 for scheduled ticks',
    );
  if (mode === 'FALLBACK') {
    const run = await scraper.execute({
      sources,
      trigger: 'GITHUB_ACTIONS',
      minimumAgeMinutes: 15,
    });
    // Export only enum values and numeric HTTP statuses to the public Actions log.
    for (const result of run.sourceResults) {
      if (result.status === 'FAILED' || result.status === 'PARTIAL') {
        const issue = result.issues[0];
        console.log(
          'JOBRADAR_SOURCE',
          result.source,
          result.status,
          issue?.code ?? 'UNKNOWN',
          issue?.httpStatus ?? 0,
        );
      }
    }
    return run.counts.sources.failed === 0 && run.counts.sources.partial === 0;
  }
  const now = Date.now();
  let ok = true;
  for (const source of sources) {
    if (!(await watch(source, scraper, http, now))) ok = false;
  }
  return ok;
}
