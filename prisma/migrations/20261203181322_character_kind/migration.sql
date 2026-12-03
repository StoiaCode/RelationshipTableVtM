-- Character kind (Kindred, ghoul, mortal). Ghouls and mortals can be around a second sect at the same time.
-- Everyone who exists now is Kindred; players change it on "My characters".

-- CreateEnum
CREATE TYPE "CharacterKind" AS ENUM ('KINDRED', 'GHOUL', 'MORTAL');

-- AlterTable
ALTER TABLE "Character" ADD COLUMN     "kind" "CharacterKind" NOT NULL DEFAULT 'KINDRED',
ADD COLUMN     "secondSectId" TEXT;

-- AddForeignKey
ALTER TABLE "Character" ADD CONSTRAINT "Character_secondSectId_fkey" FOREIGN KEY ("secondSectId") REFERENCES "Faction"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Safety net for what the app already checks: only ghouls and mortals have a second sect, and it isn't their first.
ALTER TABLE "Character" ADD CONSTRAINT "Character_secondSect_check"
  CHECK ("secondSectId" IS NULL OR ("kind" <> 'KINDRED' AND "secondSectId" <> "sectId"));
