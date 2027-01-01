import type { PrismaClient } from "@prisma/client";
import { Prisma } from "@prisma/client";
import { ensureDefaults } from "./defaults";
import { isCurrentIn } from "./perms";
import { awardTitles } from "./titles";

export const MONTH_KEY_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

export function currentMonthKey(now = new Date()): string {
  const tz = process.env.MONTH_TIMEZONE || "America/New_York";
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit" })
    .formatToParts(now);
  const y = parts.find((p) => p.type === "year")!.value;
  const m = parts.find((p) => p.type === "month")!.value;
  return `${y}-${m}`;
}

/** Today as YYYY-MM-DD, in the same time zone as the months. */
export function currentDayKey(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: process.env.MONTH_TIMEZONE || "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export function monthLabel(key: string): string {
  const [y, m] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleString("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

export function isCurrentMonth(key: string) {
  return key === currentMonthKey();
}

/**
 * Makes sure the month exists. A new month starts as a copy of the latest earlier month, sect by sect:
 * every character that was playing in a sect's table, is still active and is still in that sect keeps
 * playing there, and their entries carry over so players only change what is different. Characters who left
 * a sect stay in its table (frozen) until the month ends, and aren't in the next one.
 */
export async function ensureMonth(db: PrismaClient, key: string): Promise<void> {
  await createMonth(db, key);
  // the first request of a new month also hands out the last month's titles
  if (key === currentMonthKey()) {
    // titles are a bonus: if awarding fails, the site keeps working and the next request tries again
    await awardTitles(db, key).catch((e) => console.error("awarding titles failed", e));
  }
}

async function createMonth(db: PrismaClient, key: string): Promise<void> {
  if (await db.month.findUnique({ where: { key } })) return;
  await ensureDefaults(db);

  const prev = await db.month.findFirst({ where: { key: { lt: key } }, orderBy: { key: "desc" } });

  try {
    await db.$transaction(
      async (tx) => {
        await tx.month.create({ data: { key } });
        if (!prev) return;

        // Each sect's table carries over on its own. "sectId|characterId" of everyone still playing.
        const parts = (
          await tx.participation.findMany({
            where: { monthKey: prev.key, character: { status: "ACTIVE" } },
            select: { sectId: true, characterId: true, character: { select: { sectId: true, secondSectId: true } } },
          })
        )
          .filter((p) => isCurrentIn(p.character, p.sectId))
          .map(({ sectId, characterId }) => ({ sectId, characterId }));
        if (parts.length === 0) return;
        await tx.participation.createMany({ data: parts.map((p) => ({ monthKey: key, ...p })) });
        const playing = new Set(parts.map((p) => `${p.sectId}|${p.characterId}`));

        const entries = (
          await tx.entry.findMany({ where: { monthKey: prev.key }, include: { types: true } })
        ).filter((e) => playing.has(`${e.sectId}|${e.fromId}`) && playing.has(`${e.sectId}|${e.toId}`));
        if (entries.length) {
          const created = await tx.entry.createManyAndReturn({
            data: entries.map((e) => ({
              monthKey: key,
              sectId: e.sectId,
              fromId: e.fromId,
              toId: e.toId,
              text: e.text,
              legacyColor: e.legacyColor,
            })),
            select: { id: true, sectId: true, fromId: true, toId: true },
          });
          const newId = new Map(created.map((c) => [`${c.sectId}|${c.fromId}|${c.toId}`, c.id]));
          const typeRows = entries.flatMap((e) =>
            e.types.map((t) => ({ entryId: newId.get(`${e.sectId}|${e.fromId}|${e.toId}`)!, typeId: t.typeId })),
          );
          if (typeRows.length) await tx.entryType.createMany({ data: typeRows });
        }

        const fEntries = (
          await tx.factionEntry.findMany({ where: { monthKey: prev.key }, include: { types: true } })
        ).filter((e) => playing.has(`${e.sectId}|${e.characterId}`));
        if (fEntries.length) {
          const created = await tx.factionEntry.createManyAndReturn({
            data: fEntries.map((e) => ({
              monthKey: key,
              sectId: e.sectId,
              characterId: e.characterId,
              factionId: e.factionId,
              text: e.text,
              legacyColor: e.legacyColor,
            })),
            select: { id: true, sectId: true, characterId: true, factionId: true },
          });
          const newId = new Map(created.map((c) => [`${c.sectId}|${c.characterId}|${c.factionId}`, c.id]));
          const typeRows = fEntries.flatMap((e) =>
            e.types.map((t) => ({ entryId: newId.get(`${e.sectId}|${e.characterId}|${e.factionId}`)!, typeId: t.typeId })),
          );
          if (typeRows.length) await tx.factionEntryType.createMany({ data: typeRows });
        }

        // Cross-sect opinions aren't tied to a sect: they carry over while both characters are active.
        // Whether they show is worked out when they are read.
        const xEntries = await tx.crossEntry.findMany({
          where: { monthKey: prev.key, from: { status: "ACTIVE" }, to: { status: "ACTIVE" } },
          include: { types: true },
        });
        if (xEntries.length) {
          const created = await tx.crossEntry.createManyAndReturn({
            data: xEntries.map((e) => ({ monthKey: key, fromId: e.fromId, toId: e.toId, text: e.text, revealed: e.revealed })),
            select: { id: true, fromId: true, toId: true },
          });
          const newId = new Map(created.map((c) => [`${c.fromId}|${c.toId}`, c.id]));
          const typeRows = xEntries.flatMap((e) => e.types.map((t) => ({ entryId: newId.get(`${e.fromId}|${e.toId}`)!, typeId: t.typeId })));
          if (typeRows.length) await tx.crossEntryType.createMany({ data: typeRows });
        }
      },
      { timeout: 30_000 },
    );
  } catch (e) {
    // Another request created the month at the same moment: that's fine.
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return;
    throw e;
  }
}

/** Resolves the ?m= search param to an existing month key (creating the current month if needed). */
export async function resolveMonth(db: PrismaClient, requested?: string | string[]): Promise<string> {
  const current = currentMonthKey();
  await ensureMonth(db, current);
  const m = typeof requested === "string" ? requested : undefined;
  if (m && MONTH_KEY_RE.test(m) && m !== current) {
    const exists = await db.month.findUnique({ where: { key: m } });
    if (exists) return m;
  }
  return current;
}
