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

export function toneOf(e: Pick<EntryLite, "typeIds">, typeById: Map<string, ToneType>) {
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

type Cell = { from: string; to: string; typeIds: string[]; pos: boolean; neg: boolean };

/**
 * The cells that count, with their tone. A cell counts once per tone: a cell marked Friend and Rival
 * counts as positive and as negative. Cells with only text or only an old sheet colour, self-descriptions,
 * and cells of characters not playing this month aren't counted.
 */
function countedCells(entries: Record<string, EntryLite>, typeById: Map<string, ToneType>, playing: Set<string>): Cell[] {
  const out: Cell[] = [];
  for (const [key, e] of Object.entries(entries)) {
    const [from, to] = key.split("|");
    if (from === to || !playing.has(from) || !playing.has(to)) continue;
    const typeIds = [...new Set(e.typeIds.filter((id) => typeById.has(id)))];
    if (typeIds.length === 0) continue;
    out.push({ from, to, typeIds, ...toneOf(e, typeById) });
  }
  return out;
}

/** Stats of one sect's relations table in one month. */
export function sectStats(entries: Record<string, EntryLite>, types: ToneType[], playing: Set<string>): SectStats {
  const typeById = new Map(types.map((t) => [t.id, t]));
  const mood: ToneTotals = { positive: 0, negative: 0, neutral: 0, total: 0 };
  const gotPos = new Map<string, number>();
  const gotNeg = new Map<string, number>();
  const gavePos = new Map<string, number>();
  const gaveNeg = new Map<string, number>();
  const gotType = new Map<string, Map<string, number>>();

  for (const { from, to, typeIds, pos, neg } of countedCells(entries, typeById, playing)) {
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
    for (const id of typeIds) {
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

/** Where one character stands among everyone playing: 1 = most. Null when their count is 0. */
export type Place = { place: number; shared: boolean; of: number } | null;

export type CharacterStats = {
  /** what others feel about this character */
  got: ToneTotals;
  /** what this character feels about others */
  gave: ToneTotals;
  gotByType: { type: ToneType; count: number }[];
  gaveByType: { type: ToneType; count: number }[];
  places: { loved: Place; hated: Place; loving: Place; hater: Place };
  /** other characters' ids, by how the feelings go between them and this character */
  mutual: { bothPositive: string[]; bothNegative: string[]; youLikeTheyDont: string[]; theyLikeYouDont: string[] };
};

/** One character's numbers in one sect's table in one month, counted like sectStats. */
export function characterStats(
  entries: Record<string, EntryLite>,
  types: ToneType[],
  playing: Set<string>,
  id: string,
): CharacterStats {
  const typeById = new Map(types.map((t) => [t.id, t]));
  const totals = (): ToneTotals => ({ positive: 0, negative: 0, neutral: 0, total: 0 });
  const got = totals();
  const gave = totals();
  const gotType = new Map<string, number>();
  const gaveType = new Map<string, number>();
  const gotPos = new Map<string, number>();
  const gotNeg = new Map<string, number>();
  const gavePos = new Map<string, number>();
  const gaveNeg = new Map<string, number>();
  const mine = new Map<string, Cell>(); // this character about others, by the other's id
  const theirs = new Map<string, Cell>(); // others about this character

  const add = (t: ToneTotals, c: Cell) => {
    t.total++;
    if (c.pos) t.positive++;
    if (c.neg) t.negative++;
    if (!c.pos && !c.neg) t.neutral++;
  };
  for (const c of countedCells(entries, typeById, playing)) {
    if (c.pos) {
      bump(gotPos, c.to);
      bump(gavePos, c.from);
    }
    if (c.neg) {
      bump(gotNeg, c.to);
      bump(gaveNeg, c.from);
    }
    if (c.to === id) {
      add(got, c);
      c.typeIds.forEach((t) => bump(gotType, t));
      theirs.set(c.from, c);
    }
    if (c.from === id) {
      add(gave, c);
      c.typeIds.forEach((t) => bump(gaveType, t));
      mine.set(c.to, c);
    }
  }

  const place = (counts: Map<string, number>): Place => {
    const own = counts.get(id) ?? 0;
    if (own === 0) return null;
    const higher = [...counts.values()].filter((n) => n > own).length;
    const same = [...counts.values()].filter((n) => n === own).length;
    return { place: higher + 1, shared: same > 1, of: playing.size };
  };
  const byType = (m: Map<string, number>) =>
    types.filter((t) => m.has(t.id)).map((t) => ({ type: t, count: m.get(t.id)! })).sort((a, b) => b.count - a.count);

  const mutual: CharacterStats["mutual"] = { bothPositive: [], bothNegative: [], youLikeTheyDont: [], theyLikeYouDont: [] };
  for (const other of playing) {
    if (other === id) continue;
    const a = mine.get(other);
    const b = theirs.get(other);
    if (!a || !b) continue;
    if (a.pos && b.pos) mutual.bothPositive.push(other);
    if (a.neg && b.neg) mutual.bothNegative.push(other);
    // one-sided only when each side is clearly one way (a Friend + Rival cell is neither)
    if (a.pos && !a.neg && b.neg && !b.pos) mutual.youLikeTheyDont.push(other);
    if (b.pos && !b.neg && a.neg && !a.pos) mutual.theyLikeYouDont.push(other);
  }

  return {
    got,
    gave,
    gotByType: byType(gotType),
    gaveByType: byType(gaveType),
    places: { loved: place(gotPos), hated: place(gotNeg), loving: place(gavePos), hater: place(gaveNeg) },
    mutual,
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

/** How many of the possible cells (everyone playing about everyone else) hold anything, text or type. */
export function filledCells(entries: Record<string, EntryLite>, playing: Set<string>): { filled: number; possible: number } {
  let filled = 0;
  for (const key of Object.keys(entries)) {
    const [from, to] = key.split("|");
    if (from !== to && playing.has(from) && playing.has(to)) filled++;
  }
  return { filled, possible: playing.size * (playing.size - 1) };
}

export type CrossPair = { opinions: number; positive: number; negative: number; neutral: number; hidden: number };

/**
 * Cross-sect opinions counted by the writer's sect and the sect of the character they are about, keyed
 * "fromSect|toSect". A ghoul or mortal around two sects counts for both. Tones as in the tables: only
 * opinions with a relationship type have one, and one with a positive and a negative type counts as both.
 */
export function crossSectPairs(
  rows: { fromId: string; toId: string; typeIds: string[]; revealed: boolean }[],
  sectsOf: (characterId: string) => string[],
  types: ToneType[],
): Map<string, CrossPair> {
  const typeById = new Map(types.map((t) => [t.id, t]));
  const out = new Map<string, CrossPair>();
  for (const r of rows) {
    const typed = r.typeIds.some((id) => typeById.has(id));
    const { pos, neg } = toneOf(r, typeById);
    for (const fs of sectsOf(r.fromId))
      for (const ts of sectsOf(r.toId)) {
        const key = `${fs}|${ts}`;
        const p = out.get(key) ?? { opinions: 0, positive: 0, negative: 0, neutral: 0, hidden: 0 };
        p.opinions++;
        if (!r.revealed) p.hidden++;
        if (pos) p.positive++;
        if (neg) p.negative++;
        if (typed && !pos && !neg) p.neutral++;
        out.set(key, p);
      }
  }
  return out;
}

/**
 * Counts behind the monthly titles, counted like sectStats: by rule ("loved", "hated", "loving", "hater",
 * "got:<typeId>", "gave:<typeId>"), how often each character got or gave it.
 */
export function titleCounts(
  entries: Record<string, EntryLite>,
  types: ToneType[],
  playing: Set<string>,
): Map<string, Map<string, number>> {
  const typeById = new Map(types.map((t) => [t.id, t]));
  const out = new Map<string, Map<string, number>>();
  const add = (rule: string, id: string) => {
    if (!out.has(rule)) out.set(rule, new Map());
    bump(out.get(rule)!, id);
  };
  for (const { from, to, typeIds, pos, neg } of countedCells(entries, typeById, playing)) {
    if (pos) {
      add("loved", to);
      add("loving", from);
    }
    if (neg) {
      add("hated", to);
      add("hater", from);
    }
    for (const id of typeIds) {
      add(`got:${id}`, to);
      add(`gave:${id}`, from);
    }
  }
  return out;
}

/** Fewest times a character must get or give something to win a title. */
export const TITLE_MINIMUM = 3;

/**
 * Who wins a title: the highest count, if it is at least TITLE_MINIMUM. Two characters on the same
 * count share it; three or more on the same count win nothing.
 */
export function titleWinners(counts: Map<string, number> | undefined): { ids: string[]; count: number } | null {
  if (!counts) return null;
  const top = Math.max(0, ...counts.values());
  if (top < TITLE_MINIMUM) return null;
  const ids = [...counts].filter(([, n]) => n === top).map(([id]) => id);
  return ids.length <= 2 ? { ids: ids.sort(), count: top } : null;
}
