import { db } from "./db";

/** What an entry said: null when there was none (or it was removed). */
export type Content = { text: string; typeIds: string[] } | null;

const same = (a: Content, b: Content) =>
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
  const open = await db.notice.findFirst({
    where: { userId: recipientId, kind, monthKey, sectId, fromId, toId, readAt: null },
  });
  const afterData = { afterText: after ? after.text : null, afterTypeIds: after ? after.typeIds : [] };
  if (open) {
    const first: Content = open.beforeText === null ? null : { text: open.beforeText, typeIds: open.beforeTypeIds };
    if (same(first, after)) await db.notice.delete({ where: { id: open.id } });
    else await db.notice.update({ where: { id: open.id }, data: afterData });
    return;
  }
  if (same(before, after)) return;
  await db.notice.create({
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
}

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
