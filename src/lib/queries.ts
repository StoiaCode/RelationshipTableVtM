import { db } from "./db";
import type { QueryReasonKey, QueryState } from "./queryReasons";

export { CROSS_SCOPE, isQueryReason } from "./queryReasons";

/**
 * "What?" questions about entries: the player of the character an entry is about asks its writer's player,
 * with one of a few fixed reasons. Only the writer sees them (on the Updates page and next to the entry).
 * A question closes when the writer changes the entry, when they keep it as it is, or with the month.
 */

export function queryState(q: { id: string; reason: QueryReasonKey; closedAt: Date | null; closedAs: string | null } | undefined): QueryState {
  // a changed entry can be asked about again
  if (!q || q.closedAs === "CHANGED") return { status: "none" };
  if (!q.closedAt) return { status: "open", id: q.id, reason: q.reason };
  return { status: "kept", reason: q.reason };
}

/** The writer changed the entry: a question about it is answered, and it can be asked about again. */
export async function closeQueriesOnChange(monthKey: string, scope: string, fromId: string, toId: string) {
  await db.entryQuery.updateMany({
    where: { monthKey, scope, fromId, toId, OR: [{ closedAt: null }, { closedAs: "KEPT" }] },
    data: { closedAt: new Date(), closedAs: "CHANGED" },
  });
}

/** The questions of one month about entries in these tables, written by or about one character. */
export async function queriesOf(monthKey: string, scopes: string[], characterId: string) {
  const rows = await db.entryQuery.findMany({
    where: { monthKey, scope: { in: scopes }, OR: [{ fromId: characterId }, { toId: characterId }] },
    select: { id: true, scope: true, fromId: true, toId: true, reason: true, closedAt: true, closedAs: true },
  });
  return new Map(rows.map((q) => [`${q.scope}|${q.fromId}|${q.toId}`, q]));
}
