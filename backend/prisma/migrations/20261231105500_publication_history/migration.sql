BEGIN;
CREATE TYPE "PublicationEventKind" AS ENUM ('CLOSED', 'REOPENED', 'REPUBLISHED');
CREATE TABLE "publication_events" (
    "id" SERIAL PRIMARY KEY,
    "jobId" TEXT NOT NULL REFERENCES "jobs"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "kind" "PublicationEventKind" NOT NULL,
    "observedAt" TIMESTAMP(3) NOT NULL,
    "previousPublishedAt" TIMESTAMP(3),
    "publishedAt" TIMESTAMP(3)
);
CREATE INDEX "publication_events_jobId_observedAt_idx" ON "publication_events" ("jobId", "observedAt");

-- Preserve confirmed checks only. Rescoring and ordinary edits also change updatedAt.
INSERT INTO "publication_events" ("jobId", "kind", "observedAt")
SELECT "id", 'CLOSED', "statusCheckedAt" FROM "jobs"
WHERE NOT "isActive" AND "statusCheckResult" = 'CLOSED' AND "statusCheckedAt" IS NOT NULL;
COMMIT;
