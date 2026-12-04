// Monthly titles: what a rule key means. Shared by server and client code.

export const DEFAULT_SCOPE = "default";

/** The rules that don't depend on a relation type, in the order they are listed. */
export const TONE_RULES = [
  { rule: "loved", label: "Most positive feelings from others" },
  { rule: "hated", label: "Most negative feelings from others" },
  { rule: "loving", label: "Most positive feelings for others" },
  { rule: "hater", label: "Most negative feelings for others" },
] as const;

export const DEFAULT_TITLES: Record<string, string> = {
  loved: "Most Beloved",
  hated: "Most Hated",
  loving: "Biggest Heart",
  hater: "Biggest Bully",
};
/** Default titles for relation types, by the type's name. */
export const DEFAULT_TYPE_TITLES: { type: string; dir: "got" | "gave"; title: string }[] = [
  { type: "Romantic", dir: "got", title: "Biggest Slut" },
  { type: "Romance", dir: "got", title: "Biggest Slut" },
];

export const TITLE_RULE_RE = /^(loved|hated|loving|hater|(got|gave):[A-Za-z0-9_-]{1,40})$/;
export const MAX_TITLE_LENGTH = 60;

/** "Biggest Slut of December '26" */
export function titleLine(title: string, monthKey: string): string {
  const [y, m] = monthKey.split("-").map(Number);
  const month = new Date(Date.UTC(y, m - 1, 1)).toLocaleString("en-US", { month: "long", timeZone: "UTC" });
  return `${title} of ${month} '${String(y).slice(2)}`;
}
