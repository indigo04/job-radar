/*
  Warnings:

  - A unique constraint covering the columns `[requestId]` on the table `scrape_runs` will be added. If there are existing duplicate values, this will fail.
  - Added the required column `leaseTokenHash` to the `scrape_runs` table without a default value. This is not possible if the table is not empty.
  - Added the required column `requestId` to the `scrape_runs` table without a default value. This is not possible if the table is not empty.

*/
-- AlterTable
ALTER TABLE "scrape_runs" ADD COLUMN     "completionHash" VARCHAR(64),
ADD COLUMN     "durationMs" INTEGER,
ADD COLUMN     "issues" JSONB,
ADD COLUMN     "jobsDuplicates" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "jobsFetched" INTEGER,
ADD COLUMN     "jobsNormalized" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "jobsRejected" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "leaseExpiresAt" TIMESTAMP(3),
ADD COLUMN     "leaseTokenHash" VARCHAR(64) NOT NULL,
ADD COLUMN     "requestId" UUID NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "scrape_runs_requestId_key" ON "scrape_runs"("requestId");

-- CreateIndex
CREATE INDEX "scrape_runs_status_leaseExpiresAt_idx" ON "scrape_runs"("status", "leaseExpiresAt");


-- Only one RUNNING scrape per source.
CREATE UNIQUE INDEX "scrape_runs_one_running_per_source"
ON "scrape_runs" ("sourceId")
WHERE "status" = 'RUNNING';

-- Lease and lifecycle consistency.
ALTER TABLE "scrape_runs"
ADD CONSTRAINT "scrape_runs_lease_state_check"
CHECK (
  (
    "status" = 'RUNNING'
    AND "leaseExpiresAt" IS NOT NULL
    AND "leaseExpiresAt" > "startedAt"
    AND "finishedAt" IS NULL
    AND "completionHash" IS NULL
  )
  OR
  (
    "status" <> 'RUNNING'
    AND "leaseExpiresAt" IS NULL
    AND "finishedAt" IS NOT NULL
    AND "finishedAt" >= "startedAt"
  )
);

-- Token hashes must be lowercase SHA-256 hex strings.
ALTER TABLE "scrape_runs"
ADD CONSTRAINT "scrape_runs_hash_format_check"
CHECK (
  "leaseTokenHash" ~ '^[a-f0-9]{64}$'
  AND (
    "completionHash" IS NULL
    OR "completionHash" ~ '^[a-f0-9]{64}$'
  )
);

-- Execution counters must be consistent.
ALTER TABLE "scrape_runs"
ADD CONSTRAINT "scrape_runs_execution_counts_check"
CHECK (
  "jobsNormalized" >= 0
  AND "jobsRejected" >= 0
  AND "jobsDuplicates" >= 0
  AND (
    (
      "jobsFetched" IS NULL
      AND "jobsNormalized" = 0
      AND "jobsRejected" = 0
      AND "jobsDuplicates" = 0
    )
    OR
    (
      "jobsFetched" IS NOT NULL
      AND "jobsFetched" >= 0
      AND "jobsFetched"::bigint =
        "jobsNormalized"::bigint +
        "jobsRejected"::bigint +
        "jobsDuplicates"::bigint
    )
  )
  AND (
    "jobsDuplicates" = 0
    OR "jobsNormalized" > 0
  )
  AND (
    "durationMs" IS NULL
    OR "durationMs" >= 0
  )
);

-- Persistence counters must be non-negative.
ALTER TABLE "scrape_runs"
ADD CONSTRAINT "scrape_runs_persistence_counts_check"
CHECK (
  "jobsFound" >= 0
  AND "jobsCreated" >= 0
  AND "jobsUpdated" >= 0
  AND "jobsSkipped" >= 0
);
