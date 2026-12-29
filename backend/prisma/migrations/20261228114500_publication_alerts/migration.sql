-- Preserve deliveries, retry state and the initial key used by older workers.
BEGIN;
ALTER TABLE "notifications" ADD COLUMN "publicationKey" TEXT NOT NULL DEFAULT 'initial';
CREATE UNIQUE INDEX "notifications_jobId_channel_recipient_publicationKey_key"
  ON "notifications"("jobId", "channel", "recipient", "publicationKey");
DROP INDEX "notifications_jobId_recipient_key";
COMMIT;
