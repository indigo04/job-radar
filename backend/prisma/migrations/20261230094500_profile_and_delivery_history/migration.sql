-- Keep existing profiles and delivery states intact on upgrade.
BEGIN;
ALTER TABLE "owner_profiles" ADD COLUMN "history" JSONB NOT NULL DEFAULT '[]';
ALTER TABLE "notifications" ADD COLUMN "manualRetryAt" TIMESTAMP(3);
COMMIT;
