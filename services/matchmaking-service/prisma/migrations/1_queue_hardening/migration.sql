-- AlterEnum
ALTER TYPE "QueueStatus" ADD VALUE IF NOT EXISTS 'DONE';

-- AlterTable
ALTER TABLE "queue_entries" ADD COLUMN "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "queue_entries" ADD COLUMN "matchCreated" BOOLEAN NOT NULL DEFAULT false;

-- Matches that already existed before this migration were created successfully.
UPDATE "queue_entries" SET "matchCreated" = true WHERE "status" = 'MATCHED';

-- Keep only the newest SEARCHING entry per user, cancel the rest (so the unique index can be created).
UPDATE "queue_entries" SET "status" = 'CANCELLED'
WHERE "status" = 'SEARCHING'
  AND "id" NOT IN (
    SELECT DISTINCT ON ("userId") "id" FROM "queue_entries"
    WHERE "status" = 'SEARCHING'
    ORDER BY "userId", "queuedAt" DESC
  );

-- A user can have at most ONE active search (fixes the double-click / parallel-request race).
CREATE UNIQUE INDEX "one_searching_entry_per_user" ON "queue_entries"("userId") WHERE "status" = 'SEARCHING';
