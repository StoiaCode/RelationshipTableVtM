import { EVERYDAY_WORDS } from "./everydayWords";
import { foldLookalikes } from "./lookalikes";

/** A word of a censored text: plain pieces and blacked-out ones (null), e.g. [null, "'s"]. */
export type CensoredWord = (string | null)[];

// words that say who somebody is without naming them
const TELLING = new Set(
  (
    "sire sires sired siring grandsire grandsires childe childes childer grandchilde grandchilder broodmate broodmates " +
    "ghoul ghouls ghouled domitor domitors regnant regnants thrall thralls retainer retainers " +
    "prince princes seneschal seneschals sheriff sheriffs primogen primogens harpy harpies scourge baron barons baroness " +
    "bishop bishops archbishop archbishops cardinal cardinals ductus ducti"
  ).split(" "),
);
// parts of names that are ordinary words
const ORDINARY = new Set(
  "of to in on at an de la le di du el al the and for from not aka von van der den del dos das les las los della".split(" "),
);

const fold = (s: string) => foldLookalikes(s).toLowerCase();
const WORD = /[\p{L}\p{N}\p{M}]+/gu;

/**
 * Blacks out every word that is part of one of the names (in any case, with a plural or possessive s) and words
 * like "sire" or "prince". Name parts that are everyday words ("Way") are only hidden with a capital letter or
 * next to another part of the same name: "either way" stays. Neighbouring blacked-out words become one, so a first and last name can't be told apart.
 */
export function censor(text: string, names: string[]): CensoredWord[] {
  const parts = new Map<string, Set<string>>(); // each with the other parts of the names it is in
  const short = new Set<string>(); // two letters: only as written, or "Oh" would hide every "oh"
  for (const name of names) {
    const own = (foldLookalikes(name).match(WORD) ?? []).filter((w) => w.length > 1 && !ORDINARY.has(w.toLowerCase()));
    for (const w of own) {
      if (w.length === 2) short.add(w);
      const part = w.toLowerCase();
      const others = parts.get(part) ?? new Set<string>();
      for (const o of own) if (o !== w) others.add(o.toLowerCase());
      parts.set(part, others);
    }
  }
  /** The name part a word stands for, also with a plural or possessive s. */
  const partOf = (w: string | undefined) => {
    if (!w) return undefined;
    const f = fold(w);
    return parts.has(f) ? f : f.endsWith("s") && parts.has(f.slice(0, -1)) ? f.slice(0, -1) : undefined;
  };
  const all = [...text.matchAll(WORD)].map((m) => m[0]);
  const hidden = (i: number, after: string) => {
    const w = all[i];
    if (TELLING.has(fold(w))) return true;
    if (/^['’]t\b/i.test(after)) return false; // "don't" isn't Don
    if (short.has(foldLookalikes(w))) return true;
    const part = partOf(w);
    if (!part || part.length === 2) return false;
    if (!EVERYDAY_WORDS.has(part) || /^\p{Lu}/u.test(foldLookalikes(w))) return true;
    const beside = [partOf(all[i - 1]), partOf(all[i + 1])];
    return beside.some((b) => b && parts.get(part)!.has(b));
  };
  const out: CensoredWord[] = [];
  let i = 0; // which of `all`
  for (const raw of text.split(/\s+/).filter(Boolean)) {
    const word: CensoredWord = [];
    let at = 0;
    for (const m of raw.matchAll(WORD)) {
      if (!hidden(i++, raw.slice(m.index + m[0].length))) continue;
      if (m.index > at) word.push(raw.slice(at, m.index));
      if (word.at(-1) !== null || !word.length) word.push(null);
      at = m.index + m[0].length;
    }
    if (at < raw.length) word.push(raw.slice(at));
    // "Otto Weber's" is one bar, not two
    const before = out.at(-1);
    if (before?.at(-1) === null && word[0] === null) before.push(...word.slice(1));
    else out.push(word);
  }
  return out;
}
