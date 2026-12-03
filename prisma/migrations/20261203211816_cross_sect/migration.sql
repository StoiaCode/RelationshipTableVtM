-- AlterTable
ALTER TABLE "Character" ADD COLUMN     "crossOptIn" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "CrossEntry" (
    "id" TEXT NOT NULL,
    "monthKey" TEXT NOT NULL,
    "fromId" TEXT NOT NULL,
    "toId" TEXT NOT NULL,
    "text" TEXT NOT NULL DEFAULT '',
    "revealed" BOOLEAN NOT NULL DEFAULT false,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CrossEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CrossEntryType" (
    "entryId" TEXT NOT NULL,
    "typeId" TEXT NOT NULL,

    CONSTRAINT "CrossEntryType_pkey" PRIMARY KEY ("entryId","typeId")
);

-- CreateIndex
CREATE INDEX "CrossEntry_monthKey_idx" ON "CrossEntry"("monthKey");

-- CreateIndex
CREATE UNIQUE INDEX "CrossEntry_monthKey_fromId_toId_key" ON "CrossEntry"("monthKey", "fromId", "toId");

-- AddForeignKey
ALTER TABLE "CrossEntry" ADD CONSTRAINT "CrossEntry_monthKey_fkey" FOREIGN KEY ("monthKey") REFERENCES "Month"("key") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrossEntry" ADD CONSTRAINT "CrossEntry_fromId_fkey" FOREIGN KEY ("fromId") REFERENCES "Character"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrossEntry" ADD CONSTRAINT "CrossEntry_toId_fkey" FOREIGN KEY ("toId") REFERENCES "Character"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrossEntryType" ADD CONSTRAINT "CrossEntryType_entryId_fkey" FOREIGN KEY ("entryId") REFERENCES "CrossEntry"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrossEntryType" ADD CONSTRAINT "CrossEntryType_typeId_fkey" FOREIGN KEY ("typeId") REFERENCES "RelationType"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- nobody writes a cross-sect opinion about themself
ALTER TABLE "CrossEntry" ADD CONSTRAINT "CrossEntry_not_self_check" CHECK ("fromId" <> "toId");
