"use server";

import { revalidatePath } from "next/cache";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { requireAdmin, requireAnyAdmin, requireUser, type CurrentUser } from "@/lib/auth";
import { canEditCharacter, canManageCharacter, isAdminOfCharacter, isCurrentIn, isSectAdmin } from "@/lib/perms";
import { currentMonthKey, ensureMonth, isCurrentMonth, MONTH_KEY_RE } from "@/lib/months";
import { crossMonth, shareSect } from "@/lib/cross";
import { markRead, noteChange, same, type Content } from "@/lib/notices";
import { closeQueriesOnChange, CROSS_SCOPE, isQueryReason } from "@/lib/queries";
import { answerable, MAX_QUESTION_LENGTH, monthQuestion, tally } from "@/lib/questions";
import { exclusionConflict, slugify } from "@/lib/sects";
import { cleanFontName } from "@/lib/fonts";
import { contrastText, normalizeHex } from "@/lib/colors";
import { done, failed, type ActionResult } from "@/lib/result";
import { DEFAULT_SCOPE, MAX_TITLE_LENGTH, TONE_RULES } from "@/lib/titleRules";
import { applyMerge, planMerge } from "@/lib/merge";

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
  const prev = await db.entry.findUnique({ where, include: { types: true } });
  const removing = !text.trim() && typeIds.length === 0;

  if (removing) {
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
  const before: Content = prev ? { text: prev.text, typeIds: prev.types.map((t) => t.typeId) } : null;
  const after: Content = removing ? null : { text, typeIds };
  // the player of `to` hears of it, if the character lets them see this table
  const to = await db.character.findUnique({ where: { id: toId }, select: { ownerId: true, status: true, sectId: true, secondSectId: true } });
  if (to && to.status === "ACTIVE" && isCurrentIn(to, sectId))
    await noteChange({ kind: "SECT", monthKey, sectId, fromId, toId, recipientId: to.ownerId, writerId: from.ownerId, before, after });
  // a "What?" about it is answered by changing it
  if (!same(before, after)) await closeQueriesOnChange(monthKey, sectId, fromId, toId);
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

// ---------- updates ----------

/** The notices the Updates page showed (ids, and when it loaded them) are read now. */
export async function markNoticesRead(ids: string[], shownAt: string): Promise<{ ok: true; at: number } | { ok: false; error: string }> {
  const user = await requireUser();
  const at = new Date(shownAt);
  if (!Array.isArray(ids) || Number.isNaN(at.getTime())) return { ok: false, error: "Bad request" };
  await markRead(user.id, ids.map(String).slice(0, 500), at);
  return { ok: true, at: Date.now() };
}

// ---------- cross-sect opinions ----------

/** Whether other players see who plays a character ("Played by" on the character page). */
export async function setHidePlayer(characterId: string, hide: boolean): Promise<Result> {
  const user = await requireUser();
  const ch = await db.character.findUnique({ where: { id: characterId } });
  if (!ch) return { ok: false, error: "Character not found" };
  if (!canManageCharacter(user, ch)) return { ok: false, error: "You can't change this character" };
  await db.character.update({ where: { id: ch.id }, data: { hidePlayer: !!hide } });
  revalidatePath("/", "layout");
  return { ok: true };
}

/** Taking part in the cross-sect tables. Turning it off hides everything, deletes nothing. */
export async function setCrossOptIn(characterId: string, on: boolean): Promise<Result> {
  const user = await requireUser();
  const ch = await db.character.findUnique({ where: { id: characterId } });
  if (!ch) return { ok: false, error: "Character not found" };
  if (!canManageCharacter(user, ch)) return { ok: false, error: "You can't change this character" };
  if (on && !ch.sectId) return { ok: false, error: `${ch.name} needs a sect first` };
  await db.character.update({ where: { id: ch.id }, data: { crossOptIn: !!on } });
  revalidatePath("/", "layout");
  return { ok: true };
}

const crossSelect = {
  id: true,
  name: true,
  ownerId: true,
  sectId: true,
  secondSectId: true,
  crossOptIn: true,
  status: true,
} as const;

/** Whether a character plays this month in one of the sects they are in now. */
async function playsIn(monthKey: string, c: { id: string; sectId: string | null; secondSectId: string | null }) {
  const parts = await db.participation.findMany({ where: { monthKey, characterId: c.id }, select: { sectId: true } });
  return parts.some((p) => isCurrentIn(c, p.sectId));
}

export async function saveCrossEntry(input: {
  monthKey: string;
  fromId: string;
  toId: string;
  text: string;
  typeIds: string[];
}): Promise<Result> {
  const user = await requireUser();
  const { monthKey, fromId, toId } = input;
  if (!MONTH_KEY_RE.test(monthKey) || !(await db.month.findUnique({ where: { key: monthKey } })))
    return { ok: false, error: "Bad month" };
  if (fromId === toId) return { ok: false, error: "Not about themself" };
  const [from, to] = await Promise.all([
    db.character.findUnique({ where: { id: fromId }, select: crossSelect }),
    db.character.findUnique({ where: { id: toId }, select: crossSelect }),
  ]);
  if (!from || !to) return { ok: false, error: "Character not found" };
  // the player in the current month; admins of the writer's sect (moderation) in any month
  if (!isAdminOfCharacter(user, from) && !(from.ownerId === user.id && isCurrentMonth(monthKey)))
    return { ok: false, error: "You can't edit this character here" };
  if (!from.crossOptIn) return { ok: false, error: `Cross-sect opinions are off for ${from.name}` };
  if (!to.crossOptIn) return { ok: false, error: `${to.name} doesn't take part in cross-sect opinions` };
  if (!from.sectId || !to.sectId) return { ok: false, error: "Both characters must be in a sect" };
  if (shareSect(from, to)) return { ok: false, error: `${to.name} is in a sect with ${from.name}: that goes in the sect's own table` };
  if (!(await playsIn(monthKey, from)) || !(await playsIn(monthKey, to)))
    return { ok: false, error: "Both characters must be playing this month" };

  const text = String(input.text ?? "").slice(0, MAX_TEXT);
  const typeIds = await validTypeIds(input.typeIds);
  const where = { monthKey_fromId_toId: { monthKey, fromId, toId } };
  const prev = await db.crossEntry.findUnique({ where, include: { types: true } });
  const removing = !text.trim() && typeIds.length === 0;
  if (removing) {
    await db.crossEntry.deleteMany({ where: { monthKey, fromId, toId } });
  } else {
    await db.$transaction(async (tx) => {
      const before = await tx.crossEntry.findUnique({ where, include: { types: true } });
      // a revealed opinion that changes is hidden again: its player revealed what it said before
      const same =
        !!before &&
        before.text === text &&
        before.types.map((t) => t.typeId).sort().join() === [...typeIds].sort().join();
      const entry = await tx.crossEntry.upsert({
        where,
        create: { monthKey, fromId, toId, text },
        update: { text, revealed: same ? before!.revealed : false },
      });
      await tx.crossEntryType.deleteMany({ where: { entryId: entry.id } });
      if (typeIds.length) await tx.crossEntryType.createMany({ data: typeIds.map((typeId) => ({ entryId: entry.id, typeId })) });
    });
  }
  const beforeC: Content = prev ? { text: prev.text, typeIds: prev.types.map((t) => t.typeId) } : null;
  const afterC: Content = removing ? null : { text, typeIds };
  // only once `to` can see it: active, and in the cross-sect tables themself
  if (to.status === "ACTIVE" && (await crossMonth(monthKey)).active.has(toId))
    await noteChange({ kind: "CROSS", monthKey, sectId: null, fromId, toId, recipientId: to.ownerId, writerId: from.ownerId, before: beforeC, after: afterC });
  // a "What?" about it is answered by changing it
  if (!same(beforeC, afterC)) await closeQueriesOnChange(monthKey, CROSS_SCOPE, fromId, toId);
  revalidatePath("/", "layout");
  return { ok: true };
}

/** The player of the character an opinion is about lets (or stops letting) everyone who sees the cell read it. */
export async function revealCrossEntry(input: { monthKey: string; fromId: string; toId: string; revealed: boolean }): Promise<Result> {
  const user = await requireUser();
  const { monthKey, fromId, toId } = input;
  if (!MONTH_KEY_RE.test(monthKey)) return { ok: false, error: "Bad month" };
  const entry = await db.crossEntry.findUnique({
    where: { monthKey_fromId_toId: { monthKey, fromId, toId } },
    include: { to: { select: { ownerId: true, name: true } } },
  });
  if (!entry) return { ok: false, error: "That opinion is gone" };
  if (entry.to.ownerId !== user.id && !user.isAdmin) return { ok: false, error: `Only ${entry.to.name}'s player can do that` };
  await db.crossEntry.update({ where: { id: entry.id }, data: { revealed: !!input.revealed } });
  revalidatePath("/", "layout");
  return { ok: true };
}

// ---------- "What?" questions about entries ----------

/**
 * The player of the character an entry is about asks its writer's player about it, with one of the fixed
 * reasons. Only this month's entries, one question per entry (again once the writer has changed it).
 */
export async function askAboutEntry(input: {
  monthKey: string;
  scope: string;
  fromId: string;
  toId: string;
  reason: string;
}): Promise<Result> {
  const user = await requireUser();
  const { monthKey, scope, fromId, toId, reason } = input;
  if (!isQueryReason(reason) || typeof scope !== "string" || fromId === toId) return { ok: false, error: "Bad request" };
  if (!MONTH_KEY_RE.test(monthKey) || !isCurrentMonth(monthKey)) return { ok: false, error: "Only this month's entries can be asked about" };
  const sel = { name: true, ownerId: true, sectId: true, secondSectId: true } as const;
  const [from, to] = await Promise.all([
    db.character.findUnique({ where: { id: fromId }, select: sel }),
    db.character.findUnique({ where: { id: toId }, select: sel }),
  ]);
  if (!from || !to) return { ok: false, error: "Character not found" };
  if (to.ownerId !== user.id) return { ok: false, error: `Only ${to.name}'s player can ask about this` };
  if (!from.ownerId) return { ok: false, error: `Nobody plays ${from.name} yet` };
  if (from.ownerId === user.id) return { ok: false, error: "You wrote that yourself" };

  // the entry as the asker sees it
  let entry: Content = null;
  if (scope === CROSS_SCOPE) {
    const e = (await crossMonth(monthKey)).shown.find((r) => r.fromId === fromId && r.toId === toId);
    if (e) entry = { text: e.text, typeIds: e.typeIds };
  } else if (isCurrentIn(to, scope)) {
    const e = await db.entry.findUnique({
      where: { monthKey_sectId_fromId_toId: { monthKey, sectId: scope, fromId, toId } },
      include: { types: true },
    });
    if (e) entry = { text: e.text, typeIds: e.types.map((t) => t.typeId) };
  }
  if (!entry) return { ok: false, error: "That entry is gone" };

  const sectId = scope === CROSS_SCOPE ? null : scope;
  const writerId = from.ownerId;
  const refused = await db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`query|${monthKey}|${scope}|${fromId}|${toId}`}))`;
    const prev = await tx.entryQuery.findUnique({ where: { monthKey_scope_fromId_toId: { monthKey, scope, fromId, toId } } });
    if (prev && prev.closedAs !== "CHANGED")
      return prev.closedAt ? `${from.name}'s player kept this entry as it is` : "You already asked about this entry";
    const q = prev
      ? await tx.entryQuery.update({ where: { id: prev.id }, data: { reason, askedAt: new Date(), closedAt: null, closedAs: null } })
      : await tx.entryQuery.create({ data: { monthKey, sectId, scope, fromId, toId, reason } });
    await tx.notice.deleteMany({ where: { queryId: q.id } });
    await tx.notice.create({
      data: {
        userId: writerId,
        kind: "QUERY",
        monthKey,
        sectId,
        fromId,
        toId,
        beforeTypeIds: [],
        afterText: entry!.text,
        afterTypeIds: entry!.typeIds,
        queryId: q.id,
      },
    });
    return null;
  });
  if (refused) return { ok: false, error: refused };
  revalidatePath("/", "layout");
  return { ok: true };
}

/** The asker takes their question back while it is open; the writer's notice goes with it. */
export async function withdrawQuestion(queryId: string): Promise<Result> {
  const user = await requireUser();
  const q = await db.entryQuery.findUnique({ where: { id: String(queryId) }, include: { to: { select: { ownerId: true } } } });
  if (!q || q.to.ownerId !== user.id) return { ok: false, error: "That question is gone" };
  if (q.closedAt) return { ok: false, error: "It has been answered already" };
  await db.entryQuery.deleteMany({ where: { id: q.id, closedAt: null } });
  revalidatePath("/", "layout");
  return { ok: true };
}

/** The writer keeps the entry as it is: the question is closed and can't be asked again this month. */
export async function keepEntry(queryId: string): Promise<Result> {
  const user = await requireUser();
  const q = await db.entryQuery.findUnique({ where: { id: String(queryId) }, include: { from: { select: { ownerId: true } } } });
  if (!q || q.from.ownerId !== user.id) return { ok: false, error: "That question is gone" };
  if (!isCurrentMonth(q.monthKey)) return { ok: false, error: "That question closed with its month" };
  await db.$transaction([
    db.entryQuery.updateMany({ where: { id: q.id, closedAt: null }, data: { closedAt: new Date(), closedAs: "KEPT" } }),
    db.notice.updateMany({ where: { queryId: q.id, readAt: null }, data: { readAt: new Date() } }),
  ]);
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

// ---------- question of the month ----------

/** One answer per account; it can be changed until the month ends. Returns the votes, which are shown once you answered. */
export async function answerQuestion(
  monthKey: string,
  characterId: string,
): Promise<{ ok: true; votes: Record<string, number> } | { ok: false; error: string }> {
  const user = await requireUser();
  const key = currentMonthKey();
  if (monthKey !== key) return { ok: false, error: "A new month has started. Reload the page for its question." };
  await ensureMonth(db, key);
  if (!(await monthQuestion(key))) return { ok: false, error: "There is no question this month." };
  const chars = await answerable(user, key);
  const ch = chars.find((c) => c.id === characterId);
  if (!ch) return { ok: false, error: "That character isn't playing this month in a sect of yours." };
  if (ch.ownerId === user.id) return { ok: false, error: "Pick someone else's character." };
  await db.questionAnswer.upsert({
    where: { monthKey_userId: { monthKey: key, userId: user.id } },
    create: { monthKey: key, userId: user.id, characterId: ch.id },
    update: { characterId: ch.id },
  });
  return { ok: true, votes: await tally(key, chars.map((c) => c.id)) };
}

const readQuestion = (form: FormData) => String(form.get("text") || "").trim().replace(/\s+/g, " ").slice(0, MAX_QUESTION_LENGTH);

export async function adminSaveQuestion(form: FormData): Promise<ActionResult> {
  await requireAdmin();
  const id = String(form.get("id") || "");
  const text = readQuestion(form);
  if (!text) return failed("Write the question first.");
  if (id) {
    const { count } = await db.question.updateMany({ where: { id }, data: { text } });
    if (!count) return failed("That question doesn't exist any more.");
  } else await db.question.create({ data: { text } });
  revalidatePath("/", "layout");
  return done(id ? "Question saved" : "Question added");
}

export async function adminDeleteQuestion(form: FormData): Promise<ActionResult> {
  await requireAdmin();
  await db.question.deleteMany({ where: { id: String(form.get("id") || "") } });
  revalidatePath("/", "layout");
  return done("Question deleted");
}

/** Asks this question this month instead, as long as nobody has answered the current one. */
export async function adminAskQuestion(form: FormData): Promise<ActionResult> {
  await requireAdmin();
  const key = currentMonthKey();
  await ensureMonth(db, key);
  const q = await db.question.findUnique({ where: { id: String(form.get("id") || "") } });
  if (!q) return failed("That question doesn't exist any more.");
  const { count } = await db.month.updateMany({
    where: { key, answers: { none: {} } },
    data: { questionId: q.id, questionText: q.text },
  });
  if (!count) return failed("Someone has already answered this month's question, so it stays.");
  revalidatePath("/", "layout");
  return done("That is this month's question now");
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
 * sect only, and one player's active Kindred can't be in two sects that exclude each other. `ch.status` is the
 * status they will have.
 */
async function kindredError(
  ch: { id: string; name: string; status: Status; sectId: string | null; secondSectId: string | null },
  ownerId: string | null,
  byOwner: boolean,
): Promise<string | null> {
  if (ch.secondSectId) return `${ch.name} is around two sects, and Kindred are in one. Leave one of the sects first.`;
  if (!ownerId || !ch.sectId || ch.status !== "ACTIVE") return null;
  const clash = await exclusionConflict(ownerId, ch.sectId, ch.id);
  if (!clash) return null;
  return `${byOwner ? "You have" : "That player has"} a Kindred in ${clash}, so ${ch.name} can't be an active Kindred here as well.`;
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
 * Moves a character to another sect. Of a ghoul's or mortal's two sects, `fromSectId` says which one they
 * leave (the first if it isn't given); the other stays. The old sect keeps them on its list, frozen, and is not told. Players move their own characters (Kindred within the
 * exclusion rules); admins of the character's sects can too.
 */
export async function changeSect(form: FormData): Promise<ActionResult> {
  const user = await requireUser();
  const ch = await db.character.findUnique({ where: { id: String(form.get("id") || "") } });
  const sect = await db.faction.findUnique({ where: { id: String(form.get("sectId") || "") } });
  if (!ch || !sect) return failed("Character or sect not found.");
  if (isCurrentIn(ch, sect.id)) return done(`${ch.name} is already in ${sect.name}`);
  if (!canManageCharacter(user, ch)) return failed("You can't move this character.");
  if (ch.kind === "KINDRED" && ch.status === "ACTIVE" && ch.ownerId) {
    const clash = await exclusionConflict(ch.ownerId, sect.id, ch.id);
    if (clash)
      return failed(
        `${ch.ownerId === user.id ? "You have" : "Their player has"} a Kindred in ${clash}, so ${ch.name} can't join ${sect.name}.`,
      );
  }
  const from = String(form.get("fromSectId") || "");
  if (from && !isCurrentIn(ch, from)) return failed(`${ch.name} isn't in that sect any more. Reload the page.`);
  await joinSect(ch.id, sect.id, ch.status === "ACTIVE", from && from === ch.secondSectId ? "second" : "first");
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

type Status = "ACTIVE" | "RETIRED" | "DEAD";
const STATUS_LABEL: Record<Status, string> = { ACTIVE: "active", RETIRED: "retired", DEAD: "dead" };

function readStatus(v: unknown): Status | null {
  return v === "ACTIVE" || v === "RETIRED" || v === "DEAD" ? v : null;
}

/**
 * Active, retired or dead. Set by the player (or an admin of the character). Months already joined stay as
 * they are: a retired or dead character is marked there and isn't carried over to the next month. Only active
 * characters let their player see a sect's tables, and only active Kindred count for the sect pairs.
 */
export async function setStatus(form: FormData): Promise<ActionResult> {
  const user = await requireUser();
  const ch = await db.character.findUnique({ where: { id: String(form.get("id") || "") } });
  const status = readStatus(form.get("status"));
  if (!ch) return failed("That character doesn't exist any more.");
  if (!status) return failed("Pick active, retired or dead.");
  if (!canManageCharacter(user, ch)) return failed("You can't change this character.");
  if (status === ch.status) return done();
  // coming back: their player may have Kindred elsewhere by now
  if (status === "ACTIVE" && ch.kind === "KINDRED") {
    const err = await kindredError({ ...ch, status }, ch.ownerId, ch.ownerId === user.id);
    if (err) return failed(err);
  }
  await db.character.update({ where: { id: ch.id }, data: { status } });
  revalidatePath("/", "layout");
  return done(`${ch.name} is ${STATUS_LABEL[status]} now`);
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
  if (ownerId && !(await db.user.findUnique({ where: { id: ownerId } }))) return failed("That player doesn't exist any more.");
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
  const status = readStatus(form.get("status") ?? "ACTIVE");
  const kind = readKind(form.get("kind") ?? ch.kind);
  if (!status) return failed("Unknown status.");
  if (!kind) return failed("Pick Kindred, ghoul or mortal.");
  if (ownerId && !(await db.user.findUnique({ where: { id: ownerId } }))) return failed("That player doesn't exist any more.");
  // a Kindred (or someone becoming one) must fit their player's other Kindred
  if (kind === "KINDRED" && (ownerId !== ch.ownerId || ch.kind !== "KINDRED" || (status === "ACTIVE" && ch.status !== "ACTIVE"))) {
    const err = await kindredError({ ...ch, status }, ownerId, false);
    if (err) return failed(err);
  }
  await db.character.update({
    where: { id: ch.id },
    data: { ownerId, kind, status },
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

export type RelationTypeInput = {
  id: string;
  name: string;
  color: string;
  textColor: string;
  tone: string;
  archived: boolean;
};

function cleanRelationType(t: RelationTypeInput) {
  const name = String(t.name ?? "").trim().slice(0, 40);
  const color = normalizeHex(t.color);
  if (!name) return { error: "Every type needs a name." } as const;
  if (!color) return { error: `Pick a colour for ${name}.` } as const;
  const tone = t.tone === "POSITIVE" || t.tone === "NEGATIVE" ? t.tone : ("NEUTRAL" as const);
  return { data: { name, color, textColor: normalizeHex(t.textColor) ?? contrastText(color), tone, archived: !!t.archived } } as const;
}

/** A new relationship type, added at the end of the list. */
export async function adminCreateRelationType(form: FormData): Promise<ActionResult> {
  await requireAdmin();
  const color = normalizeHex(form.get("color"));
  const clean = cleanRelationType({
    id: "",
    name: String(form.get("name") || ""),
    color: color ?? "",
    textColor: color ? contrastText(color) : "",
    tone: String(form.get("tone") || "NEUTRAL"),
    archived: false,
  });
  if ("error" in clean) return failed(clean.error!);
  if (await db.relationType.findUnique({ where: { name: clean.data.name } })) return failed(`There is already a type called ${clean.data.name}.`);
  const max = await db.relationType.aggregate({ _max: { sortOrder: true } });
  await db.relationType.create({ data: { ...clean.data, sortOrder: (max._max.sortOrder ?? -1) + 1 } });
  revalidatePath("/", "layout");
  return done(`Added ${clean.data.name}`);
}

/** Saves the given relationship types (one, or every one that was edited) in one go: all or nothing. */
export async function adminSaveRelationTypes(rows: RelationTypeInput[]): Promise<ActionResult> {
  await requireAdmin();
  if (!Array.isArray(rows) || rows.length === 0) return done("Nothing to save");
  const updates: { id: string; data: NonNullable<ReturnType<typeof cleanRelationType>["data"]> }[] = [];
  for (const r of rows.slice(0, 200)) {
    const clean = cleanRelationType(r);
    if ("error" in clean) return failed(clean.error!);
    updates.push({ id: String(r.id), data: clean.data });
  }
  const names = updates.map((u) => u.data.name.toLowerCase());
  const dupe = names.find((n, i) => names.indexOf(n) !== i);
  if (dupe) return failed(`Two types are called ${updates.find((u) => u.data.name.toLowerCase() === dupe)!.data.name}.`);
  const existing = new Set((await db.relationType.findMany({ where: { id: { in: updates.map((u) => u.id) } }, select: { id: true } })).map((t) => t.id));
  if (updates.some((u) => !existing.has(u.id))) return failed("One of these types doesn't exist any more. Reload the page.");
  try {
    await db.$transaction(async (tx) => {
      // names are unique: park the edited ones on temporary names first, so two types can swap names
      for (const u of updates) await tx.relationType.update({ where: { id: u.id }, data: { name: `~renaming~${u.id}` } });
      for (const u of updates) await tx.relationType.update({ where: { id: u.id }, data: u.data });
    });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002")
      return failed("Another type already has one of these names.");
    throw e;
  }
  revalidatePath("/", "layout");
  return done(updates.length === 1 ? `Saved ${updates[0].data.name}` : `Saved ${updates.length} types`);
}

/** Puts the relationship types in the given order (as dragged on the Admin page). */
export async function adminReorderRelationTypes(ids: string[]): Promise<ActionResult> {
  await requireAdmin();
  const all = await db.relationType.findMany({ orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { id: true } });
  const known = new Set(all.map((t) => t.id));
  const wanted = (Array.isArray(ids) ? ids : []).map(String).filter((id, i, a) => known.has(id) && a.indexOf(id) === i);
  // types the page didn't know about (added meanwhile) keep their place after the others
  const order = [...wanted, ...all.map((t) => t.id).filter((id) => !wanted.includes(id))];
  await db.$transaction(order.map((id, i) => db.relationType.update({ where: { id }, data: { sortOrder: i } })));
  revalidatePath("/", "layout");
  return done("Order saved");
}

/** Pairs two types that mean the same from the other side (Sire of / Childe of). Earlier pairs of either end. */
export async function adminPairTypes(form: FormData): Promise<ActionResult> {
  await requireAdmin();
  const a = String(form.get("a") || "");
  const b = String(form.get("b") || "");
  if (!a || !b) return failed("Pick two types.");
  if (a === b) return failed("A type can't be its own other side. Types that read the same both ways (Rival) need no pair.");
  const found = await db.relationType.findMany({ where: { id: { in: [a, b] } }, select: { id: true, name: true } });
  if (found.length !== 2) return failed("One of these types doesn't exist any more. Reload the page.");
  await db.$transaction([
    db.relationType.updateMany({ where: { OR: [{ id: { in: [a, b] } }, { oppositeId: { in: [a, b] } }] }, data: { oppositeId: null } }),
    db.relationType.update({ where: { id: a }, data: { oppositeId: b } }),
    db.relationType.update({ where: { id: b }, data: { oppositeId: a } }),
  ]);
  revalidatePath("/", "layout");
  const name = new Map(found.map((t) => [t.id, t.name]));
  return done(`${name.get(a)} and ${name.get(b)} are now each other's other side`);
}

export async function adminUnpairType(form: FormData): Promise<ActionResult> {
  await requireAdmin();
  const id = String(form.get("id") || "");
  await db.relationType.updateMany({ where: { OR: [{ id }, { oppositeId: id }] }, data: { oppositeId: null } });
  revalidatePath("/", "layout");
  return done("Pair removed");
}

export async function adminDeleteRelationType(form: FormData): Promise<ActionResult> {
  await requireAdmin();
  const id = String(form.get("id") || "");
  const t = await db.relationType.findUnique({ where: { id } });
  if (!t) return failed("That type doesn't exist any more.");
  const used =
    (await db.entryType.count({ where: { typeId: id } })) +
    (await db.factionEntryType.count({ where: { typeId: id } })) +
    (await db.crossEntryType.count({ where: { typeId: id } }));
  // Used types are archived so old months keep their colours.
  if (used) await db.relationType.update({ where: { id }, data: { archived: true } });
  else
    await db.$transaction([
      db.titleRule.deleteMany({ where: { rule: { in: [`got:${id}`, `gave:${id}`] } } }),
      db.relationType.delete({ where: { id } }),
    ]);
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
    const embedOpinion = form.get("embedOpinion") === "on";
    await db.faction.update({ where: { id }, data: { name, title: title || name, accent, sortOrder, embedOpinion } });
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

/**
 * Saves the title names from the Admin page. Fields are "t|<scope>|<rule>". In the default column an
 * empty field switches the title off; in a sect's column an empty field uses the default and "-"
 * switches it off for that sect. Only scopes the user administers are touched.
 */
export async function adminSaveTitles(form: FormData): Promise<ActionResult> {
  const me = await requireAnyAdmin();
  const types = await db.relationType.findMany({ select: { id: true } });
  const rules = new Set<string>([...TONE_RULES.map((r) => r.rule), ...types.flatMap((t) => [`got:${t.id}`, `gave:${t.id}`])]);
  const sectIds = new Set((await db.faction.findMany({ select: { id: true } })).map((f) => f.id));
  const ops: Prisma.PrismaPromise<unknown>[] = [];
  for (const [key, raw] of form.entries()) {
    const [tag, scope, rule] = key.split("|");
    if (tag !== "t" || !rules.has(rule) || typeof raw !== "string") continue;
    if (scope === DEFAULT_SCOPE ? !me.isAdmin : !sectIds.has(scope) || !isSectAdmin(me, scope)) continue;
    const value = raw.trim().replace(/\s+/g, " ").slice(0, MAX_TITLE_LENGTH);
    const where = { scope_rule: { scope, rule } };
    if (!value) ops.push(db.titleRule.deleteMany({ where: { scope, rule } }));
    else {
      const title = scope !== DEFAULT_SCOPE && value === "-" ? "" : value;
      ops.push(db.titleRule.upsert({ where, create: { scope, rule, title }, update: { title } }));
    }
  }
  await db.$transaction(ops);
  revalidatePath("/admin");
  return done("Titles saved");
}

/** The owner of a character (or an admin) takes one of its titles off its page, or puts it back. */
export async function setTitleHidden(titleId: string, hidden: boolean): Promise<Result> {
  const user = await requireUser();
  const t = await db.title.findUnique({
    where: { id: String(titleId) },
    include: { character: { select: { ownerId: true, sectId: true, secondSectId: true } } },
  });
  if (!t) return { ok: false, error: "That title is gone" };
  if (!canManageCharacter(user, t.character) && !isSectAdmin(user, t.sectId)) return { ok: false, error: "Not your character" };
  await db.title.update({ where: { id: t.id }, data: { hidden: !!hidden } });
  revalidatePath("/", "layout");
  return { ok: true };
}

const DISCORD_ID_RE = /^\d{17,20}$/;

/** Lets a Discord account log in without being on the Discord server. */
export async function adminAllowLogin(form: FormData): Promise<ActionResult> {
  await requireAdmin();
  const discordId = String(form.get("discordId") || "").trim();
  const note = String(form.get("note") || "").trim().replace(/\s+/g, " ").slice(0, 200);
  if (!DISCORD_ID_RE.test(discordId))
    return failed("That isn't a Discord user ID: it is a number of 17 to 20 digits (right-click the name → Copy User ID).");
  await db.allowedLogin.upsert({ where: { discordId }, create: { discordId, note }, update: { note } });
  revalidatePath("/admin");
  return done("Added: they can log in now");
}

/** Takes a Discord account off the list and logs it out everywhere; if it is on the server, it can log in again. */
export async function adminDisallowLogin(form: FormData): Promise<ActionResult> {
  await requireAdmin();
  const discordId = String(form.get("discordId") || "");
  await db.$transaction([
    db.allowedLogin.deleteMany({ where: { discordId } }),
    db.session.deleteMany({ where: { user: { discordId } } }),
  ]);
  revalidatePath("/admin");
  return done("Removed and logged out");
}

/** "Not the same" in the duplicate finder: the pair isn't suggested again. */
export async function adminNotDuplicate(form: FormData): Promise<ActionResult> {
  await requireAdmin();
  const [aId, bId] = [String(form.get("a") || ""), String(form.get("b") || "")].sort();
  if (!aId || aId === bId) return failed("Pick two characters.");
  const found = await db.character.count({ where: { id: { in: [aId, bId] } } });
  if (found !== 2) return failed("One of them doesn't exist any more.");
  await db.notDuplicate.upsert({ where: { aId_bId: { aId, bId } }, create: { aId, bId }, update: {} });
  revalidatePath("/admin/duplicates");
  return done("Won't be suggested again");
}

/**
 * Merges the character `drop` into `keep` (see lib/merge). The admin picks the kept character's current
 * sect (and second sect for ghouls and mortals) from the two characters' current sects; the other sects
 * are kept as sects the character left.
 */
export async function adminMergeCharacters(form: FormData): Promise<ActionResult> {
  await requireAdmin();
  if (String(form.get("confirm") || "").trim() !== "MERGE") return failed("Type MERGE in the box first, to confirm.");
  const keepId = String(form.get("keep") || "");
  const dropId = String(form.get("drop") || "");
  if (!keepId || keepId === dropId) return failed("Pick two different characters.");
  const sectId = String(form.get("sectId") || "") || null;
  const secondSectId = String(form.get("secondSectId") || "") || null;

  const result = await db.$transaction(
    async (tx) => {
      // one merge at a time, so two admins can't merge the same characters at once
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('merge-characters'))`;
      const [keep, drop] = await Promise.all([
        tx.character.findUnique({ where: { id: keepId } }),
        tx.character.findUnique({ where: { id: dropId } }),
      ]);
      if (!keep || !drop) return failed("One of them doesn't exist any more.");
      if (keep.ownerId && drop.ownerId && keep.ownerId !== drop.ownerId)
        return failed("They belong to different players. Give both the same player (or none) first.");
      const options = new Set([keep.sectId, keep.secondSectId, drop.sectId, drop.secondSectId].filter((x): x is string => !!x));
      if (sectId ? !options.has(sectId) : options.size > 0) return failed("Pick the current sect.");
      if (secondSectId && (keep.kind === "KINDRED" || secondSectId === sectId || !options.has(secondSectId)))
        return failed("That second sect doesn't work here.");

      const plan = await planMerge(tx, keep.id, drop.id);
      await applyMerge(tx, plan, {
        ownerId: keep.ownerId ?? drop.ownerId,
        playerHint: keep.playerHint ?? drop.playerHint,
        crossOptIn: keep.crossOptIn || drop.crossOptIn,
        hidePlayer: keep.hidePlayer || drop.hidePlayer,
        sectId,
        secondSectId,
      });
      return done(drop.name === keep.name ? `Merged the two ${keep.name}` : `Merged ${drop.name} into ${keep.name}`, "/admin/duplicates");
    },
    { timeout: 60_000 },
  );
  if (result.ok) revalidatePath("/", "layout");
  return result;
}
