import { db } from "./db";

/** What an entry said: null when there was none (or it was removed). */
export type Content = { text: string; typeIds: string[] } | null;

export const same = (a: Content, b: Content) =>
  a === b || (!!a && !!b && a.text === b.text && [...a.typeIds].sort().join() === [...b.typeIds].sort().join());

const KEEP_DAYS = 60;

/**
 * Tells the player of `to` that `from`'s entry about them changed. Not when they wrote it themself (one
 * player's characters about each other) and not when nothing changed. Saves in a row on the same entry
 * update the unread notice (keeping the first "before"); changing it back to how it was removes it.
 */
export async function noteChange(args: {
  kind: "SECT" | "CROSS";
  monthKey: string;
  sectId: string | null;
  fromId: string;
  toId: string;
  /** the player of `to` */
  recipientId: string | null;
  /** the player of `from` */
  writerId: string | null;
  before: Content;
  after: Content;
}) {
  const { kind, monthKey, sectId, fromId, toId, recipientId, writerId, before, after } = args;
  if (!recipientId || recipientId === writerId || fromId === toId) return;
  const afterData = { afterText: after ? after.text : null, afterTypeIds: after ? after.typeIds : [] };
  // one at a time per entry, so two saves at once (a double click, two tabs) can't both create a notice
  await db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`notice|${recipientId}|${kind}|${monthKey}|${sectId}|${fromId}|${toId}`}))`;
    const open = await tx.notice.findFirst({
      where: { userId: recipientId, kind, monthKey, sectId, fromId, toId, readAt: null },
    });
    if (open) {
      const first: Content = open.beforeText === null ? null : { text: open.beforeText, typeIds: open.beforeTypeIds };
      // only while still unread: once read (just now, on the Updates page) the change gets a notice of its own
      const changed = same(first, after)
        ? await tx.notice.deleteMany({ where: { id: open.id, readAt: null } })
        : await tx.notice.updateMany({ where: { id: open.id, readAt: null }, data: afterData });
      if (changed.count) return;
    }
    if (same(before, after)) return;
    await tx.notice.create({
      data: {
        userId: recipientId,
        kind,
        monthKey,
        sectId,
        fromId,
        toId,
        beforeText: before ? before.text : null,
        beforeTypeIds: before ? before.typeIds : [],
        ...afterData,
      },
    });
  });
  // forget old notices, also of players who never open the Updates page
  await db.notice.deleteMany({ where: { updatedAt: { lt: new Date(Date.now() - KEEP_DAYS * 24 * 3600 * 1000) } } });
}

/** The notices a user sees: only about characters that are still theirs, and questions about what those wrote. */
export const noticesOf = (userId: string) => ({
  userId,
  OR: [
    { kind: { in: ["SECT" as const, "CROSS" as const, "TITLE" as const] }, to: { ownerId: userId } },
    { kind: "QUERY" as const, from: { ownerId: userId } },
  ],
});

export async function unreadCount(userId: string) {
  return db.notice.count({ where: { userId, readAt: null } });
}

/**
 * Marks the notices the user was shown read (only as they were then: one changed again since stays
 * unread) and forgets the ones older than KEEP_DAYS.
 */
export async function markRead(userId: string, ids: string[], shownAt: Date) {
  const cutoff = new Date(Date.now() - KEEP_DAYS * 24 * 3600 * 1000);
  await db.$transaction([
    db.notice.deleteMany({ where: { userId, updatedAt: { lt: cutoff } } }),
    db.notice.updateMany({ where: { userId, id: { in: ids }, readAt: null, updatedAt: { lte: shownAt } }, data: { readAt: new Date() } }),
  ]);
}
