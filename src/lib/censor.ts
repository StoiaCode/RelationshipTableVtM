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
const ORDINARY = new Set("of to in on at an de la le di du el al the and for from not aka von van der den del dos das les las los della".split(" "));

const fold = (s: string) => foldLookalikes(s).toLowerCase();
const WORD = /[\p{L}\p{N}\p{M}]+/gu;

/**
 * Blacks out every word that is part of one of the names (in any case, with a plural or possessive s) and words
 * like "sire" or "prince". Neighbouring blacked-out words become one, so a first and last name can't be told apart.
 */
export function censor(text: string, names: string[]): CensoredWord[] {
  const parts = new Set<string>();
  const short = new Set<string>(); // two letters: only as written, or "Oh" would hide every "oh"
  for (const name of names)
    for (const w of foldLookalikes(name).match(WORD) ?? []) {
      if (ORDINARY.has(w.toLowerCase())) continue;
      if (w.length === 2) short.add(w);
      else if (w.length > 2) parts.add(w.toLowerCase());
    }
  const hidden = (w: string) => {
    const f = fold(w);
    return parts.has(f) || TELLING.has(f) || (f.endsWith("s") && parts.has(f.slice(0, -1))) || short.has(foldLookalikes(w));
  };
  const out: CensoredWord[] = [];
  for (const raw of text.split(/\s+/).filter(Boolean)) {
    const word: CensoredWord = [];
    let at = 0;
    for (const m of raw.matchAll(WORD)) {
      if (!hidden(m[0])) continue;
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
