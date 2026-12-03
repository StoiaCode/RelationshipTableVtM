import type { PrismaClient } from "@prisma/client";
import { Prisma } from "@prisma/client";
import { ensureDefaults } from "./defaults";

export const MONTH_KEY_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

export function currentMonthKey(now = new Date()): string {
  const tz = process.env.MONTH_TIMEZONE || "America/New_York";
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit" })
    .formatToParts(now);
  const y = parts.find((p) => p.type === "year")!.value;
  const m = parts.find((p) => p.type === "month")!.value;
  return `${y}-${m}`;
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
 * Makes sure the month exists. A new month starts as a copy of the latest earlier month:
 * every character that was playing and is still active keeps playing, and their entries
 * about each other carry over so players only change what is different.
 */
export async function ensureMonth(db: PrismaClient, key: string): Promise<void> {
  if (await db.month.findUnique({ where: { key } })) return;
  await ensureDefaults(db);

  const prev = await db.month.findFirst({ where: { key: { lt: key } }, orderBy: { key: "desc" } });

  try {
    await db.$transaction(
      async (tx) => {
        await tx.month.create({ data: { key } });
        if (!prev) return;

        const parts = await tx.participation.findMany({
          where: { monthKey: prev.key, character: { status: "ACTIVE" } },
          select: { characterId: true },
        });
        const ids = new Set(parts.map((p) => p.characterId));
        if (ids.size === 0) return;
        await tx.participation.createMany({
          data: [...ids].map((characterId) => ({ monthKey: key, characterId })),
        });

        const entries = await tx.entry.findMany({
          where: { monthKey: prev.key, fromId: { in: [...ids] }, toId: { in: [...ids] } },
          include: { types: true },
        });
        if (entries.length) {
          const created = await tx.entry.createManyAndReturn({
            data: entries.map((e) => ({
              monthKey: key,
              fromId: e.fromId,
              toId: e.toId,
              text: e.text,
              legacyColor: e.legacyColor,
            })),
            select: { id: true, fromId: true, toId: true },
          });
          const newId = new Map(created.map((c) => [`${c.fromId}|${c.toId}`, c.id]));
          const typeRows = entries.flatMap((e) =>
            e.types.map((t) => ({ entryId: newId.get(`${e.fromId}|${e.toId}`)!, typeId: t.typeId })),
          );
          if (typeRows.length) await tx.entryType.createMany({ data: typeRows });
        }

        const fEntries = await tx.factionEntry.findMany({
          where: { monthKey: prev.key, characterId: { in: [...ids] } },
          include: { types: true },
        });
        if (fEntries.length) {
          const created = await tx.factionEntry.createManyAndReturn({
            data: fEntries.map((e) => ({
              monthKey: key,
              characterId: e.characterId,
              factionId: e.factionId,
              text: e.text,
              legacyColor: e.legacyColor,
            })),
            select: { id: true, characterId: true, factionId: true },
          });
          const newId = new Map(created.map((c) => [`${c.characterId}|${c.factionId}`, c.id]));
          const typeRows = fEntries.flatMap((e) =>
            e.types.map((t) => ({ entryId: newId.get(`${e.characterId}|${e.factionId}`)!, typeId: t.typeId })),
          );
          if (typeRows.length) await tx.factionEntryType.createMany({ data: typeRows });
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
