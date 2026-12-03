"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireAnyAdmin } from "@/lib/auth";
import { isSectAdmin } from "@/lib/perms";
import { MONTH_KEY_RE } from "@/lib/months";
import { dropDraft, loadDraft } from "@/lib/importDrafts";
import { importSheet, type ImportMode, type ImportReport } from "@/lib/sheetImport";

// The preview (with the upload) is the route /api/admin/import-preview: only it needs a large body.
export type PreviewResult =
  | { ok: true; draftId: string; gridSheets: string[]; report: ImportReport }
  | { ok: false; error: string };
export type ApplyResult = { ok: true; report: ImportReport } | { ok: false; error: string };

function readMonth(v: unknown) {
  const m = String(v ?? "");
  return MONTH_KEY_RE.test(m) ? m : null;
}

export async function applyImport(input: { draftId: string; sect: string; month: string; mode: ImportMode }): Promise<ApplyResult> {
  const user = await requireAnyAdmin();
  const monthKey = readMonth(input.month);
  if (!monthKey) return { ok: false, error: "Pick a month." };
  const sectId = String(input.sect || "");
  if (!sectId || !isSectAdmin(user, sectId)) return { ok: false, error: "Pick a sect you administer." };
  const mode: ImportMode = input.mode === "sheet" ? "sheet" : "fill";
  const parsed = await loadDraft(String(input.draftId));
  if (!parsed) return { ok: false, error: "The upload expired. Upload the file again." };
  try {
    const report = await importSheet(db, parsed, { sectId, monthKey, mode, apply: true });
    await dropDraft(String(input.draftId));
    revalidatePath("/", "layout");
    return { ok: true, report };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Import failed; nothing was changed." };
  }
}
