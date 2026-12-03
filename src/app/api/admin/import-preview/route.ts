import { NextResponse, type NextRequest } from "next/server";
import { db } from "@/lib/db";
import { getCurrentUser } from "@/lib/auth";
import { isSectAdmin } from "@/lib/perms";
import { MONTH_KEY_RE } from "@/lib/months";
import { loadDraft, MAX_IMPORT_BYTES, saveDraft } from "@/lib/importDrafts";
import { importSheet, parseWorkbook, type ParsedSheet } from "@/lib/sheetImport";

export const dynamic = "force-dynamic";

const fail = (error: string, status = 200) => NextResponse.json({ ok: false, error }, { status });

/**
 * Upload a spreadsheet (or re-use an earlier upload) and see what importing it would change. Writes
 * nothing but the draft. A route of its own, not a server action: only this needs a large body, and
 * the login and size are checked here before any of the upload is read.
 */
export async function POST(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user || (!user.isAdmin && user.adminSectIds.length === 0)) return fail("Log in as an admin.", 403);
  const length = Number(req.headers.get("content-length"));
  if (!length) return fail("Upload the file again.", 411);
  if (length > MAX_IMPORT_BYTES + 64 * 1024) return fail("That file is larger than 50 MB.", 413);

  const form = await req.formData();
  const monthKey = String(form.get("month") ?? "");
  if (!MONTH_KEY_RE.test(monthKey)) return fail("Pick a month.");
  const sectId = String(form.get("sect") || "");
  if (!sectId || !isSectAdmin(user, sectId)) return fail("Pick a sect you administer.");
  try {
    let parsed: ParsedSheet | null;
    let draftId = String(form.get("draftId") || "");
    const file = form.get("file");
    const sheet = String(form.get("sheet") || "") || undefined;
    if (file instanceof File && file.size > 0) {
      if (file.size > MAX_IMPORT_BYTES) return fail("That file is larger than 50 MB.");
      if (!/\.xlsx$/i.test(file.name)) return fail("Upload an .xlsx file (Google Sheets: File → Download → Microsoft Excel).");
      parsed = await parseWorkbook(Buffer.from(await file.arrayBuffer()), sheet);
      draftId = await saveDraft(parsed);
    } else {
      parsed = await loadDraft(draftId);
      if (!parsed) return fail("Upload the file again.");
    }
    const report = await importSheet(db, parsed, { sectId, monthKey, mode: "fill", apply: false });
    return NextResponse.json({ ok: true, draftId, gridSheets: parsed.gridSheets, report });
  } catch (e) {
    return fail(e instanceof Error ? e.message : "Couldn't read that file.");
  }
}
