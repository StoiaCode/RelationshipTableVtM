import { db } from "./db";
import type { CurrentUser } from "./auth";
import { nameSelect, type CharLite } from "./data";
import { playedSectIds } from "./sects";

/**
 * Question of the month: out-of-character fun, one answer per account (not per character). An answer is a
 * character from the table of a sect they have an active character in; admins get no more than that here. Only the number of votes is ever shown, never who voted.
 */

export const MAX_QUESTION_LENGTH = 140;

/** The admins' questions: the ones still to be asked in the order they will be, then the ones asked, oldest first. */
export async function questionQueue() {
  const rows = await db.question.findMany({
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    include: { months: { orderBy: { key: "desc" }, take: 1, select: { key: true } } },
  });
  return rows
    .map(({ months, ...q }) => ({ ...q, lastAsked: months[0]?.key ?? null }))
    .sort((a, b) => (a.lastAsked ?? "").localeCompare(b.lastAsked ?? ""));
}

/** The question of an existing month, picked the first time it is needed. Null when none is left to ask. */
export async function monthQuestion(monthKey: string): Promise<string | null> {
  const read = () => db.month.findUnique({ where: { key: monthKey }, select: { questionText: true } });
  const set = (await read())?.questionText;
  if (set) return set;
  const next = (await questionQueue()).find((q) => !q.lastAsked);
  if (!next) return null;
  // only if still unset, so two first visits at once can't ask two different questions
  await db.month.updateMany({ where: { key: monthKey, questionText: null }, data: { questionId: next.id, questionText: next.text } });
  return (await read())?.questionText ?? null;
}

/** Active characters in this month's tables of the sects the user plays in, the user's own included. */
export async function answerable(user: CurrentUser, monthKey: string): Promise<CharLite[]> {
  return db.character.findMany({
    where: { status: "ACTIVE", participations: { some: { monthKey, sectId: { in: await playedSectIds(user.id) } } } },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    select: nameSelect,
  });
}

/** Votes per character, only for these characters: names of other sects must not leak through the result. */
export async function tally(monthKey: string, characterIds: string[]): Promise<Record<string, number>> {
  const rows = await db.questionAnswer.groupBy({
    by: ["characterId"],
    where: { monthKey, characterId: { in: characterIds } },
    _count: true,
  });
  return Object.fromEntries(rows.map((r) => [r.characterId, r._count]));
}
