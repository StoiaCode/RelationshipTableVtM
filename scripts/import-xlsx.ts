/**
 * Import the spreadsheet from the command line (the Admin page can do the same in the browser).
 *
 *   npm run import -- "<file.xlsx>" [--month=2026-12] [--sheet=December] [--mode=fill|sheet] [--dry-run] [--wipe]
 *
 * --mode=fill (default) only adds what the site doesn't have yet; --mode=sheet also overwrites cells that differ.
 * --wipe deletes all characters and months first.
 */
import { readFile } from "node:fs/promises";
import { PrismaClient } from "@prisma/client";
import { currentMonthKey, MONTH_KEY_RE } from "../src/lib/months";
import { importSheet, parseWorkbook, type ImportMode } from "../src/lib/sheetImport";

const db = new PrismaClient();
const args = process.argv.slice(2);
const opt = (name: string) => args.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const file = args.find((a) => !a.startsWith("--"));

async function main() {
  if (!file) throw new Error('Usage: npm run import -- "<file.xlsx>" [--month=YYYY-MM] [--sheet=Name] [--mode=fill|sheet] [--dry-run] [--wipe]');
  const monthKey = opt("month") ?? currentMonthKey();
  if (!MONTH_KEY_RE.test(monthKey)) throw new Error(`Bad --month ${monthKey}`);
  const mode = (opt("mode") ?? "fill") as ImportMode;
  if (mode !== "fill" && mode !== "sheet") throw new Error("--mode must be fill or sheet");
  const dryRun = args.includes("--dry-run");

  if (args.includes("--wipe") && !dryRun) {
    console.log("Wiping existing characters and months…");
    await db.month.deleteMany();
    await db.character.deleteMany();
  }

  const parsed = await parseWorkbook(await readFile(file), opt("sheet"));
  const r = await importSheet(db, parsed, { monthKey, mode, apply: !dryRun });

  console.log(`Sheet "${r.sheet}" → ${r.monthKey} (${r.applied ? `applied, mode ${r.mode}` : "dry run"})`);
  console.log(`New characters: ${r.newCharacters.length ? r.newCharacters.join(", ") : "none"}`);
  if (r.joined.length) console.log(`Added to the month: ${r.joined.join(", ")}`);
  console.log(`Relations: ${r.entries.added} new, ${r.entries.same} unchanged, ${r.entries.differing.length} differ from the site`);
  console.log(`Sects: ${r.sects.added} new, ${r.sects.same} unchanged, ${r.sects.differing.length} differ`);
  if (r.sects.newSects.length) console.log(`New sects: ${r.sects.newSects.join(", ")}`);
  if (r.sects.unknownNames.length) console.log(`Sects rows with unknown names (skipped): ${r.sects.unknownNames.join(", ")}`);
  console.log(`Player names noted: ${r.hints}`);
}

main()
  .catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
