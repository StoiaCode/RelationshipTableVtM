"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireAdmin, requireUser } from "@/lib/auth";
import { canEditCharacter, canStyleCharacter } from "@/lib/perms";
import { currentMonthKey, ensureMonth, MONTH_KEY_RE } from "@/lib/months";
import { cleanFontName } from "@/lib/fonts";
import { contrastText, normalizeHex } from "@/lib/colors";

type Result = { ok: true } | { ok: false; error: string };

const MAX_TEXT = 4000;

async function validTypeIds(ids: unknown): Promise<string[]> {
  if (!Array.isArray(ids)) return [];
  const clean = ids.filter((x): x is string => typeof x === "string").slice(0, 10);
  if (!clean.length) return [];
  const found = await db.relationType.findMany({ where: { id: { in: clean } }, select: { id: true } });
  return found.map((t) => t.id);
}

async function isParticipant(monthKey: string, characterId: string) {
  return !!(await db.participation.findUnique({
    where: { monthKey_characterId: { monthKey, characterId } },
  }));
}

export async function saveEntry(input: {
  monthKey: string;
  fromId: string;
  toId: string;
  text: string;
  typeIds: string[];
}): Promise<Result> {
  const user = await requireUser();
  const { monthKey, fromId, toId } = input;
  if (!MONTH_KEY_RE.test(monthKey)) return { ok: false, error: "Bad month" };
  const from = await db.character.findUnique({ where: { id: fromId } });
  if (!from) return { ok: false, error: "Character not found" };
  if (!canEditCharacter(user, from, monthKey)) return { ok: false, error: "You can't edit this character" };
  if (!(await isParticipant(monthKey, fromId)) || !(await isParticipant(monthKey, toId)))
    return { ok: false, error: "Both characters must be playing this month" };

  const text = String(input.text ?? "").slice(0, MAX_TEXT);
  const typeIds = await validTypeIds(input.typeIds);
  const where = { monthKey_fromId_toId: { monthKey, fromId, toId } };

  if (!text.trim() && typeIds.length === 0) {
    await db.entry.deleteMany({ where: { monthKey, fromId, toId } });
  } else {
    await db.$transaction(async (tx) => {
      const entry = await tx.entry.upsert({
        where,
        create: { monthKey, fromId, toId, text, legacyColor: null },
        // choosing types replaces an imported spreadsheet colour
        update: { text, ...(typeIds.length ? { legacyColor: null } : {}) },
      });
      await tx.entryType.deleteMany({ where: { entryId: entry.id } });
      if (typeIds.length)
        await tx.entryType.createMany({ data: typeIds.map((typeId) => ({ entryId: entry.id, typeId })) });
    });
  }
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function saveFactionEntry(input: {
  monthKey: string;
  characterId: string;
  factionId: string;
  text: string;
  typeIds: string[];
}): Promise<Result> {
  const user = await requireUser();
  const { monthKey, characterId, factionId } = input;
  if (!MONTH_KEY_RE.test(monthKey)) return { ok: false, error: "Bad month" };
  const ch = await db.character.findUnique({ where: { id: characterId } });
  if (!ch) return { ok: false, error: "Character not found" };
  if (!canEditCharacter(user, ch, monthKey)) return { ok: false, error: "You can't edit this character" };
  if (!(await db.faction.findUnique({ where: { id: factionId } }))) return { ok: false, error: "Sect not found" };
  if (!(await isParticipant(monthKey, characterId)))
    return { ok: false, error: "The character must be playing this month" };

  const text = String(input.text ?? "").slice(0, MAX_TEXT);
  const typeIds = await validTypeIds(input.typeIds);
  if (!text.trim() && typeIds.length === 0) {
    await db.factionEntry.deleteMany({ where: { monthKey, characterId, factionId } });
  } else {
    await db.$transaction(async (tx) => {
      const entry = await tx.factionEntry.upsert({
        where: { monthKey_characterId_factionId: { monthKey, characterId, factionId } },
        create: { monthKey, characterId, factionId, text },
        update: { text, ...(typeIds.length ? { legacyColor: null } : {}) },
      });
      await tx.factionEntryType.deleteMany({ where: { entryId: entry.id } });
      if (typeIds.length)
        await tx.factionEntryType.createMany({ data: typeIds.map((typeId) => ({ entryId: entry.id, typeId })) });
    });
  }
  revalidatePath("/", "layout");
  return { ok: true };
}

/** Joining a month puts the character on both axes of that month's grid. */
export async function setParticipation(characterId: string, monthKey: string, on: boolean): Promise<Result> {
  const user = await requireUser();
  if (!MONTH_KEY_RE.test(monthKey)) return { ok: false, error: "Bad month" };
  const ch = await db.character.findUnique({ where: { id: characterId } });
  if (!ch) return { ok: false, error: "Character not found" };
  if (!canEditCharacter(user, ch, monthKey)) return { ok: false, error: "You can't edit this character" };
  if (!(await db.month.findUnique({ where: { key: monthKey } }))) return { ok: false, error: "Month not found" };
  if (on) {
    await db.participation.upsert({
      where: { monthKey_characterId: { monthKey, characterId } },
      create: { monthKey, characterId },
      update: {},
    });
  } else {
    // Entries stay in the database; they come back if the character rejoins this month.
    await db.participation.deleteMany({ where: { monthKey, characterId } });
  }
  revalidatePath("/", "layout");
  return { ok: true };
}

function readStyle(form: FormData) {
  const size = Math.round(Number(form.get("nameSize")));
  return {
    nameFont: cleanFontName(form.get("nameFont")),
    nameSize: Number.isFinite(size) ? Math.min(48, Math.max(10, size)) : 18,
    nameBold: form.get("nameBold") === "on",
    nameItalic: form.get("nameItalic") === "on",
    nameColor: form.get("useColor") === "on" ? normalizeHex(form.get("nameColor")) : null,
    nameBg: form.get("useBg") === "on" ? normalizeHex(form.get("nameBg")) : null,
  };
}

function readName(form: FormData): string | null {
  const name = String(form.get("name") || "").trim().replace(/\s+/g, " ").slice(0, 80);
  return name || null;
}

export async function createCharacter(form: FormData) {
  const user = await requireUser();
  const name = readName(form);
  if (!name) return;
  const key = currentMonthKey();
  await ensureMonth(db, key);
  const max = await db.character.aggregate({ _max: { sortOrder: true } });
  const ch = await db.character.create({
    data: { name, ownerId: user.id, sortOrder: (max._max.sortOrder ?? 0) + 1, ...readStyle(form) },
  });
  await db.participation.create({ data: { monthKey: key, characterId: ch.id } });
  revalidatePath("/", "layout");
  redirect(`/c/${ch.id}`);
}

export async function updateCharacter(form: FormData) {
  const user = await requireUser();
  const id = String(form.get("id") || "");
  const ch = await db.character.findUnique({ where: { id } });
  if (!ch || !canStyleCharacter(user, ch)) return;
  const name = readName(form) ?? ch.name;
  await db.character.update({ where: { id }, data: { name, ...readStyle(form) } });
  revalidatePath("/", "layout");
}

// ---------- admin ----------

export async function adminCreateCharacter(form: FormData) {
  await requireAdmin();
  const name = readName(form);
  if (!name) return;
  const ownerId = String(form.get("ownerId") || "") || null;
  const key = currentMonthKey();
  await ensureMonth(db, key);
  const max = await db.character.aggregate({ _max: { sortOrder: true } });
  const ch = await db.character.create({
    data: { name, ownerId, sortOrder: (max._max.sortOrder ?? 0) + 1 },
  });
  await db.participation.create({ data: { monthKey: key, characterId: ch.id } });
  revalidatePath("/", "layout");
}

export async function adminUpdateCharacter(form: FormData) {
  await requireAdmin();
  const id = String(form.get("id") || "");
  const ownerId = String(form.get("ownerId") || "") || null;
  const status = String(form.get("status") || "ACTIVE");
  if (!["ACTIVE", "RETIRED", "DEAD"].includes(status)) return;
  if (ownerId && !(await db.user.findUnique({ where: { id: ownerId } }))) return;
  await db.character.update({
    where: { id },
    data: { ownerId, status: status as "ACTIVE" | "RETIRED" | "DEAD" },
  });
  revalidatePath("/", "layout");
}

export async function adminDeleteCharacter(form: FormData) {
  await requireAdmin();
  const id = String(form.get("id") || "");
  if (form.get("confirm") !== "DELETE") return;
  await db.character.delete({ where: { id } });
  revalidatePath("/", "layout");
}

export async function adminSaveRelationType(form: FormData) {
  await requireAdmin();
  const id = String(form.get("id") || "");
  const name = String(form.get("name") || "").trim().slice(0, 40);
  const color = normalizeHex(form.get("color"));
  const sortOrder = Math.round(Number(form.get("sortOrder")) || 0);
  if (!name || !color) return;
  const textColor = form.get("autoText") === "on" ? contrastText(color) : normalizeHex(form.get("textColor")) ?? contrastText(color);
  const data = { name, color, textColor, sortOrder, archived: form.get("archived") === "on" };
  if (id) await db.relationType.update({ where: { id }, data });
  else await db.relationType.create({ data });
  revalidatePath("/", "layout");
}

export async function adminDeleteRelationType(form: FormData) {
  await requireAdmin();
  const id = String(form.get("id") || "");
  const used =
    (await db.entryType.count({ where: { typeId: id } })) + (await db.factionEntryType.count({ where: { typeId: id } }));
  // Used types are archived so old months keep their colours.
  if (used) await db.relationType.update({ where: { id }, data: { archived: true } });
  else await db.relationType.delete({ where: { id } });
  revalidatePath("/", "layout");
}

export async function adminSaveFaction(form: FormData) {
  await requireAdmin();
  const id = String(form.get("id") || "");
  const name = String(form.get("name") || "").trim().slice(0, 60);
  const sortOrder = Math.round(Number(form.get("sortOrder")) || 0);
  if (!name) return;
  if (id) await db.faction.update({ where: { id }, data: { name, sortOrder } });
  else await db.faction.create({ data: { name, sortOrder } });
  revalidatePath("/", "layout");
}

export async function adminDeleteFaction(form: FormData) {
  await requireAdmin();
  if (form.get("confirm") !== "DELETE") return;
  await db.faction.delete({ where: { id: String(form.get("id") || "") } });
  revalidatePath("/", "layout");
}

export async function adminSetUserAdmin(form: FormData) {
  const me = await requireAdmin();
  const id = String(form.get("id") || "");
  if (id === me.id) return; // don't lock yourself out
  await db.user.update({ where: { id }, data: { isAdmin: form.get("isAdmin") === "on" } });
  revalidatePath("/", "layout");
}
