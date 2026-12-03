-- CreateEnum
CREATE TYPE "QueryReason" AS ENUM ('WRONG_CHARACTER', 'NEVER_MET', 'UNCLEAR');

-- CreateEnum
CREATE TYPE "QueryClose" AS ENUM ('CHANGED', 'KEPT');

-- AlterEnum
ALTER TYPE "NoticeKind" ADD VALUE 'QUERY';

-- AlterTable
ALTER TABLE "Notice" ADD COLUMN     "queryId" TEXT;

-- CreateTable
CREATE TABLE "EntryQuery" (
    "id" TEXT NOT NULL,
    "monthKey" TEXT NOT NULL,
    "sectId" TEXT,
    "scope" TEXT NOT NULL,
    "fromId" TEXT NOT NULL,
    "toId" TEXT NOT NULL,
    "reason" "QueryReason" NOT NULL,
    "askedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "closedAt" TIMESTAMP(3),
    "closedAs" "QueryClose",

    CONSTRAINT "EntryQuery_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "EntryQuery_monthKey_scope_fromId_toId_key" ON "EntryQuery"("monthKey", "scope", "fromId", "toId");

-- AddForeignKey
ALTER TABLE "Notice" ADD CONSTRAINT "Notice_queryId_fkey" FOREIGN KEY ("queryId") REFERENCES "EntryQuery"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EntryQuery" ADD CONSTRAINT "EntryQuery_monthKey_fkey" FOREIGN KEY ("monthKey") REFERENCES "Month"("key") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EntryQuery" ADD CONSTRAINT "EntryQuery_sectId_fkey" FOREIGN KEY ("sectId") REFERENCES "Faction"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EntryQuery" ADD CONSTRAINT "EntryQuery_fromId_fkey" FOREIGN KEY ("fromId") REFERENCES "Character"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EntryQuery" ADD CONSTRAINT "EntryQuery_toId_fkey" FOREIGN KEY ("toId") REFERENCES "Character"("id") ON DELETE CASCADE ON UPDATE CASCADE;
