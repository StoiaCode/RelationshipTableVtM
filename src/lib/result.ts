/** What every save returns, so the page can say "Saved" or what went wrong. */
export type ActionResult = { ok: true; message?: string; goto?: string } | { ok: false; error: string };

export const done = (message?: string, goto?: string): ActionResult => ({ ok: true, message, goto });
export const failed = (error: string): ActionResult => ({ ok: false, error });
