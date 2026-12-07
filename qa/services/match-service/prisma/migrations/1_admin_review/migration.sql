-- AlterTable
ALTER TABLE "match_results" ADD COLUMN "eloAppliedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "moderator_reviews" ADD COLUMN "winnerId" TEXT;

-- Already-approved results were applied before this column existed.
UPDATE "match_results" SET "eloAppliedAt" = "submittedAt" WHERE "status" = 'APPROVED';

-- Remove duplicate stat rows (keep the oldest) so the unique index can be created.
DELETE FROM "match_player_stats" a
USING "match_player_stats" b
WHERE a."matchId" = b."matchId" AND a."userId" = b."userId" AND a."id" > b."id";

-- CreateIndex
CREATE UNIQUE INDEX "match_player_stats_matchId_userId_key" ON "match_player_stats"("matchId", "userId");
