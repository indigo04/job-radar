-- Unauthenticated attempts have a state; authenticated sessions belong to one user.
CREATE TABLE "owner_sessions" (
    "tokenHash" TEXT PRIMARY KEY,
    "state" TEXT,
    "userId" TEXT REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "owner_sessions_kind" CHECK (("state" IS NULL) <> ("userId" IS NULL))
);
CREATE INDEX "owner_sessions_expiresAt_idx" ON "owner_sessions"("expiresAt");
