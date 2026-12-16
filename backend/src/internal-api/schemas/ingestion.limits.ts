/** Shared bounds for HTTP bodies, field lengths, job batches and execution timing. */
export const INGESTION_LIMITS = Object.freeze({
  bodyBytes: 5 * 1024 * 1024,

  maxJobs: 1000,
  maxFetchedJobs: 10_000,
  maxIssues: 10_000,

  externalIdLength: 256,
  titleLength: 500,
  companyLength: 500,
  descriptionLength: 100_000,
  locationLength: 1000,
  urlLength: 4096,

  maxSkills: 250,
  skillLength: 128,

  issueMessageLength: 1000,

  maxSalary: 9_999_999_999.99,

  maxDurationMs: 2_147_483_647,
});
