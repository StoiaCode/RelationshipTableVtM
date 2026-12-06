import type { PrismaClient, Tone } from "@prisma/client";
import { contrastText } from "./colors";
import { DEFAULT_SCOPE, DEFAULT_TITLES, DEFAULT_TYPE_TITLES } from "./titleRules";

// Taken from the "Quick Reference" sheet of the original spreadsheet.
export const DEFAULT_RELATION_TYPES: { name: string; color: string; tone?: Tone }[] = [
  { name: "Acquaintance", color: "#4a86e8" },
  { name: "Friend", color: "#0000ff", tone: "POSITIVE" },
  { name: "Best Friend", color: "#073763", tone: "POSITIVE" },
  { name: "Romantic", color: "#9900ff", tone: "POSITIVE" },
  { name: "Family", color: "#d9ead3", tone: "POSITIVE" },
  { name: "Blood Bond", color: "#ff00ff" },
  { name: "Sire of", color: "#8e7cc3" },
  { name: "Childe of", color: "#6aa84f" },
  { name: "Ghoul of", color: "#ffe599" },
  { name: "Domitor of", color: "#ff0000" },
  { name: "Respect", color: "#e6b8af", tone: "POSITIVE" },
  { name: "Indifference", color: "#b7b7b7" },
  { name: "It's Complicated", color: "#c27ba0" },
  { name: "Anxious of", color: "#ffff00", tone: "NEGATIVE" },
  { name: "Afraid of", color: "#ff9900", tone: "NEGATIVE" },
  { name: "Dislike", color: "#e06666", tone: "NEGATIVE" },
  { name: "Rival", color: "#980000", tone: "NEGATIVE" },
  { name: "Hateful", color: "#000000", tone: "NEGATIVE" },
];

/** Types that mean the same from the other side. */
export const DEFAULT_OPPOSITES: [string, string][] = [
  ["Sire of", "Childe of"],
  ["Domitor of", "Ghoul of"],
];

/** Default sects; the titles and colours can be changed on the Admin page. */
export const DEFAULT_SECTS = [
  { name: "The Camarilla", slug: "camarilla", title: "The Ivory Tower of Philadelphia", accent: "#a3243b" },
  { name: "The Anarchs", slug: "anarchs", title: "The Free State of Philadelphia", accent: "#c7652a" },
  { name: "The Sabbat", slug: "sabbat", title: "The Sword of Caine in Philadelphia", accent: "#6b3fa0" },
  { name: "Independents / Autarks", slug: "independents", title: "The Unbound of Philadelphia", accent: "#2f8f83" },
];
/** By default one player can't have characters in both of these at once. */
export const DEFAULT_EXCLUSIONS: [string, string][] = [["anarchs", "camarilla"]];

/** Creates the default relation types and sects if the tables are empty. */
export async function ensureDefaults(db: PrismaClient) {
  if ((await db.relationType.count()) === 0) {
    await db.relationType.createMany({
      data: DEFAULT_RELATION_TYPES.map((t, i) => ({
        name: t.name,
        color: t.color,
        textColor: contrastText(t.color),
        tone: t.tone ?? "NEUTRAL",
        sortOrder: i,
      })),
      skipDuplicates: true,
    });
    const typeId = new Map((await db.relationType.findMany({ select: { id: true, name: true } })).map((t) => [t.name, t.id]));
    for (const [a, b] of DEFAULT_OPPOSITES) {
      const [ia, ib] = [typeId.get(a), typeId.get(b)];
      if (!ia || !ib) continue;
      await db.relationType.update({ where: { id: ia }, data: { oppositeId: ib } });
      await db.relationType.update({ where: { id: ib }, data: { oppositeId: ia } });
    }
    // a fresh site also gets the default titles
    await db.titleRule.createMany({
      data: [
        ...Object.entries(DEFAULT_TITLES).map(([rule, title]) => ({ scope: DEFAULT_SCOPE, rule, title })),
        ...DEFAULT_TYPE_TITLES.filter((t) => typeId.has(t.type)).map((t) => ({
          scope: DEFAULT_SCOPE,
          rule: `${t.dir}:${typeId.get(t.type)}`,
          title: t.title,
        })),
      ],
      skipDuplicates: true,
    });
  }
  if ((await db.faction.count()) === 0) {
    await db.faction.createMany({
      data: DEFAULT_SECTS.map((s, i) => ({ ...s, sortOrder: i })),
      skipDuplicates: true,
    });
    const bySlug = new Map((await db.faction.findMany()).map((f) => [f.slug, f.id]));
    await db.sectExclusion.createMany({
      data: DEFAULT_EXCLUSIONS.filter(([a, b]) => bySlug.has(a) && bySlug.has(b)).map(([a, b]) => ({
        aId: bySlug.get(a)!,
        bId: bySlug.get(b)!,
      })),
      skipDuplicates: true,
    });
  }
}
