import { plainName } from "./lookalikes";
import { db } from "./db";

export const nameSelect = {
  id: true,
  name: true,
  ownerId: true,
  sectId: true,
  secondSectId: true,
  status: true,
  kind: true,
  nameFont: true,
  nameSize: true,
  nameBold: true,
  nameItalic: true,
  nameColor: true,
  nameBg: true,
} as const;

export type CharLite = {
  id: string;
  name: string;
  ownerId: string | null;
  sectId: string | null;
  secondSectId: string | null;
  status: string;
  kind: string;
  nameFont: string | null;
  nameSize: number;
  nameBold: boolean;
  nameItalic: boolean;
  nameColor: string | null;
  nameBg: string | null;
};

/**
 * What may go to the browser about a character in a sect's table. Never the character's current sects:
 * players of a sect someone left must not be able to find out where they went, and players of one of a
 * ghoul's sects aren't told about the other. The player only for the viewer's own characters (for "Only my
 * characters"): otherwise it would show which characters share a player, even when the player is hidden.
 */
/** `alias`: the Latin reading of a name in look-alike letters, for the table's name filter */
export type GridRow = Omit<CharLite, "sectId" | "secondSectId"> & { alias?: string };
export const toGridRow =
  (viewerId: string) =>
  ({ sectId: _sectId, secondSectId: _second, ...row }: CharLite): GridRow => ({
    ...row,
    ownerId: row.ownerId === viewerId ? viewerId : null,
    ...withAlias(row.name),
  });
export const withAlias = (name: string) => {
  const alias = plainName(name);
  return alias ? { alias } : {};
};

export type Tone = "POSITIVE" | "NEUTRAL" | "NEGATIVE";
export type RelType = {
  id: string;
  name: string;
  color: string;
  textColor: string;
  archived: boolean;
  tone: Tone;
  /** the type that means the same from the other side (Sire of / Childe of), if paired */
  oppositeId: string | null;
};
export type EntryLite = {
  text: string;
  typeIds: string[];
  legacyColor: string | null;
  /** cross-sect: there is an opinion, but this viewer may not read it (text and types are left out) */
  hidden?: boolean;
  /** cross-sect: the player of the character it is about has let everyone who sees the cell read it */
  revealed?: boolean;
};

export async function getRelationTypes(): Promise<RelType[]> {
  return db.relationType.findMany({
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    select: { id: true, name: true, color: true, textColor: true, archived: true, tone: true, oppositeId: true },
  });
}

export async function getParticipants(monthKey: string, sectId: string): Promise<CharLite[]> {
  const parts = await db.participation.findMany({
    where: { monthKey, sectId },
    include: { character: { select: { ...nameSelect, sortOrder: true } } },
  });
  return parts
    .map((p) => p.character)
    .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name))
    .map(({ sortOrder: _s, ...c }) => c);
}

/** All entries of one sect's table in a month, keyed "fromId|toId". */
export async function getEntries(monthKey: string, sectId: string): Promise<Record<string, EntryLite>> {
  const rows = await db.entry.findMany({ where: { monthKey, sectId }, include: { types: true } });
  const out: Record<string, EntryLite> = {};
  for (const e of rows)
    out[`${e.fromId}|${e.toId}`] = { text: e.text, typeIds: e.types.map((t) => t.typeId), legacyColor: e.legacyColor };
  return out;
}

/** Entries of one sect's sect page in a month, keyed "characterId|factionId". */
export async function getFactionEntries(monthKey: string, sectId: string): Promise<Record<string, EntryLite>> {
  const rows = await db.factionEntry.findMany({ where: { monthKey, sectId }, include: { types: true } });
  const out: Record<string, EntryLite> = {};
  for (const e of rows)
    out[`${e.characterId}|${e.factionId}`] = {
      text: e.text,
      typeIds: e.types.map((t) => t.typeId),
      legacyColor: e.legacyColor,
    };
  return out;
}

export async function listMonthKeys(): Promise<string[]> {
  const months = await db.month.findMany({ orderBy: { key: "desc" }, select: { key: true } });
  return months.map((m) => m.key);
}
