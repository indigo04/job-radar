-- Only the single owner edits this versioned profile. Keep it outside ephemeral storage.
CREATE TABLE "owner_profiles" (
    "id" TEXT NOT NULL,
    "version" TEXT NOT NULL,
    "profile" JSONB NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "owner_profiles_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "owner_profiles_singleton" CHECK ("id" = 'owner')
);
