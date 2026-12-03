/**
 * Import of the old spreadsheet, used by the admin upload and by `npm run import`.
 *
 * Only visible sheets are read: the relations grid (by default the last visible sheet that isn't
 * "Sects", "Who plays Who" or "Quick Reference"), "Sects" and "Who plays Who". Hidden sheets are ignored.
 *
 * Every sect has its own spreadsheet: an import goes into one sect's table and sect page.
 * Importing never deletes anything. Characters are matched by name against that sect's list;
 * new ones are created in that sect. Sect columns are matched to existing sects by name.
 * Mode "fill" only adds cells the site doesn't have yet. Mode "sheet" also overwrites cells whose text
 * or colour differs from the site.
 */
import ExcelJS from "exceljs";
import type { Prisma, PrismaClient } from "@prisma/client";
import { contrastText } from "./colors";
import { ensureDefaults } from "./defaults";
import { currentMonthKey, ensureMonth } from "./months";

type Tx = Prisma.TransactionClient;

export const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();
const normText = (s: string) => s.replace(/\r\n?/g, "\n").trim();

// ---------- reading cells ----------

function cellText(v: ExcelJS.CellValue): string {
  if (v == null) return "";
  if (typeof v === "string") return v;
  if (typeof v === "number" || typeof v === "boolean") return String(v);
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === "object") {
    if ("richText" in v) return v.richText.map((r) => r.text).join("");
    if ("formula" in v || "sharedFormula" in v) return ""; // formulas (the old INDEX headers) aren't content
    if ("text" in v) return String((v as { text: unknown }).text ?? "");
  }
  return "";
}

/** Literal string in a cell, or null for empty cells and formulas. */
function literal(cell: ExcelJS.Cell): string | null {
  const v = cell.value;
  if (typeof v === "string") return v.trim() || null;
  if (v && typeof v === "object" && "richText" in v) return cellText(v).trim() || null;
  return null;
}

function argbToHex(argb?: string): string | null {
  if (!argb || !/^[0-9A-Fa-f]{8}$/.test(argb)) return null;
  return `#${argb.slice(2).toLowerCase()}`;
}

function fillHex(cell: ExcelJS.Cell): string | null {
  const f = cell.fill as ExcelJS.FillPattern | undefined;
  if (!f || f.type !== "pattern" || f.pattern === "none") return null;
  const hex = argbToHex(f.fgColor?.argb);
  return hex === "#ffffff" ? null : hex;
}

export type NameStyle = {
  nameFont: string | null;
  nameSize: number;
  nameBold: boolean;
  nameItalic: boolean;
  nameColor: string | null;
  nameBg: string | null;
};

function nameStyle(cell: ExcelJS.Cell): NameStyle {
  const font = cell.font ?? {};
  let nameColor = argbToHex(font.color?.argb);
  const f = cell.fill as ExcelJS.FillPattern | undefined;
  let nameBg = f && f.type === "pattern" && f.pattern !== "none" ? argbToHex(f.fgColor?.argb) : null;
  const fontName = font.name && font.name !== "Arial" ? font.name : null;
  // keep names readable on the dark site
  if (nameBg && !nameColor) nameColor = contrastText(nameBg);
  if (nameColor && !nameBg && contrastText(nameColor) === "#ffffff") nameBg = "#ffffff";
  return {
    nameFont: fontName && /^[A-Za-z0-9 ]{1,60}$/.test(fontName) ? fontName : null,
    nameSize: font.size ? Math.min(48, Math.max(10, Math.round(font.size))) : 18,
    nameBold: !!font.bold,
    nameItalic: !!font.italic,
    nameColor,
    nameBg,
  };
}

// ---------- parsing ----------

export type ParsedCharacter = { name: string; dead: boolean; style: NameStyle };
export type ParsedCell = { text: string; color: string | null };
export type ParsedSheet = {
  sheet: string;
  gridSheets: string[];
  characters: ParsedCharacter[];
  entries: (ParsedCell & { from: string; to: string })[];
  factions: string[];
  factionEntries: (ParsedCell & { character: string; faction: string })[];
  hints: { row: string; value: string }[];
};

const SPECIAL_SHEETS = new Set(["sects", "who plays who", "quick reference"]);

export async function parseWorkbook(data: Buffer, gridSheet?: string): Promise<ParsedSheet> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(data as unknown as Parameters<typeof wb.xlsx.load>[0]);
  const visible = wb.worksheets.filter((w) => w.state === "visible");
  const gridSheets = visible.filter((w) => !SPECIAL_SHEETS.has(norm(w.name))).map((w) => w.name);
  const sheet = gridSheet && gridSheets.includes(gridSheet) ? gridSheet : gridSheets[gridSheets.length - 1];
  if (!sheet) throw new Error("No visible relations sheet found in this file.");
  const grid = visible.find((w) => w.name === sheet)!;

  const characters: ParsedCharacter[] = [];
  const seen = new Map<string, string>(); // norm -> clean name
  const addChar = (raw: string, cell: ExcelJS.Cell) => {
    const name = raw.replace(/\s+/g, " ").trim().slice(0, 80);
    const key = norm(name);
    if (seen.has(key)) return seen.get(key)!;
    seen.set(key, name);
    characters.push({ name, dead: /posthumous|deceased/i.test(name), style: nameStyle(cell) });
    return name;
  };

  const rowName = new Map<number, string>();
  for (let r = 2; r <= grid.rowCount; r++) {
    const cell = grid.getCell(r, 1);
    const name = literal(cell);
    if (name) rowName.set(r, addChar(name, cell));
  }
  const colName = new Map<number, string>();
  for (let c = 2; c <= grid.columnCount; c++) {
    const cell = grid.getCell(1, c);
    const name = literal(cell);
    if (name) colName.set(c, addChar(name, cell));
    else if (rowName.has(c)) colName.set(c, rowName.get(c)!); // the header formula pointed at row c
  }

  const entries: ParsedSheet["entries"] = [];
  for (const [r, from] of rowName) {
    for (const [c, to] of colName) {
      const cell = grid.getCell(r, c);
      const text = normText(cellText(cell.value)).slice(0, 4000);
      if (text) entries.push({ from, to, text, color: fillHex(cell) });
    }
  }

  const factions: string[] = [];
  const factionEntries: ParsedSheet["factionEntries"] = [];
  const sects = visible.find((w) => norm(w.name) === "sects");
  if (sects) {
    const cols: [number, string][] = [];
    for (let c = 2; c <= sects.columnCount; c++) {
      const name = literal(sects.getCell(1, c));
      if (!name) break;
      factions.push(name);
      cols.push([c, name]);
    }
    const factionKeys = new Set(factions.map(norm));
    for (let r = 2; r <= sects.rowCount; r++) {
      const character = literal(sects.getCell(r, 1));
      if (!character || factionKeys.has(norm(character))) continue;
      for (const [c, faction] of cols) {
        const cell = sects.getCell(r, c);
        const text = normText(cellText(cell.value)).slice(0, 4000);
        if (text) factionEntries.push({ character, faction, text, color: fillHex(cell) });
      }
    }
  }

  const hints: ParsedSheet["hints"] = [];
  const who = visible.find((w) => norm(w.name) === "who plays who");
  if (who) {
    for (let r = 2; r <= who.rowCount; r++) {
      const row = literal(who.getCell(r, 1));
      if (!row) continue;
      for (let c = 2; c <= who.columnCount; c++) {
        const value = literal(who.getCell(r, c));
        if (value) hints.push({ row, value });
      }
    }
  }

  return { sheet, gridSheets, characters, entries, factions, factionEntries, hints };
}

// ---------- planning & applying ----------

export type ImportMode = "fill" | "sheet";
export type CellDiff = { from: string; to: string; site: string; sheet: string };
export type ImportReport = {
  sheet: string;
  monthKey: string;
  mode: ImportMode;
  applied: boolean;
  newCharacters: string[];
  joined: string[];
  entries: { added: number; same: number; differing: CellDiff[] };
  sects: { unknownSects: string[]; added: number; same: number; differing: CellDiff[]; unknownNames: string[] };
  hints: number;
};

type Colour = { typeIds: string[]; legacyColor: string | null };
type CellOp = { key: [string, string]; text: string; colour: Colour; existingId: string | null };

function sameColour(site: Colour, sheet: Colour) {
  if (sheet.typeIds.length) return site.typeIds.includes(sheet.typeIds[0]);
  if (sheet.legacyColor) return site.legacyColor === sheet.legacyColor;
  return true; // a white cell in the sheet says nothing about the colour
}

export async function importSheet(
  db: PrismaClient,
  parsed: ParsedSheet,
  opts: { sectId: string; monthKey: string; mode: ImportMode; apply: boolean },
): Promise<ImportReport> {
  const { sectId, monthKey, mode, apply } = opts;
  await ensureDefaults(db);
  // the current month is created from the previous one first, so the import lands on top of it
  if (monthKey === currentMonthKey()) await ensureMonth(db, monthKey);
  else if (apply) await db.month.upsert({ where: { key: monthKey }, create: { key: monthKey }, update: {} });

  const types = await db.relationType.findMany({ orderBy: { archived: "asc" } });
  const typeByColour = new Map<string, string>();
  for (const t of types) if (!typeByColour.has(t.color.toLowerCase())) typeByColour.set(t.color.toLowerCase(), t.id);
  const classify = (hex: string | null): Colour => {
    if (!hex) return { typeIds: [], legacyColor: null };
    const t = typeByColour.get(hex);
    return t ? { typeIds: [t], legacyColor: null } : { typeIds: [], legacyColor: hex };
  };

  // Characters: key is the existing id, or "new:<norm>" for ones this import creates.
  const existing = await db.character.findMany({
    where: { memberships: { some: { sectId } } },
    select: { id: true, name: true, ownerId: true, playerHint: true },
  });
  const charKey = new Map(existing.map((c) => [norm(c.name), c.id]));
  const displayName = new Map(existing.map((c) => [c.id, c.name]));
  const newCharacters = parsed.characters.filter((c) => !charKey.has(norm(c.name)));
  for (const c of newCharacters) {
    charKey.set(norm(c.name), `new:${norm(c.name)}`);
    displayName.set(`new:${norm(c.name)}`, c.name);
  }
  const keyOf = (name: string) => charKey.get(norm(name)) ?? null;

  const participating = new Set(
    (await db.participation.findMany({ where: { monthKey, sectId }, select: { characterId: true } })).map((p) => p.characterId),
  );
  const joins = parsed.characters.map((c) => keyOf(c.name)!).filter((k) => !participating.has(k));

  // Relations
  const siteEntries = new Map(
    (await db.entry.findMany({ where: { monthKey, sectId }, include: { types: true } })).map((e) => [
      `${e.fromId}|${e.toId}`,
      e,
    ]),
  );
  const entryOps: CellOp[] = [];
  const entryReport = { added: 0, same: 0, differing: [] as CellDiff[] };
  for (const e of parsed.entries) {
    const from = keyOf(e.from)!;
    const to = keyOf(e.to)!;
    const colour = classify(e.color);
    const site = siteEntries.get(`${from}|${to}`);
    if (!site) {
      entryReport.added++;
      entryOps.push({ key: [from, to], text: e.text, colour, existingId: null });
      continue;
    }
    const siteColour = { typeIds: site.types.map((t) => t.typeId), legacyColor: site.legacyColor };
    if (normText(site.text) === e.text && sameColour(siteColour, colour)) {
      entryReport.same++;
      continue;
    }
    entryReport.differing.push({ from: e.from, to: e.to, site: site.text, sheet: e.text });
    if (mode === "sheet") entryOps.push({ key: [from, to], text: e.text, colour, existingId: site.id });
  }

  // Sects
  const siteFactions = await db.faction.findMany();
  // "The Independents" in the sheet finds "Independents / Autarks" on the site
  const bare = (n: string) => norm(n).replace(/^the /, "");
  const findSect = (name: string) => {
    const n = bare(name);
    return (
      siteFactions.find((f) => bare(f.name) === n) ??
      siteFactions.find((f) => bare(f.name).includes(n) || n.includes(bare(f.name))) ??
      siteFactions.find((f) => bare(f.name).split(/[\s/]+/)[0] === n.split(/[\s/]+/)[0])
    )?.id;
  };
  const factionKey = new Map<string, string>();
  const unknownSects: string[] = [];
  for (const f of parsed.factions) {
    const id = findSect(f);
    if (id) factionKey.set(norm(f), id);
    else unknownSects.push(f);
  }
  const siteFactionEntries = new Map(
    (await db.factionEntry.findMany({ where: { monthKey, sectId }, include: { types: true } })).map((e) => [
      `${e.characterId}|${e.factionId}`,
      e,
    ]),
  );
  const sectOps: CellOp[] = [];
  const sectReport = { unknownSects, added: 0, same: 0, differing: [] as CellDiff[], unknownNames: [] as string[] };
  for (const e of parsed.factionEntries) {
    const ch = keyOf(e.character);
    if (!ch) {
      if (!sectReport.unknownNames.includes(e.character)) sectReport.unknownNames.push(e.character);
      continue;
    }
    const fa = factionKey.get(norm(e.faction));
    if (!fa) continue;
    const colour = classify(e.color);
    const site = siteFactionEntries.get(`${ch}|${fa}`);
    if (!site) {
      sectReport.added++;
      sectOps.push({ key: [ch, fa], text: e.text, colour, existingId: null });
      continue;
    }
    const siteColour = { typeIds: site.types.map((t) => t.typeId), legacyColor: site.legacyColor };
    if (normText(site.text) === e.text && sameColour(siteColour, colour)) {
      sectReport.same++;
      continue;
    }
    sectReport.differing.push({ from: e.character, to: e.faction, site: site.text, sheet: e.text });
    if (mode === "sheet") sectOps.push({ key: [ch, fa], text: e.text, colour, existingId: site.id });
  }

  // Who plays Who: only for characters nobody has claimed yet
  const allNames = [...charKey.entries()];
  const findChar = (label: string) => {
    const n = norm(label);
    if (charKey.has(n)) return charKey.get(n)!;
    // "Magbalita" vs '"The Blue Primogen" Magbalita', "Myron Berners" vs "Myron"
    for (const [name, id] of allNames) if (n.length >= 3 && name.length >= 3 && (name.includes(n) || n.includes(name))) return id;
    return null;
  };
  const owned = new Map(existing.map((c) => [c.id, c]));
  const hintOps = new Map<string, string>();
  for (const { row, value } of parsed.hints) {
    const asChar = findChar(row);
    const [ch, hint] = asChar ? [asChar, value] : [findChar(value), row];
    if (!ch) continue;
    const cur = owned.get(ch);
    if (cur && (cur.ownerId || cur.playerHint === hint)) continue;
    hintOps.set(ch, hint);
  }

  const report: ImportReport = {
    sheet: parsed.sheet,
    monthKey,
    mode,
    applied: false,
    newCharacters: newCharacters.map((c) => c.name),
    joined: joins.filter((k) => !k.startsWith("new:")).map((k) => displayName.get(k)!),
    entries: entryReport,
    sects: sectReport,
    hints: hintOps.size,
  };
  if (!apply) return report;

  await db.$transaction(
    async (tx: Tx) => {
      const ids = new Map<string, string>();
      const real = (k: string) => ids.get(k) ?? k;

      const max = (await tx.character.aggregate({ _max: { sortOrder: true } }))._max.sortOrder ?? -1;
      let order = max + 1;
      for (const c of newCharacters) {
        const ch = await tx.character.create({
          data: { name: c.name, sortOrder: order++, status: c.dead ? "DEAD" : "ACTIVE", sectId, ...c.style },
        });
        await tx.sectMembership.create({ data: { sectId, characterId: ch.id } });
        ids.set(`new:${norm(c.name)}`, ch.id);
      }
      if (joins.length)
        await tx.participation.createMany({
          data: joins.map((k) => ({ monthKey, sectId, characterId: real(k) })),
          skipDuplicates: true,
        });

      for (const op of entryOps) {
        const [fromId, toId] = op.key.map(real);
        const types = { create: op.colour.typeIds.map((typeId) => ({ typeId })) };
        if (op.existingId) {
          await tx.entryType.deleteMany({ where: { entryId: op.existingId } });
          await tx.entry.update({
            where: { id: op.existingId },
            data: { text: op.text, legacyColor: op.colour.legacyColor, types },
          });
        } else {
          await tx.entry.create({ data: { monthKey, sectId, fromId, toId, text: op.text, legacyColor: op.colour.legacyColor, types } });
        }
      }

      for (const op of sectOps) {
        const [characterId, factionId] = op.key.map(real);
        const types = { create: op.colour.typeIds.map((typeId) => ({ typeId })) };
        if (op.existingId) {
          await tx.factionEntryType.deleteMany({ where: { entryId: op.existingId } });
          await tx.factionEntry.update({
            where: { id: op.existingId },
            data: { text: op.text, legacyColor: op.colour.legacyColor, types },
          });
        } else {
          await tx.factionEntry.create({
            data: { monthKey, sectId, characterId, factionId, text: op.text, legacyColor: op.colour.legacyColor, types },
          });
        }
      }

      for (const [k, hint] of hintOps) await tx.character.update({ where: { id: real(k) }, data: { playerHint: hint } });
    },
    { timeout: 120_000, maxWait: 10_000 },
  );

  report.applied = true;
  return report;
}
