BEGIN;
-- Keep the three kinds of deliveries disjoint, including existing vacancy rows.
ALTER TABLE "notifications"
  ADD COLUMN "isMonitor" BOOLEAN NOT NULL DEFAULT false,
  DROP CONSTRAINT "notifications_subject_check",
  ADD CONSTRAINT "notifications_subject_check" CHECK (
    ("jobId" IS NOT NULL AND "sourceRunId" IS NULL AND NOT "isMonitor") OR
    ("jobId" IS NULL AND "channel" = 'TELEGRAM' AND
      (("sourceRunId" IS NOT NULL) <> "isMonitor"))
  );

-- The detector and the two runners serialize transitions on this one row.
CREATE TABLE "scraper_monitor" (
  "id" INTEGER PRIMARY KEY CHECK ("id" = 1),
  "lastResultAt" TIMESTAMP(3),
  "offline" BOOLEAN NOT NULL DEFAULT false,
  "eventId" TEXT REFERENCES "notifications"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "scraper_monitor_eventId_key" ON "scraper_monitor"("eventId");

-- Ignore manual imports and leases closed by the server without a result.
INSERT INTO "scraper_monitor" ("id", "lastResultAt")
SELECT 1, max("finishedAt") FROM "scrape_runs"
WHERE "trigger" IN ('LOCAL', 'GITHUB_ACTIONS') AND "completionHash" IS NOT NULL;
COMMIT;
