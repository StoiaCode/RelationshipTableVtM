-- Relation types get a tone, used by the Stats page to tell positive from negative feelings.
CREATE TYPE "Tone" AS ENUM ('POSITIVE', 'NEUTRAL', 'NEGATIVE');

ALTER TABLE "RelationType" ADD COLUMN "tone" "Tone" NOT NULL DEFAULT 'NEUTRAL';

-- Defaults for the types from the original spreadsheet; admins can change them on the Admin page.
UPDATE "RelationType" SET "tone" = 'POSITIVE'
  WHERE "name" IN ('Friend', 'Best Friend', 'Romantic', 'Family', 'Respect');
UPDATE "RelationType" SET "tone" = 'NEGATIVE'
  WHERE "name" IN ('Anxious of', 'Afraid of', 'Dislike', 'Rival', 'Hateful');
