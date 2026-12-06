-- Relationship types can be paired with the type that means the same from the other side.
ALTER TABLE "RelationType" ADD COLUMN "oppositeId" TEXT;
CREATE UNIQUE INDEX "RelationType_oppositeId_key" ON "RelationType"("oppositeId");
ALTER TABLE "RelationType" ADD CONSTRAINT "RelationType_oppositeId_fkey" FOREIGN KEY ("oppositeId") REFERENCES "RelationType"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Every family type reads "I am ___ of them": the two that could be read either way get renamed
-- (only where the old name is still there and the new one isn't taken).
UPDATE "RelationType" SET "name" = 'Sire of'
  WHERE "name" = 'Sired' AND NOT EXISTS (SELECT 1 FROM "RelationType" WHERE "name" = 'Sire of');
UPDATE "RelationType" SET "name" = 'Domitor of'
  WHERE "name" = 'Domitor' AND NOT EXISTS (SELECT 1 FROM "RelationType" WHERE "name" = 'Domitor of');

-- and are paired with their other side
UPDATE "RelationType" a SET "oppositeId" = b."id"
  FROM "RelationType" b
  WHERE (a."name", b."name") IN (('Sire of', 'Childe of'), ('Childe of', 'Sire of'), ('Domitor of', 'Ghoul of'), ('Ghoul of', 'Domitor of'));
