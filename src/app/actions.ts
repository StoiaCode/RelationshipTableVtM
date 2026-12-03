"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { requireAdmin, requireAnyAdmin, requireUser, type CurrentUser } from "@/lib/auth";
import { canEditCharacter, canStyleCharacter, isSectAdmin } from "@/lib/perms";
import { currentMonthKey, ensureMonth, MONTH_KEY_RE } from "@/lib/months";
import { exclusionConflict, slugify } from "@/lib/sects";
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

async function isParticipant(monthKey: string, sectId: string, characterId: string) {
  return !!(await db.participation.findUnique({
    where: { monthKey_sectId_characterId: { monthKey, sectId, characterId } },
  }));
}

/** Back to a page with a message in ?error= (for plain form posts). */
function fail(path: string, message: string): never {
  redirect(`${path}${path.includes("?") ? "&" : "?"}error=${encodeURIComponent(message)}`);
}

/** Puts a character into a sect: current sect, on the sect's list, and playing this month there. */
async function joinSect(characterId: string, sectId: string, playNow: boolean) {
  const key = currentMonthKey();
  await ensureMonth(db, key);
  await db.$transaction([
    db.character.update({ where: { id: characterId }, data: { sectId } }),
    db.sectMembership.upsert({
      where: { sectId_characterId: { sectId, characterId } },
      create: { sectId, characterId },
      update: {},
    }),
    ...(playNow
      ? [
          db.participation.upsert({
            where: { monthKey_sectId_characterId: { monthKey: key, sectId, characterId } },
            create: { monthKey: key, sectId, characterId },
            update: {},
          }),
        ]
      : []),
  ]);
}

// ---------- entries ----------

export async function saveEntry(input: {
  sectId: string;
  monthKey: string;
  fromId: string;
  toId: string;
  text: string;
  typeIds: string[];
}): Promise<Result> {
  const user = await requireUser();
  const { sectId, monthKey, fromId, toId } = input;
  if (!MONTH_KEY_RE.test(monthKey)) return { ok: false, error: "Bad month" };
  const from = await db.character.findUnique({ where: { id: fromId } });
  if (!from) return { ok: false, error: "Character not found" };
  if (!canEditCharacter(user, from, sectId, monthKey)) return { ok: false, error: "You can't edit this character here" };
  if (!(await isParticipant(monthKey, sectId, fromId)) || !(await isParticipant(monthKey, sectId, toId)))
    return { ok: false, error: "Both characters must be playing in this table this month" };

  const text = String(input.text ?? "").slice(0, MAX_TEXT);
  const typeIds = await validTypeIds(input.typeIds);
  const where = { monthKey_sectId_fromId_toId: { monthKey, sectId, fromId, toId } };

  if (!text.trim() && typeIds.length === 0) {
    await db.entry.deleteMany({ where: { monthKey, sectId, fromId, toId } });
  } else {
    await db.$transaction(async (tx) => {
      const entry = await tx.entry.upsert({
        where,
        create: { monthKey, sectId, fromId, toId, text, legacyColor: null },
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
  sectId: string;
  monthKey: string;
  characterId: string;
  factionId: string;
  text: string;
  typeIds: string[];
}): Promise<Result> {
  const user = await requireUser();
  const { sectId, monthKey, characterId, factionId } = input;
  if (!MONTH_KEY_RE.test(monthKey)) return { ok: false, error: "Bad month" };
  const ch = await db.character.findUnique({ where: { id: characterId } });
  if (!ch) return { ok: false, error: "Character not found" };
  if (!canEditCharacter(user, ch, sectId, monthKey)) return { ok: false, error: "You can't edit this character here" };
  if (!(await db.faction.findUnique({ where: { id: factionId } }))) return { ok: false, error: "Sect not found" };
  if (!(await isParticipant(monthKey, sectId, characterId)))
    return { ok: false, error: "The character must be playing this month" };

  const text = String(input.text ?? "").slice(0, MAX_TEXT);
  const typeIds = await validTypeIds(input.typeIds);
  if (!text.trim() && typeIds.length === 0) {
    await db.factionEntry.deleteMany({ where: { monthKey, sectId, characterId, factionId } });
  } else {
    await db.$transaction(async (tx) => {
      const entry = await tx.factionEntry.upsert({
        where: { monthKey_sectId_characterId_factionId: { monthKey, sectId, characterId, factionId } },
        create: { monthKey, sectId, characterId, factionId, text },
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

/** Joining a month puts the character on both axes of that sect's grid for that month. */
export async function setParticipation(characterId: string, sectId: string, monthKey: string, on: boolean): Promise<Result> {
  const user = await requireUser();
  if (!MONTH_KEY_RE.test(monthKey)) return { ok: false, error: "Bad month" };
  const ch = await db.character.findUnique({ where: { id: characterId } });
  if (!ch) return { ok: false, error: "Character not found" };
  if (!canEditCharacter(user, ch, sectId, monthKey)) return { ok: false, error: "You can't edit this character here" };
  if (!(await db.month.findUnique({ where: { key: monthKey } }))) return { ok: false, error: "Month not found" };
  if (!(await db.sectMembership.findUnique({ where: { sectId_characterId: { sectId, characterId } } })))
    return { ok: false, error: "The character isn't in this sect" };
  if (on) {
    await db.participation.upsert({
      where: { monthKey_sectId_characterId: { monthKey, sectId, characterId } },
      create: { monthKey, sectId, characterId },
      update: {},
    });
  } else {
    // Entries stay in the database; they come back if the character rejoins this month.
    await db.participation.deleteMany({ where: { monthKey, sectId, characterId } });
  }
  revalidatePath("/", "layout");
  return { ok: true };
}

// ---------- characters ----------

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

async function nextSortOrder() {
  const max = await db.character.aggregate({ _max: { sortOrder: true } });
  return (max._max.sortOrder ?? 0) + 1;
}

export async function createCharacter(form: FormData) {
  const user = await requireUser();
  const name = readName(form);
  const sect = await db.faction.findUnique({ where: { id: String(form.get("sectId") || "") } });
  if (!name) fail("/me", "Give the character a name.");
  if (!sect) fail("/me", "Pick a sect for the character.");
  const clash = await exclusionConflict(user.id, sect.id);
  if (clash) fail("/me", `You already have a character in ${clash}; you can't also play in ${sect.name}.`);
  const ch = await db.character.create({
    data: { name, ownerId: user.id, sortOrder: await nextSortOrder(), ...readStyle(form) },
  });
  await joinSect(ch.id, sect.id, true);
  revalidatePath("/", "layout");
  redirect(`/s/${sect.slug}/c/${ch.id}`);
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

/**
 * Moves a character to another sect. The old sect keeps them on its list, frozen, and is not told.
 * Players move their own characters (within the exclusion rules); sect admins of the old sect can too.
 */
export async function changeSect(form: FormData) {
  const user = await requireUser();
  const back = String(form.get("back") || "/me").startsWith("/") ? String(form.get("back") || "/me") : "/me";
  const ch = await db.character.findUnique({ where: { id: String(form.get("id") || "") } });
  const sect = await db.faction.findUnique({ where: { id: String(form.get("sectId") || "") } });
  if (!ch || !sect) fail(back, "Character or sect not found.");
  if (ch.sectId === sect.id) return;
  const allowed = ch.ownerId === user.id || (ch.sectId ? isSectAdmin(user, ch.sectId) : user.isAdmin);
  if (!allowed) fail(back, "You can't move this character.");
  if (ch.ownerId) {
    const clash = await exclusionConflict(ch.ownerId, sect.id, ch.id);
    if (clash)
      fail(back, `${ch.ownerId === user.id ? "You have" : "Their player has"} a character in ${clash}, so ${ch.name} can't join ${sect.name}.`);
  }
  await joinSect(ch.id, sect.id, ch.status === "ACTIVE");
  revalidatePath("/", "layout");
  redirect(back);
}

// ---------- admin: characters (admins of everything, or of the character's sect) ----------

async function adminOfCharacter(user: CurrentUser, characterId: string) {
  const ch = await db.character.findUnique({ where: { id: characterId } });
  if (!ch) return null;
  return (ch.sectId ? isSectAdmin(user, ch.sectId) : user.isAdmin) ? ch : null;
}

export async function adminCreateCharacter(form: FormData) {
  const user = await requireAnyAdmin();
  const name = readName(form);
  const sectId = String(form.get("sectId") || "");
  if (!name || !isSectAdmin(user, sectId)) return;
  const ownerId = String(form.get("ownerId") || "") || null;
  if (ownerId) {
    const clash = await exclusionConflict(ownerId, sectId);
    if (clash) fail("/admin", `That player already has a character in ${clash}.`);
  }
  const ch = await db.character.create({ data: { name, ownerId, sortOrder: await nextSortOrder() } });
  await joinSect(ch.id, sectId, true);
  revalidatePath("/", "layout");
}

export async function adminUpdateCharacter(form: FormData) {
  const user = await requireAnyAdmin();
  const ch = await adminOfCharacter(user, String(form.get("id") || ""));
  if (!ch) return;
  const ownerId = String(form.get("ownerId") || "") || null;
  const status = String(form.get("status") || "ACTIVE");
  if (!["ACTIVE", "RETIRED", "DEAD"].includes(status)) return;
  if (ownerId && !(await db.user.findUnique({ where: { id: ownerId } }))) return;
  if (ownerId && ownerId !== ch.ownerId && ch.sectId) {
    const clash = await exclusionConflict(ownerId, ch.sectId, ch.id);
    if (clash) fail("/admin", `That player already has a character in ${clash}, so they can't also play ${ch.name}.`);
  }
  await db.character.update({
    where: { id: ch.id },
    data: { ownerId, status: status as "ACTIVE" | "RETIRED" | "DEAD" },
  });
  revalidatePath("/", "layout");
}

export async function adminDeleteCharacter(form: FormData) {
  const user = await requireAnyAdmin();
  if (form.get("confirm") !== "DELETE") return;
  const ch = await adminOfCharacter(user, String(form.get("id") || ""));
  if (!ch) return;
  await db.character.delete({ where: { id: ch.id } });
  revalidatePath("/", "layout");
}

/** Takes a character who left off a sect's list, with everything they had in that sect. */
export async function adminRemoveFromSect(form: FormData) {
  const user = await requireAnyAdmin();
  const characterId = String(form.get("id") || "");
  const sectId = String(form.get("sectId") || "");
  if (!isSectAdmin(user, sectId)) return;
  const ch = await db.character.findUnique({ where: { id: characterId } });
  if (!ch || ch.sectId === sectId) return; // current members are deleted, not removed
  await db.$transaction([
    db.entry.deleteMany({ where: { sectId, OR: [{ fromId: characterId }, { toId: characterId }] } }),
    db.factionEntry.deleteMany({ where: { sectId, characterId } }),
    db.participation.deleteMany({ where: { sectId, characterId } }),
    db.sectMembership.deleteMany({ where: { sectId, characterId } }),
  ]);
  revalidatePath("/", "layout");
}

// ---------- admin of everything: types, sects, admins ----------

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
  const title = String(form.get("title") || "").trim().slice(0, 80);
  const accent = normalizeHex(form.get("accent")) ?? "#a3243b";
  const sortOrder = Math.round(Number(form.get("sortOrder")) || 0);
  if (!name) return;
  if (id) {
    await db.faction.update({ where: { id }, data: { name, title: title || name, accent, sortOrder } });
  } else {
    let slug = slugify(name);
    if (await db.faction.findUnique({ where: { slug } })) slug = `${slug}-${Date.now().toString(36).slice(-4)}`;
    await db.faction.create({ data: { name, slug, title: title || name, accent, sortOrder } });
  }
  revalidatePath("/", "layout");
}

export async function adminDeleteFaction(form: FormData) {
  await requireAdmin();
  if (form.get("confirm") !== "DELETE") return;
  await db.faction.delete({ where: { id: String(form.get("id") || "") } });
  revalidatePath("/", "layout");
}

/** Sets which pairs of sects one player may not have characters in at the same time. */
export async function adminSaveExclusions(form: FormData) {
  await requireAdmin();
  const ids = new Set((await db.faction.findMany({ select: { id: true } })).map((f) => f.id));
  const pairs = form
    .getAll("pair")
    .map(String)
    .map((p) => p.split("|"))
    .filter(([a, b]) => a !== b && ids.has(a) && ids.has(b));
  await db.$transaction([
    db.sectExclusion.deleteMany({}),
    db.sectExclusion.createMany({ data: pairs.map(([aId, bId]) => ({ aId, bId })), skipDuplicates: true }),
  ]);
  revalidatePath("/", "layout");
}

export async function adminSetUserAdmin(form: FormData) {
  const me = await requireAdmin();
  const id = String(form.get("id") || "");
  if (id === me.id) return; // don't lock yourself out
  const sectIds = new Set(form.getAll("sectAdmin").map(String));
  const sects = await db.faction.findMany({ select: { id: true } });
  await db.$transaction([
    db.user.update({ where: { id }, data: { isAdmin: form.get("isAdmin") === "on" } }),
    db.sectAdmin.deleteMany({ where: { userId: id } }),
    db.sectAdmin.createMany({
      data: sects.filter((s) => sectIds.has(s.id)).map((s) => ({ userId: id, sectId: s.id })),
    }),
  ]);
  revalidatePath("/", "layout");
}
