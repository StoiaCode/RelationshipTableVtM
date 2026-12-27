-- The questions of the month are the admins' own: take out the ones the previous migration came with.
-- One an admin has reworded since is theirs and stays.
CREATE TEMPORARY TABLE "_default_question" ("id" TEXT, "text" TEXT);
INSERT INTO "_default_question" VALUES
  ('default-01', 'Your haven is on fire. Who do you call?'),
  ('default-02', 'Who would you trust with your unlocked phone?'),
  ('default-03', 'Who throws the party people still talk about a year later?'),
  ('default-04', 'Who gives the worst advice with the most confidence?'),
  ('default-05', 'Who has definitely read your mail?'),
  ('default-06', 'Who would you take on a road trip to Atlantic City?'),
  ('default-07', 'Who still can''t work a smartphone?'),
  ('default-08', 'Who would you never leave alone with your ghoul?'),
  ('default-09', 'Who is the best-dressed corpse in the city?'),
  ('default-10', 'Who turns a five-minute chat at Elysium into three hours?'),
  ('default-11', 'Whose haven would you most like to see from the inside?'),
  ('default-12', 'Who could talk their way out of a traffic stop with a body in the trunk?'),
  ('default-13', 'Who would you want next to you in a bar fight?'),
  ('default-14', 'Who is secretly a softie?'),
  ('default-15', 'Who would make the best game show host?'),
  ('default-16', 'Who holds a grudge the longest?'),
  ('default-17', 'Who would you let pick your outfit for Elysium?'),
  ('default-18', 'Who is most likely to take in a stray, animal or otherwise?'),
  ('default-19', 'Whose tell-all memoir would you read first?'),
  ('default-20', 'Who would get everyone lost in the King of Prussia mall?'),
  ('default-21', 'Who would you follow into the sewers without asking why?'),
  ('default-22', 'Who would win a staring contest with a gargoyle?'),
  ('default-23', 'Who would last a week without money, a phone or a plan?'),
  ('default-24', 'Who has earned a night off?');

-- a month that already picked one asks nothing instead, unless someone has answered it
UPDATE "Month" m SET "questionId" = NULL, "questionText" = NULL
FROM "_default_question" d
WHERE m."questionId" = d."id" AND m."questionText" = d."text"
  AND NOT EXISTS (SELECT 1 FROM "QuestionAnswer" a WHERE a."monthKey" = m."key");

DELETE FROM "Question" q USING "_default_question" d WHERE q."id" = d."id" AND q."text" = d."text";

DROP TABLE "_default_question";
