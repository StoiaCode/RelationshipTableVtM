import { foldLookalikes } from "./lookalikes";

/** Lower-case, without accents, single spaces: "  Céleste " → "celeste". Used for search boxes and what they search. */
export const normSearch = (s: string) =>
  s.normalize("NFKD").toLowerCase().replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim();

/**
 * What goes into a row's data-search: everything it can be found by. Names in look-alike letters
 * ("Ꮩᥲᥣꫀᥒtเᥒᥲ") can also be found by the Latin letters they look like ("valentina").
 */
export const searchText = (...parts: (string | null | undefined)[]) => {
  const text = parts.filter(Boolean).join(" ");
  const plain = normSearch(foldLookalikes(text));
  const raw = normSearch(text);
  return plain === raw ? raw : `${raw} ${plain}`;
};
