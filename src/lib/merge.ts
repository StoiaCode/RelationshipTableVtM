import type { Prisma } from "@prisma/client";

type Tx = Prisma.TransactionClient;

/** Two entries that would end up in the same place: the one edited last stays. */
export type Collision = {
  kind: "sect" | "sectPage" | "cross";
  monthKey: string;
  sectId: string | null;
  /** the other character, or the sect (sect pages); null for the self-description */
  otherId: string | null;
  direction: "by" | "about";
  keptFrom: "keep" | "drop";
};

export type MergePlan = {
  keepId: string;
  dropId: string;
  /** entries of the dropped character that move over */
  moved: number;
  collisions: Collision[];
  /** entries the two wrote about each other: they are dropped */
  between: number;
  participations: number;
  memberships: number;
  titles: number;
  // the ids the merge works on
  deleteEntryIds: string[];
  moveEntryIds: string[];
  deleteFactionEntryIds: string[];
  moveFactionEntryIds: string[];
  deleteCrossIds: string[];
  moveCrossIds: string[];
  deleteTitleIds: string[];
  moveTitleIds: string[];
};

type Row = { id: string; updatedAt: Date; involvesDrop: boolean; key: string; info: Omit<Collision, "keptFrom"> };

/** Groups rows by where they end up; the one edited last stays, the others go. */
function resolve(rows: Row[], plan: MergePlan, del: string[], move: string[]) {
  const groups = new Map<string, Row[]>();
  for (const r of rows) groups.set(r.key, [...(groups.get(r.key) ?? []), r]);
  for (const group of groups.values()) {
    const winner = group.reduce((a, b) => (b.updatedAt > a.updatedAt ? b : a));
    for (const r of group) if (r !== winner) del.push(r.id);
    if (winner.involvesDrop) move.push(winner.id);
    if (group.length > 1 && group.some((r) => r.involvesDrop) && group.some((r) => !r.involvesDrop))
      plan.collisions.push({ ...winner.info, keptFrom: winner.involvesDrop ? "drop" : "keep" });
  }
}

/**
 * Works out what merging `dropId` into `keepId` does, without changing anything. Everything of the dropped
 * character moves to the kept one; where both have an entry in the same place, the one edited last stays.
 * Entries between the two are dropped.
 */
export async function planMerge(tx: Tx, keepId: string, dropId: string): Promise<MergePlan> {
  const ids = [keepId, dropId];
  const map = (id: string) => (id === dropId ? keepId : id);
  const plan: MergePlan = {
    keepId,
    dropId,
    moved: 0,
    collisions: [],
    between: 0,
    participations: 0,
    memberships: 0,
    titles: 0,
    deleteEntryIds: [],
    moveEntryIds: [],
    deleteFactionEntryIds: [],
    moveFactionEntryIds: [],
    deleteCrossIds: [],
    moveCrossIds: [],
    deleteTitleIds: [],
    moveTitleIds: [],
  };
  const isBetween = (from: string, to: string) => from !== to && ids.includes(from) && ids.includes(to);

  const [entries, fEntries, xEntries, parts, members, titles] = await Promise.all([
    tx.entry.findMany({
      where: { OR: [{ fromId: { in: ids } }, { toId: { in: ids } }] },
      select: { id: true, monthKey: true, sectId: true, fromId: true, toId: true, updatedAt: true },
    }),
    tx.factionEntry.findMany({
      where: { characterId: { in: ids } },
      select: { id: true, monthKey: true, sectId: true, characterId: true, factionId: true, updatedAt: true },
    }),
    tx.crossEntry.findMany({
      where: { OR: [{ fromId: { in: ids } }, { toId: { in: ids } }] },
      select: { id: true, monthKey: true, fromId: true, toId: true, updatedAt: true },
    }),
    tx.participation.findMany({ where: { characterId: { in: ids } } }),
    tx.sectMembership.findMany({ where: { characterId: { in: ids } } }),
    tx.title.findMany({ where: { characterId: { in: ids } }, select: { id: true, characterId: true, monthKey: true, sectId: true, rule: true } }),
  ]);

  const entryRows: Row[] = [];
  for (const e of entries) {
    if (isBetween(e.fromId, e.toId)) {
      plan.between++;
      plan.deleteEntryIds.push(e.id);
      continue;
    }
    const from = map(e.fromId);
    const to = map(e.toId);
    const self = from === to;
    entryRows.push({
      id: e.id,
      updatedAt: e.updatedAt,
      involvesDrop: e.fromId === dropId || e.toId === dropId,
      key: `${e.monthKey}|${e.sectId}|${from}|${to}`,
      info: {
        kind: "sect",
        monthKey: e.monthKey,
        sectId: e.sectId,
        otherId: self ? null : from === keepId ? to : from,
        direction: from === keepId ? "by" : "about",
      },
    });
  }
  resolve(entryRows, plan, plan.deleteEntryIds, plan.moveEntryIds);

  resolve(
    fEntries.map((e) => ({
      id: e.id,
      updatedAt: e.updatedAt,
      involvesDrop: e.characterId === dropId,
      key: `${e.monthKey}|${e.sectId}|${e.factionId}`,
      info: { kind: "sectPage", monthKey: e.monthKey, sectId: e.sectId, otherId: e.factionId, direction: "by" },
    })),
    plan,
    plan.deleteFactionEntryIds,
    plan.moveFactionEntryIds,
  );

  const crossRows: Row[] = [];
  for (const e of xEntries) {
    if (isBetween(e.fromId, e.toId)) {
      plan.between++;
      plan.deleteCrossIds.push(e.id);
      continue;
    }
    const from = map(e.fromId);
    const to = map(e.toId);
    crossRows.push({
      id: e.id,
      updatedAt: e.updatedAt,
      involvesDrop: e.fromId === dropId || e.toId === dropId,
      key: `${e.monthKey}|${from}|${to}`,
      info: { kind: "cross", monthKey: e.monthKey, sectId: null, otherId: from === keepId ? to : from, direction: from === keepId ? "by" : "about" },
    });
  }
  resolve(crossRows, plan, plan.deleteCrossIds, plan.moveCrossIds);

  plan.moved = plan.moveEntryIds.length + plan.moveFactionEntryIds.length + plan.moveCrossIds.length;

  const keptParts = new Set(parts.filter((p) => p.characterId === keepId).map((p) => `${p.monthKey}|${p.sectId}`));
  plan.participations = parts.filter((p) => p.characterId === dropId && !keptParts.has(`${p.monthKey}|${p.sectId}`)).length;
  const keptSects = new Set(members.filter((m) => m.characterId === keepId).map((m) => m.sectId));
  plan.memberships = members.filter((m) => m.characterId === dropId && !keptSects.has(m.sectId)).length;

  const keptTitles = new Set(titles.filter((t) => t.characterId === keepId).map((t) => `${t.monthKey}|${t.sectId}|${t.rule}`));
  for (const t of titles.filter((t) => t.characterId === dropId)) {
    if (keptTitles.has(`${t.monthKey}|${t.sectId}|${t.rule}`)) plan.deleteTitleIds.push(t.id);
    else plan.moveTitleIds.push(t.id);
  }
  plan.titles = plan.moveTitleIds.length;

  plan.collisions.sort((a, b) => b.monthKey.localeCompare(a.monthKey));
  return plan;
}

/**
 * Carries out a plan inside the caller's transaction, then deletes the dropped character (its notices and
 * "What?" questions go with it). `character` is what the kept character ends up with.
 */
export async function applyMerge(
  tx: Tx,
  plan: MergePlan,
  character: Prisma.CharacterUncheckedUpdateInput,
): Promise<void> {
  const { keepId, dropId } = plan;
  const swap = (id: string) => (id === dropId ? keepId : id);

  await tx.entry.deleteMany({ where: { id: { in: plan.deleteEntryIds } } });
  await tx.factionEntry.deleteMany({ where: { id: { in: plan.deleteFactionEntryIds } } });
  await tx.crossEntry.deleteMany({ where: { id: { in: plan.deleteCrossIds } } });
  await tx.title.deleteMany({ where: { id: { in: plan.deleteTitleIds } } });

  for (const e of await tx.entry.findMany({ where: { id: { in: plan.moveEntryIds } }, select: { id: true, fromId: true, toId: true } }))
    await tx.entry.update({ where: { id: e.id }, data: { fromId: swap(e.fromId), toId: swap(e.toId) } });
  await tx.factionEntry.updateMany({ where: { id: { in: plan.moveFactionEntryIds } }, data: { characterId: keepId } });
  for (const e of await tx.crossEntry.findMany({ where: { id: { in: plan.moveCrossIds } }, select: { id: true, fromId: true, toId: true } }))
    await tx.crossEntry.update({ where: { id: e.id }, data: { fromId: swap(e.fromId), toId: swap(e.toId) } });
  await tx.title.updateMany({ where: { id: { in: plan.moveTitleIds } }, data: { characterId: keepId } });

  await tx.questionAnswer.updateMany({ where: { characterId: dropId }, data: { characterId: keepId } });

  const parts = await tx.participation.findMany({ where: { characterId: dropId } });
  await tx.participation.createMany({ data: parts.map((p) => ({ ...p, characterId: keepId })), skipDuplicates: true });
  const members = await tx.sectMembership.findMany({ where: { characterId: dropId } });
  await tx.sectMembership.createMany({ data: members.map((m) => ({ ...m, characterId: keepId })), skipDuplicates: true });

  await tx.character.update({ where: { id: keepId }, data: character });
  await tx.character.delete({ where: { id: dropId } });
}
