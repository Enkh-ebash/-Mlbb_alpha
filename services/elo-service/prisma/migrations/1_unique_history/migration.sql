-- Remove duplicate history rows (keep the oldest) so the unique index can be created.
DELETE FROM "elo_history" a
USING "elo_history" b
WHERE a."matchId" = b."matchId" AND a."userId" = b."userId" AND a."id" > b."id";

-- CreateIndex
CREATE UNIQUE INDEX "elo_history_matchId_userId_key" ON "elo_history"("matchId", "userId");
