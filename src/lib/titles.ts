import type { PrismaClient } from "@prisma/client";
import { titleCounts, titleWinners } from "./stats";
import { DEFAULT_SCOPE } from "./titleRules";
import type { EntryLite } from "./data";

// the current month for which the previous month's titles are known to be awarded
let checkedFor: string | null = null;

/**
 * Awards the titles of the month before `currentKey`, once. Each sect's own table counts (cross-sect
 * opinions and sect views don't); the owners of the winners get a notice on the Updates page.
 */
export async function awardTitles(db: PrismaClient, currentKey: string): Promise<void> {
  if (checkedFor === currentKey) return;
  const prev = await db.month.findFirst({
    where: { key: { lt: currentKey } },
    orderBy: { key: "desc" },
    select: { key: true, titlesAt: true },
  });
  if (prev && !prev.titlesAt) {
    await db.$transaction(
      async (tx) => {
        // whoever sets titlesAt first awards; a second request waits for the row and then finds it set
        const claimed = await tx.month.updateMany({ where: { key: prev.key, titlesAt: null }, data: { titlesAt: new Date() } });
        if (claimed.count === 0) return;

        const [sects, rules, types, parts, entries] = await Promise.all([
          tx.faction.findMany({ select: { id: true } }),
          tx.titleRule.findMany(),
          tx.relationType.findMany({ select: { id: true, name: true, color: true, textColor: true, archived: true, tone: true, oppositeId: true } }),
          tx.participation.findMany({ where: { monthKey: prev.key }, select: { sectId: true, characterId: true } }),
          tx.entry.findMany({ where: { monthKey: prev.key }, include: { types: { select: { typeId: true } } } }),
        ]);
        const defaults = new Map(rules.filter((r) => r.scope === DEFAULT_SCOPE).map((r) => [r.rule, r.title]));

        const rows: { monthKey: string; sectId: string; characterId: string; rule: string; title: string; count: number; shared: boolean }[] = [];
        for (const sect of sects) {
          const own = new Map(rules.filter((r) => r.scope === sect.id).map((r) => [r.rule, r.title]));
          const playing = new Set(parts.filter((p) => p.sectId === sect.id).map((p) => p.characterId));
          if (playing.size === 0) continue;
          const table: Record<string, EntryLite> = {};
          for (const e of entries)
            if (e.sectId === sect.id)
              table[`${e.fromId}|${e.toId}`] = { text: e.text, typeIds: e.types.map((t) => t.typeId), legacyColor: e.legacyColor };
          const counts = titleCounts(table, types, playing);

          for (const rule of new Set([...defaults.keys(), ...own.keys()])) {
            const title = (own.has(rule) ? own.get(rule)! : defaults.get(rule)!).trim();
            if (!title) continue;
            const won = titleWinners(counts.get(rule));
            if (!won) continue;
            for (const characterId of won.ids)
              rows.push({ monthKey: prev.key, sectId: sect.id, characterId, rule, title, count: won.count, shared: won.ids.length > 1 });
          }
        }
        if (rows.length === 0) return;

        const titles = await tx.title.createManyAndReturn({ data: rows, skipDuplicates: true, select: { id: true, sectId: true, characterId: true } });
        const owners = new Map(
          (
            await tx.character.findMany({
              where: { id: { in: [...new Set(titles.map((t) => t.characterId))] }, ownerId: { not: null } },
              select: { id: true, ownerId: true },
            })
          ).map((c) => [c.id, c.ownerId!]),
        );
        const notices = titles
          .filter((t) => owners.has(t.characterId))
          .map((t) => ({
            userId: owners.get(t.characterId)!,
            kind: "TITLE" as const,
            monthKey: prev.key,
            sectId: t.sectId,
            fromId: t.characterId,
            toId: t.characterId,
            beforeTypeIds: [],
            afterTypeIds: [],
            titleId: t.id,
          }));
        if (notices.length) await tx.notice.createMany({ data: notices });
      },
      { timeout: 60_000 },
    );
  }
  checkedFor = currentKey;
}
