/** The owner endpoint returns stored leases only, newest first per board. */
export type SourceRun = {
  trigger: "LOCAL" | "GITHUB_ACTIONS" | "MANUAL";
  status: "SUCCESS" | "PARTIAL" | "FAILED" | "RUNNING" | "SKIPPED";
  startedAt: string;
  finishedAt: string | null;
  jobsNormalized: number;
  jobsRejected: number;
  jobsCreated: number;
  code: string | null;
  httpStatus: number | null;
};

export type SourceHealth = {
  name: string;
  lastSuccessAt: string | null;
  runs: SourceRun[];
};

/** Point-in-time measurements. Process memory is independent of provider billing. */
export type SystemHealth = {
  measuredAt: string;
  lastAutomaticAt: string | null;
  databaseBytes: number;
  databaseMs: number;
  memoryBytes: number;
  uptimeSeconds: number;
};
