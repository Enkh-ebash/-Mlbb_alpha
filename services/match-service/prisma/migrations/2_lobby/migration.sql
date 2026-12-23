-- AlterTable
ALTER TABLE "matches" ADD COLUMN "phase" TEXT NOT NULL DEFAULT 'LIVE',
ADD COLUMN "readyA" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "readyB" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "readyDeadline" TIMESTAMP(3),
ADD COLUMN "turnUserId" TEXT,
ADD COLUMN "turnDeadline" TIMESTAMP(3),
ADD COLUMN "cancelReason" TEXT;

-- CreateTable
CREATE TABLE "match_bans" (
    "id" TEXT NOT NULL,
    "matchId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "heroId" TEXT NOT NULL,
    "heroName" TEXT NOT NULL,
    "heroImage" TEXT,
    "order" INTEGER NOT NULL,
    "auto" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "match_bans_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "match_bans_matchId_order_key" ON "match_bans"("matchId", "order");

-- CreateIndex
CREATE UNIQUE INDEX "match_bans_matchId_heroId_key" ON "match_bans"("matchId", "heroId");

-- AddForeignKey
ALTER TABLE "match_bans" ADD CONSTRAINT "match_bans_matchId_fkey" FOREIGN KEY ("matchId") REFERENCES "matches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
