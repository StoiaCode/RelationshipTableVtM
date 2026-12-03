import { randomUUID } from "node:crypto";
import { mkdir, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { ParsedSheet } from "./sheetImport";

/** Spreadsheet uploads are limited to this (checked before the upload is read). */
export const MAX_IMPORT_BYTES = 50 * 1024 * 1024;

const DRAFT_DIR = path.join(tmpdir(), "ivory-import");
const DRAFT_ID_RE = /^[0-9a-f-]{36}$/;

// The parsed sheet is kept on the server between preview and apply, so the admin applies
// exactly what they looked at and doesn't upload the file twice.
export async function saveDraft(parsed: ParsedSheet) {
  await mkdir(DRAFT_DIR, { recursive: true });
  for (const f of await readdir(DRAFT_DIR)) {
    const p = path.join(DRAFT_DIR, f);
    if (Date.now() - (await stat(p)).mtimeMs > 24 * 3600_000) await rm(p, { force: true });
  }
  const id = randomUUID();
  await writeFile(path.join(DRAFT_DIR, `${id}.json`), JSON.stringify(parsed));
  return id;
}

export async function loadDraft(id: string): Promise<ParsedSheet | null> {
  if (!DRAFT_ID_RE.test(id)) return null;
  try {
    return JSON.parse(await readFile(path.join(DRAFT_DIR, `${id}.json`), "utf8")) as ParsedSheet;
  } catch {
    return null;
  }
}

export async function dropDraft(id: string) {
  if (DRAFT_ID_RE.test(id)) await rm(path.join(DRAFT_DIR, `${id}.json`), { force: true });
}
