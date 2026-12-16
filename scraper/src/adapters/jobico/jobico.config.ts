/** Origin, XML endpoint and payload limits for Jobico ingestion. */
export const JOBICO_CONFIG = {
  feedUrl: 'https://jobico.io/api/feeds/jobs.xml',

  baseUrl: 'https://jobico.io',

  maxFeedBytes: 10 * 1024 * 1024,

  suggestedIntervalMinutes: 60,
} as const;
