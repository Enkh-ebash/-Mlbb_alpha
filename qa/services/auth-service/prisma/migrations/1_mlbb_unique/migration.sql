-- One MLBB account (id + zone) may be linked to only one platform user.
-- Drop older duplicates first so the unique index can be created.
DELETE FROM "mlbb_profiles" a
USING "mlbb_profiles" b
WHERE a."mlbbId" = b."mlbbId" AND a."zoneId" = b."zoneId" AND a."id" > b."id";

-- CreateIndex
CREATE UNIQUE INDEX "mlbb_profiles_mlbbId_zoneId_key" ON "mlbb_profiles"("mlbbId", "zoneId");
