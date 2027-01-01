BEGIN;
-- Existing runs are historical evidence, never a reason to page the owner on deploy.
ALTER TABLE "sources"
  ADD COLUMN "failureCount" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "failureSince" TIMESTAMP(3),
  ADD CONSTRAINT "sources_failure_state_check" CHECK (
    ("failureCount" = 0 AND "failureSince" IS NULL) OR
    ("failureCount" > 0 AND "failureSince" IS NOT NULL)
  );

ALTER TABLE "notifications"
  ALTER COLUMN "jobId" DROP NOT NULL,
  ADD COLUMN "sourceRunId" TEXT,
  ADD CONSTRAINT "notifications_sourceRunId_fkey"
    FOREIGN KEY ("sourceRunId") REFERENCES "scrape_runs"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "notifications_subject_check" CHECK (
    ("jobId" IS NOT NULL AND "sourceRunId" IS NULL) OR
    ("jobId" IS NULL AND "sourceRunId" IS NOT NULL AND "channel" = 'TELEGRAM')
  );
CREATE UNIQUE INDEX "notifications_sourceRunId_key" ON "notifications"("sourceRunId");
COMMIT;
