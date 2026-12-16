import { JobSource } from '../common/enums/job.enums.js';

/** Environment strings controlling local sources, scheduling and frequency. */
export interface ScraperConfigInput {
  readonly enabledSources?: string;
  readonly schedulerEnabled?: string;
  readonly intervalMinutes?: string;
}

/** Validated settings for local collection and manual command defaults. */
export interface ScraperConfig {
  readonly enabledSources: readonly JobSource[];
  readonly schedulerEnabled: boolean;
  readonly intervalMinutes: number;
}

/**
 * Normalize and deduplicate comma-separated source names, rejecting unknown
 * providers.
 */
function parseEnabledSources(input: string | undefined): JobSource[] {
  const value = input?.trim() ?? '';

  if (!value) {
    return [];
  }

  const sources = new Set<JobSource>();

  for (const token of value.split(',')) {
    const normalized = token.trim().toUpperCase();

    const source = Object.values(JobSource).find((item) => item === normalized);

    if (source === undefined) {
      throw new Error(`Invalid SCRAPER_ENABLED_SOURCES entry: "${token}"`);
    }

    sources.add(source);
  }

  return [...sources];
}

/** Accept only explicit boolean text and default to disabled. */
function parseSchedulerEnabled(input: string | undefined): boolean {
  const value = (input ?? 'false').trim().toLowerCase();

  if (value === 'true') {
    return true;
  }

  if (value === 'false') {
    return false;
  }

  throw new Error('SCRAPER_SCHEDULER_ENABLED must be true or false');
}

/** Validate an integer delay between one minute and one day. */
function parseIntervalMinutes(input: string | undefined): number {
  const value = (input ?? '15').trim();

  if (!/^\d+$/u.test(value)) {
    throw new Error('SCRAPE_INTERVAL_MINUTES must be an integer');
  }

  const minutes = Number(value);

  if (!Number.isSafeInteger(minutes) || minutes < 1 || minutes > 1440) {
    throw new Error('SCRAPE_INTERVAL_MINUTES must be between 1 and 1440');
  }

  return minutes;
}

/**
 * Reject an enabled scheduler without sources and freeze the resulting
 * configuration.
 */
export function parseScraperConfig(input: ScraperConfigInput): ScraperConfig {
  const enabledSources = parseEnabledSources(input.enabledSources);

  const schedulerEnabled = parseSchedulerEnabled(input.schedulerEnabled);

  const intervalMinutes = parseIntervalMinutes(input.intervalMinutes);

  if (schedulerEnabled && enabledSources.length === 0) {
    throw new Error('Cannot enable scheduler without enabled sources');
  }

  return Object.freeze({
    enabledSources: Object.freeze(enabledSources),
    schedulerEnabled,
    intervalMinutes,
  });
}
