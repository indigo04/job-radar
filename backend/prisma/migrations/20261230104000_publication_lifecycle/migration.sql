-- Existing publication status and notification history remain unchanged.
BEGIN;
CREATE TYPE "PublicationCheck" AS ENUM ('LISTED', 'CLOSED', 'UNKNOWN');
ALTER TABLE "jobs"
  ADD COLUMN "statusCheckedAt" TIMESTAMP(3),
  ADD COLUMN "statusCheckResult" "PublicationCheck";
CREATE INDEX "jobs_sourceId_isActive_statusCheckedAt_lastSeenAt_idx"
  ON "jobs" ("sourceId","isActive","statusCheckedAt","lastSeenAt");
COMMIT;
