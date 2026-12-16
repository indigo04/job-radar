-- Keep existing email records and the unique (jobId, recipient) constraint.
CREATE TYPE "NotificationChannel" AS ENUM ('EMAIL', 'TELEGRAM');
ALTER TABLE "notifications"
  ADD COLUMN "channel" "NotificationChannel" NOT NULL DEFAULT 'EMAIL',
  ADD COLUMN "body" TEXT,
  ADD COLUMN "availableAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
CREATE INDEX "notifications_channel_status_availableAt_idx"
  ON "notifications"("channel", "status", "availableAt");
