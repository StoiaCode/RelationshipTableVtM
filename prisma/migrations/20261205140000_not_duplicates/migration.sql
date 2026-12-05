-- CreateTable
CREATE TABLE "NotDuplicate" (
    "aId" TEXT NOT NULL,
    "bId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "NotDuplicate_pkey" PRIMARY KEY ("aId","bId")
);

-- AddForeignKey
ALTER TABLE "NotDuplicate" ADD CONSTRAINT "NotDuplicate_aId_fkey" FOREIGN KEY ("aId") REFERENCES "Character"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "NotDuplicate" ADD CONSTRAINT "NotDuplicate_bId_fkey" FOREIGN KEY ("bId") REFERENCES "Character"("id") ON DELETE CASCADE ON UPDATE CASCADE;

