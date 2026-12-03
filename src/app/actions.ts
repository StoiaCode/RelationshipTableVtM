"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireAdmin, requireAnyAdmin, requireUser, type CurrentUser } from "@/lib/auth";
import { canEditCharacter, canManageCharacter, isAdminOfCharacter, isCurrentIn, isSectAdmin } from "@/lib/perms";
import { currentMonthKey, ensureMonth, MONTH_KEY_RE } from "@/lib/months";
import { exclusionConflict, slugify } from "@/lib/sects";
import { cleanFontName } from "@/lib/fonts";
import { contrastText, normalizeHex } from "@/lib/colors";
import { done, failed, type ActionResult } from "@/lib/result";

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

/**
 * Puts a character into a sect: current sect, on the sect's list, and playing this month there.
 * `slot` "first" replaces the character's (first) sect, "second" sets a ghoul's or mortal's second sect.
 * The sect it replaces keeps them on its list, frozen.
 */
async function joinSect(characterId: string, sectId: string, playNow: boolean, slot: "first" | "second" = "first") {
  const key = currentMonthKey();
  await ensureMonth(db, key);
  await db.$transaction([
    db.character.update({ where: { id: characterId }, data: slot === "first" ? { sectId } : { secondSectId: sectId } }),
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

type Kind = "KINDRED" | "GHOUL" | "MORTAL";
const KIND_LABEL: Record<Kind, string> = { KINDRED: "Kindred", GHOUL: "a ghoul", MORTAL: "a mortal" };

function readKind(v: unknown): Kind | null {
  return v === "KINDRED" || v === "GHOUL" || v === "MORTAL" ? v : null;
}

/**
 * Why a character can't be (or become) Kindred with this owner, or null if they can: Kindred are in one
 * sect only, and one player's Kindred can't be in two sects that exclude each other.
 */
async function kindredError(
  ch: { id: string; name: string; sectId: string | null; secondSectId: string | null },
  ownerId: string | null,
  byOwner: boolean,
): Promise<string | null> {
  if (ch.secondSectId) return `${ch.name} is around two sects, and Kindred are in one. Leave one of the sects first.`;
  if (!ownerId || !ch.sectId) return null;
  const clash = await exclusionConflict(ownerId, ch.sectId, ch.id);
  if (!clash) return null;
  return `${byOwner ? "You have" : "That player has"} a Kindred in ${clash}, so ${ch.name} can't be Kindred here as well.`;
}

async function nextSortOrder() {
  const max = await db.character.aggregate({ _max: { sortOrder: true } });
  return (max._max.sortOrder ?? 0) + 1;
}

export async function createCharacter(form: FormData): Promise<ActionResult> {
  const user = await requireUser();
  const name = readName(form);
  const kind = readKind(form.get("kind") ?? "KINDRED");
  const sect = await db.faction.findUnique({ where: { id: String(form.get("sectId") || "") } });
  if (!name) return failed("Give the character a name.");
  if (!kind) return failed("Pick Kindred, ghoul or mortal.");
  if (!sect) return failed("Pick a sect for the character.");
  if (kind === "KINDRED") {
    const clash = await exclusionConflict(user.id, sect.id);
    if (clash) return failed(`You already have a Kindred in ${clash}; you can't also have one in ${sect.name}.`);
  }
  const ch = await db.character.create({
    data: { name, kind, ownerId: user.id, sortOrder: await nextSortOrder(), ...readStyle(form) },
  });
  await joinSect(ch.id, sect.id, true);
  revalidatePath("/", "layout");
  return done(`${name} joined ${sect.name}`, `/s/${sect.slug}/c/${ch.id}`);
}

export async function updateCharacter(form: FormData): Promise<ActionResult> {
  const user = await requireUser();
  const id = String(form.get("id") || "");
  const ch = await db.character.findUnique({ where: { id } });
  if (!ch) return failed("That character doesn't exist any more.");
  if (!canManageCharacter(user, ch)) return failed("You can't change this character's name or style.");
  const name = readName(form) ?? ch.name;
  await db.character.update({ where: { id }, data: { name, ...readStyle(form) } });
  revalidatePath("/", "layout");
  return done("Name and style saved");
}

/**
 * Moves a character to another sect (a ghoul's or mortal's first sect; their second stays). The old sect
 * keeps them on its list, frozen, and is not told. Players move their own characters (Kindred within the
 * exclusion rules); admins of the character's sects can too.
 */
export async function changeSect(form: FormData): Promise<ActionResult> {
  const user = await requireUser();
  const ch = await db.character.findUnique({ where: { id: String(form.get("id") || "") } });
  const sect = await db.faction.findUnique({ where: { id: String(form.get("sectId") || "") } });
  if (!ch || !sect) return failed("Character or sect not found.");
  if (isCurrentIn(ch, sect.id)) return done(`${ch.name} is already in ${sect.name}`);
  if (!canManageCharacter(user, ch)) return failed("You can't move this character.");
  if (ch.kind === "KINDRED" && ch.ownerId) {
    const clash = await exclusionConflict(ch.ownerId, sect.id, ch.id);
    if (clash)
      return failed(
        `${ch.ownerId === user.id ? "You have" : "Their player has"} a Kindred in ${clash}, so ${ch.name} can't join ${sect.name}.`,
      );
  }
  await joinSect(ch.id, sect.id, ch.status === "ACTIVE");
  revalidatePath("/", "layout");
  return done(`${ch.name} moved to ${sect.name}`);
}

/** Ghouls and mortals: be around a second sect as well. Kindred are in one sect only. */
export async function addSecondSect(form: FormData): Promise<ActionResult> {
  const user = await requireUser();
  const ch = await db.character.findUnique({ where: { id: String(form.get("id") || "") } });
  const sect = await db.faction.findUnique({ where: { id: String(form.get("sectId") || "") } });
  if (!ch || !sect) return failed("Character or sect not found.");
  if (!canManageCharacter(user, ch)) return failed("You can't change this character's sects.");
  if (ch.kind === "KINDRED") return failed(`${ch.name} is Kindred, and Kindred are in one sect only.`);
  if (isCurrentIn(ch, sect.id)) return done(`${ch.name} is already around ${sect.name}`);
  if (!ch.sectId) {
    await joinSect(ch.id, sect.id, ch.status === "ACTIVE");
  } else {
    if (ch.secondSectId) return failed(`${ch.name} is already around two sects. Leave one first.`);
    await joinSect(ch.id, sect.id, ch.status === "ACTIVE", "second");
  }
  revalidatePath("/", "layout");
  return done(`${ch.name} is now also around ${sect.name}`);
}

/**
 * A ghoul or mortal in two sects leaves one of them. That sect keeps them on its list, frozen, and is
 * not told, just like a sect someone moved away from.
 */
export async function leaveSect(form: FormData): Promise<ActionResult> {
  const user = await requireUser();
  const ch = await db.character.findUnique({ where: { id: String(form.get("id") || "") } });
  const sect = await db.faction.findUnique({ where: { id: String(form.get("sectId") || "") } });
  if (!ch || !sect) return failed("Character or sect not found.");
  if (!canManageCharacter(user, ch)) return failed("You can't change this character's sects.");
  if (!isCurrentIn(ch, sect.id)) return done(`${ch.name} isn't in ${sect.name}`);
  if (!ch.sectId || !ch.secondSectId) return failed(`${sect.name} is ${ch.name}'s only sect. Use Change sect to move them instead.`);
  await db.character.update({
    where: { id: ch.id },
    data: ch.sectId === sect.id ? { sectId: ch.secondSectId, secondSectId: null } : { secondSectId: null },
  });
  revalidatePath("/", "layout");
  return done(`${ch.name} left ${sect.name}`);
}

/** Kindred, ghoul or mortal. Set by the player (or an admin of the character). */
export async function setKind(form: FormData): Promise<ActionResult> {
  const user = await requireUser();
  const ch = await db.character.findUnique({ where: { id: String(form.get("id") || "") } });
  const kind = readKind(form.get("kind"));
  if (!ch) return failed("That character doesn't exist any more.");
  if (!kind) return failed("Pick Kindred, ghoul or mortal.");
  if (!canManageCharacter(user, ch)) return failed("You can't change this character.");
  if (kind === ch.kind) return done();
  if (kind === "KINDRED") {
    const err = await kindredError(ch, ch.ownerId, ch.ownerId === user.id);
    if (err) return failed(err);
  }
  await db.character.update({ where: { id: ch.id }, data: { kind } });
  revalidatePath("/", "layout");
  return done(`${ch.name} is ${KIND_LABEL[kind]} now`);
}

// ---------- admin: characters (admins of everything, or of the character's sect) ----------

async function adminOfCharacter(user: CurrentUser, characterId: string) {
  const ch = await db.character.findUnique({ where: { id: characterId } });
  if (!ch) return null;
  return isAdminOfCharacter(user, ch) ? ch : null;
}
const NOT_YOURS = "That character doesn't exist any more, or isn't in a sect you administer.";

export async function adminCreateCharacter(form: FormData): Promise<ActionResult> {
  const user = await requireAnyAdmin();
  const name = readName(form);
  const sectId = String(form.get("sectId") || "");
  if (!name) return failed("Give the character a name.");
  const sect = await db.faction.findUnique({ where: { id: sectId } });
  if (!sect) return failed("Pick a sect.");
  if (!isSectAdmin(user, sectId)) return failed(`You can't add characters to ${sect.name}.`);
  const ownerId = String(form.get("ownerId") || "") || null;
  const kind = readKind(form.get("kind") ?? "KINDRED");
  if (!kind) return failed("Pick Kindred, ghoul or mortal.");
  if (ownerId && kind === "KINDRED") {
    const clash = await exclusionConflict(ownerId, sectId);
    if (clash) return failed(`That player already has a Kindred in ${clash}, so they can't also have one in ${sect.name}.`);
  }
  const ch = await db.character.create({ data: { name, kind, ownerId, sortOrder: await nextSortOrder() } });
  await joinSect(ch.id, sectId, true);
  revalidatePath("/", "layout");
  return done(`Added ${name} to ${sect.name}`);
}

export async function adminUpdateCharacter(form: FormData): Promise<ActionResult> {
  const user = await requireAnyAdmin();
  const ch = await adminOfCharacter(user, String(form.get("id") || ""));
  if (!ch) return failed(NOT_YOURS);
  const ownerId = String(form.get("ownerId") || "") || null;
  const status = String(form.get("status") || "ACTIVE");
  const kind = readKind(form.get("kind") ?? ch.kind);
  if (!["ACTIVE", "RETIRED", "DEAD"].includes(status)) return failed("Unknown status.");
  if (!kind) return failed("Pick Kindred, ghoul or mortal.");
  if (ownerId && !(await db.user.findUnique({ where: { id: ownerId } }))) return failed("That player doesn't exist any more.");
  // a Kindred (or someone becoming one) must fit their player's other Kindred
  if (kind === "KINDRED" && (ownerId !== ch.ownerId || ch.kind !== "KINDRED")) {
    const err = await kindredError(ch, ownerId, false);
    if (err) return failed(err);
  }
  await db.character.update({
    where: { id: ch.id },
    data: { ownerId, kind, status: status as "ACTIVE" | "RETIRED" | "DEAD" },
  });
  revalidatePath("/", "layout");
  return done(`Saved ${ch.name}`);
}

export async function adminDeleteCharacter(form: FormData): Promise<ActionResult> {
  const user = await requireAnyAdmin();
  if (String(form.get("confirm") || "").trim() !== "DELETE") return failed("Type DELETE in the box first, to confirm.");
  const ch = await adminOfCharacter(user, String(form.get("id") || ""));
  if (!ch) return failed(NOT_YOURS);
  await db.character.delete({ where: { id: ch.id } });
  revalidatePath("/", "layout");
  return done(`Deleted ${ch.name}`);
}

/** Takes a character who left off a sect's list, with everything they had in that sect. */
export async function adminRemoveFromSect(form: FormData): Promise<ActionResult> {
  const user = await requireAnyAdmin();
  const characterId = String(form.get("id") || "");
  const sectId = String(form.get("sectId") || "");
  if (!isSectAdmin(user, sectId)) return failed("You don't administer that sect.");
  const ch = await db.character.findUnique({ where: { id: characterId } });
  if (!ch) return failed("That character doesn't exist any more.");
  if (isCurrentIn(ch, sectId)) return failed(`${ch.name} is a current member; delete them instead.`);
  await db.$transaction([
    db.entry.deleteMany({ where: { sectId, OR: [{ fromId: characterId }, { toId: characterId }] } }),
    db.factionEntry.deleteMany({ where: { sectId, characterId } }),
    db.participation.deleteMany({ where: { sectId, characterId } }),
    db.sectMembership.deleteMany({ where: { sectId, characterId } }),
  ]);
  revalidatePath("/", "layout");
  return done(`Removed ${ch.name} from the list`);
}

// ---------- admin of everything: types, sects, admins ----------

export async function adminSaveRelationType(form: FormData): Promise<ActionResult> {
  await requireAdmin();
  const id = String(form.get("id") || "");
  const name = String(form.get("name") || "").trim().slice(0, 40);
  const color = normalizeHex(form.get("color"));
  const sortOrder = Math.round(Number(form.get("sortOrder")) || 0);
  if (!name) return failed("Give the type a name.");
  if (!color) return failed("Pick a colour.");
  const textColor = form.get("autoText") === "on" ? contrastText(color) : normalizeHex(form.get("textColor")) ?? contrastText(color);
  const toneIn = String(form.get("tone") || "NEUTRAL");
  const tone = toneIn === "POSITIVE" || toneIn === "NEGATIVE" ? toneIn : "NEUTRAL";
  const data = { name, color, textColor, sortOrder, tone, archived: form.get("archived") === "on" } as const;
  if (id) await db.relationType.update({ where: { id }, data });
  else await db.relationType.create({ data });
  revalidatePath("/", "layout");
  return done(id ? `Saved ${name}` : `Added ${name}`);
}

export async function adminDeleteRelationType(form: FormData): Promise<ActionResult> {
  await requireAdmin();
  const id = String(form.get("id") || "");
  const t = await db.relationType.findUnique({ where: { id } });
  if (!t) return failed("That type doesn't exist any more.");
  const used =
    (await db.entryType.count({ where: { typeId: id } })) + (await db.factionEntryType.count({ where: { typeId: id } }));
  // Used types are archived so old months keep their colours.
  if (used) await db.relationType.update({ where: { id }, data: { archived: true } });
  else await db.relationType.delete({ where: { id } });
  revalidatePath("/", "layout");
  return done(used ? `${t.name} is in use, so it was archived` : `Deleted ${t.name}`);
}

export async function adminSaveFaction(form: FormData): Promise<ActionResult> {
  await requireAdmin();
  const id = String(form.get("id") || "");
  const name = String(form.get("name") || "").trim().slice(0, 60);
  const title = String(form.get("title") || "").trim().slice(0, 80);
  const accent = normalizeHex(form.get("accent")) ?? "#a3243b";
  const sortOrder = Math.round(Number(form.get("sortOrder")) || 0);
  if (!name) return failed("Give the sect a name.");
  if (id) {
    await db.faction.update({ where: { id }, data: { name, title: title || name, accent, sortOrder } });
  } else {
    let slug = slugify(name);
    if (await db.faction.findUnique({ where: { slug } })) slug = `${slug}-${Date.now().toString(36).slice(-4)}`;
    await db.faction.create({ data: { name, slug, title: title || name, accent, sortOrder } });
  }
  revalidatePath("/", "layout");
  return done(id ? `Saved ${name}` : `Added ${name}`);
}

export async function adminDeleteFaction(form: FormData): Promise<ActionResult> {
  await requireAdmin();
  if (String(form.get("confirm") || "").trim() !== "DELETE") return failed("Type DELETE in the box first, to confirm.");
  const f = await db.faction.findUnique({ where: { id: String(form.get("id") || "") } });
  if (!f) return failed("That sect doesn't exist any more.");
  await db.$transaction([
    // a ghoul or mortal whose first sect this was keeps their second one as their only sect
    db.$executeRaw`UPDATE "Character" SET "sectId" = "secondSectId", "secondSectId" = NULL WHERE "sectId" = ${f.id} AND "secondSectId" IS NOT NULL`,
    db.faction.delete({ where: { id: f.id } }),
  ]);
  revalidatePath("/", "layout");
  return done(`Deleted ${f.name}`);
}

/** Sets which pairs of sects one player may not have characters in at the same time. */
export async function adminSaveExclusions(form: FormData): Promise<ActionResult> {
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
  return done();
}

export async function adminSetUserAdmin(form: FormData): Promise<ActionResult> {
  const me = await requireAdmin();
  const id = String(form.get("id") || "");
  if (id === me.id) return failed("You can't change your own admin rights."); // don't lock yourself out
  const target = await db.user.findUnique({ where: { id } });
  if (!target) return failed("That player doesn't exist any more.");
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
  return done(`Saved ${target.displayName}'s admin rights`);
}
