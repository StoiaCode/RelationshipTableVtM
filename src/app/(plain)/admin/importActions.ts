"use server";

import { randomUUID } from "node:crypto";
import { mkdir, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireAnyAdmin } from "@/lib/auth";
import { isSectAdmin } from "@/lib/perms";
import { MONTH_KEY_RE } from "@/lib/months";
import { importSheet, parseWorkbook, type ImportMode, type ImportReport, type ParsedSheet } from "@/lib/sheetImport";

export type PreviewResult =
  | { ok: true; draftId: string; gridSheets: string[]; report: ImportReport }
  | { ok: false; error: string };
export type ApplyResult = { ok: true; report: ImportReport } | { ok: false; error: string };

const MAX_BYTES = 50 * 1024 * 1024;
const DRAFT_DIR = path.join(tmpdir(), "ivory-import");
const DRAFT_ID_RE = /^[0-9a-f-]{36}$/;

// The parsed sheet is kept on the server between preview and apply, so the admin applies
// exactly what they looked at and doesn't upload the file twice.
async function saveDraft(parsed: ParsedSheet) {
  await mkdir(DRAFT_DIR, { recursive: true });
  for (const f of await readdir(DRAFT_DIR)) {
    const p = path.join(DRAFT_DIR, f);
    if (Date.now() - (await stat(p)).mtimeMs > 24 * 3600_000) await rm(p, { force: true });
  }
  const id = randomUUID();
  await writeFile(path.join(DRAFT_DIR, `${id}.json`), JSON.stringify(parsed));
  return id;
}

async function loadDraft(id: string): Promise<ParsedSheet | null> {
  if (!DRAFT_ID_RE.test(id)) return null;
  try {
    return JSON.parse(await readFile(path.join(DRAFT_DIR, `${id}.json`), "utf8")) as ParsedSheet;
  } catch {
    return null;
  }
}

function readMonth(v: unknown) {
  const m = String(v ?? "");
  return MONTH_KEY_RE.test(m) ? m : null;
}

/** Upload a file (or re-use an earlier upload) and see what importing it would change. Writes nothing. */
export async function previewImport(form: FormData): Promise<PreviewResult> {
  const user = await requireAnyAdmin();
  const monthKey = readMonth(form.get("month"));
  if (!monthKey) return { ok: false, error: "Pick a month." };
  const sectId = String(form.get("sect") || "");
  if (!sectId || !isSectAdmin(user, sectId)) return { ok: false, error: "Pick a sect you administer." };
  try {
    let parsed: ParsedSheet | null;
    let draftId = String(form.get("draftId") || "");
    const file = form.get("file");
    const sheet = String(form.get("sheet") || "") || undefined;
    if (file instanceof File && file.size > 0) {
      if (file.size > MAX_BYTES) return { ok: false, error: "That file is larger than 50 MB." };
      if (!/\.xlsx$/i.test(file.name)) return { ok: false, error: "Upload an .xlsx file (Google Sheets: File → Download → Microsoft Excel)." };
      parsed = await parseWorkbook(Buffer.from(await file.arrayBuffer()), sheet);
      draftId = await saveDraft(parsed);
    } else {
      parsed = await loadDraft(draftId);
      if (!parsed) return { ok: false, error: "Upload the file again." };
    }
    const report = await importSheet(db, parsed, { sectId, monthKey, mode: "fill", apply: false });
    return { ok: true, draftId, gridSheets: parsed.gridSheets, report };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Couldn't read that file." };
  }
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
    await rm(path.join(DRAFT_DIR, `${input.draftId}.json`), { force: true });
    revalidatePath("/", "layout");
    return { ok: true, report };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Import failed; nothing was changed." };
  }
}
