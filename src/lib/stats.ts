import type { EntryLite, RelType } from "./data";

type ToneType = RelType;

export type Ranked = { id: string; count: number; rank: number }[];

export type ToneTotals = { positive: number; negative: number; neutral: number; total: number };

export type SectStats = {
  /** Cells in the table that have at least one relation type (self-descriptions left out). */
  mood: ToneTotals;
  mostLoved: Ranked;
  mostHated: Ranked;
  mostLoving: Ranked;
  biggestHater: Ranked;
  /** For each relation type that is used: who was given it most often. */
  byType: { type: ToneType; ranked: Ranked; total: number }[];
};

export type SectViewStats = {
  rows: { id: string; positive: number; negative: number; neutral: number }[];
  friendliest: string[];
  mostHated: string[];
};

/**
 * Highest counts first, at most `limit` places; a tie on the last place is kept (up to `limit * 2` rows)
 * so nobody is left out at random. Zero counts are dropped.
 */
export function rank(counts: Map<string, number>, limit = 3): Ranked {
  const sorted = [...counts].filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);
  const out: Ranked = [];
  for (let i = 0; i < sorted.length; i++) {
    const [id, count] = sorted[i];
    const rankNo = i > 0 && sorted[i - 1][1] === count ? out[i - 1].rank : i + 1;
    if (rankNo > limit || out.length >= limit * 2) break;
    out.push({ id, count, rank: rankNo });
  }
  return out;
}

function toneOf(e: EntryLite, typeById: Map<string, ToneType>) {
  let pos = false;
  let neg = false;
  for (const id of e.typeIds) {
    const t = typeById.get(id)?.tone;
    if (t === "POSITIVE") pos = true;
    if (t === "NEGATIVE") neg = true;
  }
  return { pos, neg };
}

const bump = (m: Map<string, number>, k: string) => m.set(k, (m.get(k) ?? 0) + 1);

/**
 * Stats of one sect's relations table in one month. A cell counts once per tone: a cell marked
 * Friend and Rival counts as positive and as negative. Cells with only text or only an old sheet
 * colour, and self-descriptions, aren't counted.
 */
export function sectStats(entries: Record<string, EntryLite>, types: ToneType[], playing: Set<string>): SectStats {
  const typeById = new Map(types.map((t) => [t.id, t]));
  const mood: ToneTotals = { positive: 0, negative: 0, neutral: 0, total: 0 };
  const gotPos = new Map<string, number>();
  const gotNeg = new Map<string, number>();
  const gavePos = new Map<string, number>();
  const gaveNeg = new Map<string, number>();
  const gotType = new Map<string, Map<string, number>>();

  for (const [key, e] of Object.entries(entries)) {
    const [from, to] = key.split("|");
    if (from === to || !playing.has(from) || !playing.has(to)) continue;
    const known = e.typeIds.filter((id) => typeById.has(id));
    if (known.length === 0) continue;
    const { pos, neg } = toneOf(e, typeById);
    mood.total++;
    if (pos) {
      mood.positive++;
      bump(gotPos, to);
      bump(gavePos, from);
    }
    if (neg) {
      mood.negative++;
      bump(gotNeg, to);
      bump(gaveNeg, from);
    }
    if (!pos && !neg) mood.neutral++;
    for (const id of new Set(known)) {
      if (!gotType.has(id)) gotType.set(id, new Map());
      bump(gotType.get(id)!, to);
    }
  }

  const byType = types
    .filter((t) => gotType.has(t.id))
    .map((t) => {
      const counts = gotType.get(t.id)!;
      return { type: t, ranked: rank(counts), total: [...counts.values()].reduce((a, b) => a + b, 0) };
    });

  return {
    mood,
    mostLoved: rank(gotPos),
    mostHated: rank(gotNeg),
    mostLoving: rank(gavePos),
    biggestHater: rank(gaveNeg),
    byType,
  };
}

/** What the members of one sect think of each sect (the Sect views page), counted by tone. */
export function sectViewStats(
  entries: Record<string, EntryLite>,
  types: ToneType[],
  sectIds: string[],
  playing: Set<string>,
): SectViewStats {
  const typeById = new Map(types.map((t) => [t.id, t]));
  const rows = new Map(sectIds.map((id) => [id, { id, positive: 0, negative: 0, neutral: 0 }]));
  for (const [key, e] of Object.entries(entries)) {
    const [charId, sectId] = key.split("|");
    const row = rows.get(sectId);
    if (!row || !playing.has(charId) || !e.typeIds.some((id) => typeById.has(id))) continue;
    const { pos, neg } = toneOf(e, typeById);
    if (pos) row.positive++;
    if (neg) row.negative++;
    if (!pos && !neg) row.neutral++;
  }
  const list = [...rows.values()];
  const top = (pick: (r: (typeof list)[number]) => number) => {
    const max = Math.max(0, ...list.map(pick));
    return max > 0 ? list.filter((r) => pick(r) === max).map((r) => r.id) : [];
  };
  return { rows: list, friendliest: top((r) => r.positive), mostHated: top((r) => r.negative) };
}
