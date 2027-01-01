-- Characters who left a sect no longer carry over into its new months. January 2027 was still copied with them:
-- take them out of the old sects' tables from January on. Earlier months stay as they were.
CREATE TEMP TABLE "_left" AS
SELECT p."monthKey", p."sectId", p."characterId"
FROM "Participation" p
JOIN "Character" c ON c."id" = p."characterId"
WHERE p."monthKey" >= '2027-01'
  AND c."sectId" IS DISTINCT FROM p."sectId"
  AND c."secondSectId" IS DISTINCT FROM p."sectId";

-- updates and questions about entries that go (title notices are about the month before: they stay)
DELETE FROM "Notice" n USING "_left" l
WHERE n."monthKey" = l."monthKey" AND n."sectId" = l."sectId" AND n."titleId" IS NULL AND l."characterId" IN (n."fromId", n."toId");
DELETE FROM "EntryQuery" q USING "_left" l
WHERE q."monthKey" = l."monthKey" AND q."sectId" = l."sectId" AND l."characterId" IN (q."fromId", q."toId");
DELETE FROM "Entry" e USING "_left" l
WHERE e."monthKey" = l."monthKey" AND e."sectId" = l."sectId" AND l."characterId" IN (e."fromId", e."toId");
DELETE FROM "FactionEntry" f USING "_left" l
WHERE f."monthKey" = l."monthKey" AND f."sectId" = l."sectId" AND f."characterId" = l."characterId";
DELETE FROM "Participation" p USING "_left" l
WHERE p."monthKey" = l."monthKey" AND p."sectId" = l."sectId" AND p."characterId" = l."characterId";

DROP TABLE "_left";
