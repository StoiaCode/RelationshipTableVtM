import { db } from "./db";
import type { CurrentUser } from "./auth";
import { nameSelect, withAlias, type CharLite, type EntryLite, type GridRow } from "./data";
import { currentSectIds, isAdminOfCharacter, isCurrentIn, isSectAdmin, type SectHolder } from "./perms";

/**
 * Cross-sect opinions: what a character thinks of a character of another sect.
 *
 * - Both characters must have opted in, be in a sect, and be playing this month in one of their sects.
 * - They must have no sect in common (for ghouls and mortals: neither of their sects); opinions within a
 *   sect belong in that sect's table.
 * - A character is in the tables once they have written at least one such opinion; an opinion shows only
 *   if both its writer and the character it is about are in the tables.
 * - Each sect sees only the opinions written by or about its own characters.
 * - Only the two players (and admins of the writer) can read an opinion, until the player of the
 *   character it is about reveals it. Everyone else sees that there is one.
 *
 * Nothing here is stored: an entry that stops qualifying (opt-out, sect change) is hidden, not deleted.
 */

export type CrossChar = CharLite & { crossOptIn: boolean };
export type CrossRow = { fromId: string; toId: string; text: string; typeIds: string[]; revealed: boolean };

export type CrossMonth = {
  /** characters that can be written about this month */
  open: CrossChar[];
  byId: Map<string, CrossChar>;
  /** entries between open characters with no sect in common */
  valid: CrossRow[];
  /** open characters who wrote at least one valid entry: the ones in the tables */
  active: Set<string>;
  /** valid entries between active characters: the ones that show */
  shown: CrossRow[];
};

export const shareSect = (a: SectHolder, b: SectHolder) => currentSectIds(a).some((id) => isCurrentIn(b, id));

export async function crossMonth(monthKey: string): Promise<CrossMonth> {
  const chars = await db.character.findMany({
    where: { crossOptIn: true, sectId: { not: null } },
    select: { ...nameSelect, crossOptIn: true, sortOrder: true, participations: { where: { monthKey }, select: { sectId: true } } },
  });
  const open = chars
    .filter((c) => c.participations.some((p) => isCurrentIn(c, p.sectId)))
    .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name))
    .map(({ participations: _p, sortOrder: _s, ...c }) => c);
  const byId = new Map(open.map((c) => [c.id, c]));
  const ids = [...byId.keys()];
  const rows = ids.length
    ? await db.crossEntry.findMany({
        where: { monthKey, fromId: { in: ids }, toId: { in: ids } },
        include: { types: { select: { typeId: true } } },
      })
    : [];
  const valid = rows
    .filter((e) => !shareSect(byId.get(e.fromId)!, byId.get(e.toId)!))
    .map((e) => ({ fromId: e.fromId, toId: e.toId, text: e.text, typeIds: e.types.map((t) => t.typeId), revealed: e.revealed }));
  const active = new Set(valid.map((e) => e.fromId));
  const shown = valid.filter((e) => active.has(e.toId));
  return { open, byId, valid, active, shown };
}

/** Whether this user can read an opinion: its two players, admins of the writer, or anyone once revealed. */
export function canReadCross(user: CurrentUser, e: CrossRow, byId: Map<string, CrossChar>): boolean {
  const from = byId.get(e.fromId);
  const to = byId.get(e.toId);
  if (!from || !to) return false;
  return e.revealed || from.ownerId === user.id || to.ownerId === user.id || isAdminOfCharacter(user, from);
}

/** What may go to the browser: the opinion, or only that there is one. */
export function crossLite(user: CurrentUser, e: CrossRow, byId: Map<string, CrossChar>): EntryLite {
  return canReadCross(user, e, byId)
    ? { text: e.text, typeIds: e.typeIds, legacyColor: null, revealed: e.revealed }
    : { text: "", typeIds: [], legacyColor: null, hidden: true };
}

/** Opinions written by or about a character of this sect. */
export const involvesSect = (e: CrossRow, sectId: string, byId: Map<string, CrossChar>) =>
  isCurrentIn(byId.get(e.fromId)!, sectId) || isCurrentIn(byId.get(e.toId)!, sectId);

/**
 * Cross-sect opinions are only for players who take part: admins of the sect, or players with a
 * active character in it that has opted in.
 */
export async function seesCross(user: CurrentUser, sectId: string): Promise<boolean> {
  if (isSectAdmin(user, sectId)) return true;
  const mine = await db.character.findFirst({
    where: { ownerId: user.id, status: "ACTIVE", crossOptIn: true, OR: [{ sectId }, { secondSectId: sectId }] },
    select: { id: true },
  });
  return !!mine;
}

/**
 * A character for a cross-sect table. Their player stays out of it (unless it is the viewer): the
 * owner id would let other sects tell which of their characters share a player.
 */
export const crossGridRow = (user: CurrentUser, { sectId: _a, secondSectId: _b, crossOptIn: _c, ...c }: CrossChar): GridRow => ({
  ...c,
  ownerId: c.ownerId === user.id ? user.id : null,
  ...withAlias(c.name),
});

/** "Camarilla" or "Camarilla & Sabbat": where a character of another sect is, for grouping and labels. */
export function sectLabel(c: SectHolder, sectName: Map<string, string>): string {
  return currentSectIds(c)
    .map((id) => sectName.get(id) ?? "?")
    .join(" & ");
}
