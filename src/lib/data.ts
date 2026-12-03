import { db } from "./db";

export const nameSelect = {
  id: true,
  name: true,
  ownerId: true,
  status: true,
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
  status: string;
  nameFont: string | null;
  nameSize: number;
  nameBold: boolean;
  nameItalic: boolean;
  nameColor: string | null;
  nameBg: string | null;
};

export type RelType = { id: string; name: string; color: string; textColor: string; archived: boolean };
export type EntryLite = { text: string; typeIds: string[]; legacyColor: string | null };

export async function getRelationTypes(): Promise<RelType[]> {
  return db.relationType.findMany({
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    select: { id: true, name: true, color: true, textColor: true, archived: true },
  });
}

export async function getParticipants(monthKey: string): Promise<CharLite[]> {
  const parts = await db.participation.findMany({
    where: { monthKey },
    include: { character: { select: { ...nameSelect, sortOrder: true } } },
  });
  return parts
    .map((p) => p.character)
    .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name))
    .map(({ sortOrder: _s, ...c }) => c);
}

/** All entries of a month keyed "fromId|toId". */
export async function getEntries(monthKey: string): Promise<Record<string, EntryLite>> {
  const rows = await db.entry.findMany({ where: { monthKey }, include: { types: true } });
  const out: Record<string, EntryLite> = {};
  for (const e of rows)
    out[`${e.fromId}|${e.toId}`] = { text: e.text, typeIds: e.types.map((t) => t.typeId), legacyColor: e.legacyColor };
  return out;
}

/** Faction entries of a month keyed "characterId|factionId". */
export async function getFactionEntries(monthKey: string): Promise<Record<string, EntryLite>> {
  const rows = await db.factionEntry.findMany({ where: { monthKey }, include: { types: true } });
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
