-- Question of the month: a list the admins keep, the one asked in each month, and one answer per account.
CREATE TABLE "Question" (
    "id" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Question_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "Month" ADD COLUMN "questionId" TEXT, ADD COLUMN "questionText" TEXT;

CREATE TABLE "QuestionAnswer" (
    "monthKey" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "characterId" TEXT NOT NULL,

    CONSTRAINT "QuestionAnswer_pkey" PRIMARY KEY ("monthKey","userId")
);

ALTER TABLE "Month" ADD CONSTRAINT "Month_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "Question"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "QuestionAnswer" ADD CONSTRAINT "QuestionAnswer_monthKey_fkey" FOREIGN KEY ("monthKey") REFERENCES "Month"("key") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "QuestionAnswer" ADD CONSTRAINT "QuestionAnswer_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "QuestionAnswer" ADD CONSTRAINT "QuestionAnswer_characterId_fkey" FOREIGN KEY ("characterId") REFERENCES "Character"("id") ON DELETE CASCADE ON UPDATE CASCADE;

INSERT INTO "Question" ("id", "text", "sortOrder") VALUES
  ('default-01', 'Your haven is on fire. Who do you call?', 101),
  ('default-02', 'Who would you trust with your unlocked phone?', 102),
  ('default-03', 'Who throws the party people still talk about a year later?', 103),
  ('default-04', 'Who gives the worst advice with the most confidence?', 104),
  ('default-05', 'Who has definitely read your mail?', 105),
  ('default-06', 'Who would you take on a road trip to Atlantic City?', 106),
  ('default-07', 'Who still can''t work a smartphone?', 107),
  ('default-08', 'Who would you never leave alone with your ghoul?', 108),
  ('default-09', 'Who is the best-dressed corpse in the city?', 109),
  ('default-10', 'Who turns a five-minute chat at Elysium into three hours?', 110),
  ('default-11', 'Whose haven would you most like to see from the inside?', 111),
  ('default-12', 'Who could talk their way out of a traffic stop with a body in the trunk?', 112),
  ('default-13', 'Who would you want next to you in a bar fight?', 113),
  ('default-14', 'Who is secretly a softie?', 114),
  ('default-15', 'Who would make the best game show host?', 115),
  ('default-16', 'Who holds a grudge the longest?', 116),
  ('default-17', 'Who would you let pick your outfit for Elysium?', 117),
  ('default-18', 'Who is most likely to take in a stray, animal or otherwise?', 118),
  ('default-19', 'Whose tell-all memoir would you read first?', 119),
  ('default-20', 'Who would get everyone lost in the King of Prussia mall?', 120),
  ('default-21', 'Who would you follow into the sewers without asking why?', 121),
  ('default-22', 'Who would win a staring contest with a gargoyle?', 122),
  ('default-23', 'Who would last a week without money, a phone or a plan?', 123),
  ('default-24', 'Who has earned a night off?', 124);
