-- AlterEnum
ALTER TYPE "NoticeKind" ADD VALUE 'TITLE';

-- AlterTable
ALTER TABLE "Month" ADD COLUMN     "titlesAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "Notice" ADD COLUMN     "titleId" TEXT;

-- CreateTable
CREATE TABLE "TitleRule" (
    "scope" TEXT NOT NULL,
    "rule" TEXT NOT NULL,
    "title" TEXT NOT NULL,

    CONSTRAINT "TitleRule_pkey" PRIMARY KEY ("scope","rule")
);

-- CreateTable
CREATE TABLE "Title" (
    "id" TEXT NOT NULL,
    "monthKey" TEXT NOT NULL,
    "sectId" TEXT NOT NULL,
    "characterId" TEXT NOT NULL,
    "rule" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "count" INTEGER NOT NULL,
    "shared" BOOLEAN NOT NULL DEFAULT false,
    "hidden" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Title_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Title_characterId_idx" ON "Title"("characterId");

-- CreateIndex
CREATE UNIQUE INDEX "Title_monthKey_sectId_rule_characterId_key" ON "Title"("monthKey", "sectId", "rule", "characterId");

-- AddForeignKey
ALTER TABLE "Notice" ADD CONSTRAINT "Notice_titleId_fkey" FOREIGN KEY ("titleId") REFERENCES "Title"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Title" ADD CONSTRAINT "Title_monthKey_fkey" FOREIGN KEY ("monthKey") REFERENCES "Month"("key") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Title" ADD CONSTRAINT "Title_sectId_fkey" FOREIGN KEY ("sectId") REFERENCES "Faction"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Title" ADD CONSTRAINT "Title_characterId_fkey" FOREIGN KEY ("characterId") REFERENCES "Character"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Default titles; admins can rename them or switch them off, for all sects or one.
INSERT INTO "TitleRule" ("scope", "rule", "title") VALUES
    ('default', 'loved', 'Most Beloved'),
    ('default', 'hated', 'Most Hated'),
    ('default', 'loving', 'Biggest Heart'),
    ('default', 'hater', 'Biggest Bully');
INSERT INTO "TitleRule" ("scope", "rule", "title")
    SELECT 'default', 'got:' || "id", 'Biggest Slut' FROM "RelationType" WHERE "name" IN ('Romantic', 'Romance', 'Romantic Interest');
