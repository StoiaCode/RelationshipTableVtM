-- Per sect: links to its table show an anonymous opinion in their preview image. Off until an admin turns it on.
ALTER TABLE "Faction" ADD COLUMN "embedOpinion" BOOLEAN NOT NULL DEFAULT false;
