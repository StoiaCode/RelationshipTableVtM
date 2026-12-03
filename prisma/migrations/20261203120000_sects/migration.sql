-- Sects: every sect gets its own relations table, sect page, title and accent colour.
-- Everything that existed before belongs to the Camarilla (the old spreadsheet was "The Ivory Tower").

-- 1. Sect fields: slug, title, accent
ALTER TABLE "Faction" ADD COLUMN "accent" TEXT NOT NULL DEFAULT '#a3243b',
ADD COLUMN "slug" TEXT,
ADD COLUMN "title" TEXT NOT NULL DEFAULT '';

UPDATE "Faction" SET "name" = 'Independents / Autarks' WHERE "name" = 'The Independents'
  AND NOT EXISTS (SELECT 1 FROM "Faction" WHERE "name" = 'Independents / Autarks');

UPDATE "Faction" SET
  "slug" = CASE "name"
    WHEN 'The Camarilla' THEN 'camarilla'
    WHEN 'The Anarchs' THEN 'anarchs'
    WHEN 'The Sabbat' THEN 'sabbat'
    WHEN 'Independents / Autarks' THEN 'independents'
    ELSE trim(both '-' from regexp_replace(lower("name"), '[^a-z0-9]+', '-', 'g')) || '-' || substr("id", 1, 6)
  END,
  "title" = CASE "name"
    WHEN 'The Camarilla' THEN 'The Ivory Tower of Philadelphia'
    WHEN 'The Anarchs' THEN 'The Free State of Philadelphia'
    WHEN 'The Sabbat' THEN 'The Sword of Caine in Philadelphia'
    WHEN 'Independents / Autarks' THEN 'The Unbound of Philadelphia'
    ELSE "name"
  END,
  "accent" = CASE "name"
    WHEN 'The Camarilla' THEN '#a3243b'
    WHEN 'The Anarchs' THEN '#c7652a'
    WHEN 'The Sabbat' THEN '#6b3fa0'
    WHEN 'Independents / Autarks' THEN '#2f8f83'
    ELSE '#a3243b'
  END;

-- existing data needs a Camarilla to belong to
INSERT INTO "Faction" ("id", "name", "slug", "title", "accent", "sortOrder")
SELECT 'sect_camarilla', 'The Camarilla', 'camarilla', 'The Ivory Tower of Philadelphia', '#a3243b', 1
WHERE NOT EXISTS (SELECT 1 FROM "Faction" WHERE "slug" = 'camarilla')
  AND EXISTS (SELECT 1 FROM "Character");

ALTER TABLE "Faction" ALTER COLUMN "slug" SET NOT NULL;
CREATE UNIQUE INDEX "Faction_slug_key" ON "Faction"("slug");

-- 2. Characters: current sect, and the list of sects they were ever in
ALTER TABLE "Character" ADD COLUMN "sectId" TEXT;
UPDATE "Character" SET "sectId" = (SELECT "id" FROM "Faction" WHERE "slug" = 'camarilla');

CREATE TABLE "SectMembership" (
    "sectId" TEXT NOT NULL,
    "characterId" TEXT NOT NULL,
    "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "SectMembership_pkey" PRIMARY KEY ("sectId","characterId")
);
INSERT INTO "SectMembership" ("sectId", "characterId")
SELECT "sectId", "id" FROM "Character" WHERE "sectId" IS NOT NULL;

CREATE TABLE "SectAdmin" (
    "userId" TEXT NOT NULL,
    "sectId" TEXT NOT NULL,
    CONSTRAINT "SectAdmin_pkey" PRIMARY KEY ("userId","sectId")
);

CREATE TABLE "SectExclusion" (
    "aId" TEXT NOT NULL,
    "bId" TEXT NOT NULL,
    CONSTRAINT "SectExclusion_pkey" PRIMARY KEY ("aId","bId")
);
INSERT INTO "SectExclusion" ("aId", "bId")
SELECT a."id", c."id" FROM "Faction" a, "Faction" c WHERE a."slug" = 'anarchs' AND c."slug" = 'camarilla';

-- 3. Participation, relations and sect views belong to a sect
ALTER TABLE "Participation" ADD COLUMN "sectId" TEXT;
UPDATE "Participation" SET "sectId" = (SELECT "id" FROM "Faction" WHERE "slug" = 'camarilla');
ALTER TABLE "Participation" ALTER COLUMN "sectId" SET NOT NULL;
ALTER TABLE "Participation" DROP CONSTRAINT "Participation_pkey",
ADD CONSTRAINT "Participation_pkey" PRIMARY KEY ("monthKey", "sectId", "characterId");

DROP INDEX "Entry_monthKey_fromId_toId_key";
DROP INDEX "Entry_monthKey_idx";
ALTER TABLE "Entry" ADD COLUMN "sectId" TEXT;
UPDATE "Entry" SET "sectId" = (SELECT "id" FROM "Faction" WHERE "slug" = 'camarilla');
ALTER TABLE "Entry" ALTER COLUMN "sectId" SET NOT NULL;
CREATE INDEX "Entry_monthKey_sectId_idx" ON "Entry"("monthKey", "sectId");
CREATE UNIQUE INDEX "Entry_monthKey_sectId_fromId_toId_key" ON "Entry"("monthKey", "sectId", "fromId", "toId");

DROP INDEX "FactionEntry_monthKey_characterId_factionId_key";
ALTER TABLE "FactionEntry" ADD COLUMN "sectId" TEXT;
UPDATE "FactionEntry" SET "sectId" = (SELECT "id" FROM "Faction" WHERE "slug" = 'camarilla');
ALTER TABLE "FactionEntry" ALTER COLUMN "sectId" SET NOT NULL;
CREATE UNIQUE INDEX "FactionEntry_monthKey_sectId_characterId_factionId_key" ON "FactionEntry"("monthKey", "sectId", "characterId", "factionId");

-- 4. Foreign keys
ALTER TABLE "Character" ADD CONSTRAINT "Character_sectId_fkey" FOREIGN KEY ("sectId") REFERENCES "Faction"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "SectMembership" ADD CONSTRAINT "SectMembership_sectId_fkey" FOREIGN KEY ("sectId") REFERENCES "Faction"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SectMembership" ADD CONSTRAINT "SectMembership_characterId_fkey" FOREIGN KEY ("characterId") REFERENCES "Character"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SectAdmin" ADD CONSTRAINT "SectAdmin_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SectAdmin" ADD CONSTRAINT "SectAdmin_sectId_fkey" FOREIGN KEY ("sectId") REFERENCES "Faction"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SectExclusion" ADD CONSTRAINT "SectExclusion_aId_fkey" FOREIGN KEY ("aId") REFERENCES "Faction"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SectExclusion" ADD CONSTRAINT "SectExclusion_bId_fkey" FOREIGN KEY ("bId") REFERENCES "Faction"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Participation" ADD CONSTRAINT "Participation_sectId_fkey" FOREIGN KEY ("sectId") REFERENCES "Faction"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Entry" ADD CONSTRAINT "Entry_sectId_fkey" FOREIGN KEY ("sectId") REFERENCES "Faction"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "FactionEntry" ADD CONSTRAINT "FactionEntry_sectId_fkey" FOREIGN KEY ("sectId") REFERENCES "Faction"("id") ON DELETE CASCADE ON UPDATE CASCADE;
