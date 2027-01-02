-- Keep a single private marker per owner and current publication.
CREATE TABLE "opened_publications" (
  "userId" TEXT NOT NULL REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "jobId" TEXT NOT NULL REFERENCES "jobs"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  PRIMARY KEY ("userId", "jobId")
);
CREATE INDEX "opened_publications_jobId_idx" ON "opened_publications" ("jobId");
