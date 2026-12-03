/** Lower-case, without accents, single spaces: "  Céleste " → "celeste". Used for search boxes and what they search. */
export const normSearch = (s: string) =>
  s.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim();

/** What goes into a row's data-search: everything it can be found by. */
export const searchText = (...parts: (string | null | undefined)[]) => normSearch(parts.filter(Boolean).join(" "));
