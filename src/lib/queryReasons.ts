/** The fixed reasons of a "What?" question (see lib/queries), for the server and the browser. */
export const QUERY_REASONS = {
  WRONG_CHARACTER: { short: "Wrong character?", full: "Wrong character? You may have confused me with someone else." },
  NEVER_MET: { short: "We haven't met", full: "We haven't met in character." },
  /** offered only when the entry has a paired type (Sire of / Childe of) */
  WRONG_WAY: {
    short: "Wrong way around?",
    full: "Wrong way around? I think you picked a type from my side, like Domitor of instead of Ghoul of.",
  },
  UNCLEAR: { short: "Not sure what this refers to", full: "Not sure what this refers to." },
} as const;
export type QueryReasonKey = keyof typeof QUERY_REASONS;
export const isQueryReason = (r: unknown): r is QueryReasonKey => typeof r === "string" && Object.hasOwn(QUERY_REASONS, r);

/** The key of an entry's question: its sect table's id, or this for a cross-sect opinion. */
export const CROSS_SCOPE = "cross";

/** What the browser needs to know about the question on one entry. */
export type QueryState =
  | { status: "none" }
  | { status: "open"; id: string; reason: QueryReasonKey }
  | { status: "kept"; reason: QueryReasonKey };
