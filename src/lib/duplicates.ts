import { foldLookalikes } from "./lookalikes";
import { normSearch } from "./search";

/** A name reduced to what matters for spotting duplicates: "Céleste  D'Arcy" → "celeste darcy". */
export function nameKey(name: string): string {
  return normSearch(foldLookalikes(name))
    .replace(/["'’`.]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function editDistance(a: string, b: string): number {
  if (Math.abs(a.length - b.length) > 2) return 3;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++)
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length];
}

export type DuplicateReason = "same" | "contained" | "typo";

/**
 * Why two names may belong to the same character, or null: the same name once case, accents and look-alike
 * letters are ignored; every word of one name in the other ("Myron" / "Myron Berners"); or a typo or two
 * apart (one for short names, two from 8 letters on).
 */
export function duplicateReason(a: string, b: string): DuplicateReason | null {
  const ka = nameKey(a);
  const kb = nameKey(b);
  if (!ka || !kb) return null;
  if (ka === kb) return "same";
  const [short, long] = ka.length <= kb.length ? [ka, kb] : [kb, ka];
  const longWords = new Set(long.split(" "));
  if (short.length >= 3 && short.split(" ").every((w) => longWords.has(w))) return "contained";
  const flatA = ka.replace(/ /g, "");
  const flatB = kb.replace(/ /g, "");
  const len = Math.min(flatA.length, flatB.length);
  if (len >= 4 && editDistance(flatA, flatB) <= (len >= 8 ? 2 : 1)) return "typo";
  return null;
}

export const REASON_TEXT: Record<DuplicateReason, string> = {
  same: "Same name",
  contained: "One name is part of the other",
  typo: "Names a typo apart",
};

/** Pairs of possible duplicates, most likely first. `skip` holds "aId|bId" pairs marked as not the same. */
export function findDuplicates<C extends { id: string; name: string }>(chars: C[], skip: Set<string>) {
  const order: DuplicateReason[] = ["same", "contained", "typo"];
  const pairs: { a: C; b: C; reason: DuplicateReason }[] = [];
  for (let i = 0; i < chars.length; i++)
    for (let j = i + 1; j < chars.length; j++) {
      const [a, b] = chars[i].id < chars[j].id ? [chars[i], chars[j]] : [chars[j], chars[i]];
      if (skip.has(`${a.id}|${b.id}`)) continue;
      const reason = duplicateReason(a.name, b.name);
      if (reason) pairs.push({ a, b, reason });
    }
  return pairs.sort((x, y) => order.indexOf(x.reason) - order.indexOf(y.reason) || x.a.name.localeCompare(y.a.name));
}
