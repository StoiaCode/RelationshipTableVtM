import type { PrismaClient } from "@prisma/client";
import { contrastText } from "./colors";

// Taken from the "Quick Reference" sheet of the original spreadsheet.
export const DEFAULT_RELATION_TYPES: { name: string; color: string }[] = [
  { name: "Acquaintance", color: "#4a86e8" },
  { name: "Friend", color: "#0000ff" },
  { name: "Best Friend", color: "#073763" },
  { name: "Romantic", color: "#9900ff" },
  { name: "Family", color: "#d9ead3" },
  { name: "Blood Bond", color: "#ff00ff" },
  { name: "Sired", color: "#8e7cc3" },
  { name: "Childe of", color: "#6aa84f" },
  { name: "Ghoul of", color: "#ffe599" },
  { name: "Domitor", color: "#ff0000" },
  { name: "Respect", color: "#e6b8af" },
  { name: "Indifference", color: "#b7b7b7" },
  { name: "It's Complicated", color: "#c27ba0" },
  { name: "Anxious of", color: "#ffff00" },
  { name: "Afraid of", color: "#ff9900" },
  { name: "Dislike", color: "#e06666" },
  { name: "Rival", color: "#980000" },
  { name: "Hateful", color: "#000000" },
];

export const DEFAULT_FACTIONS = ["The Anarchs", "The Camarilla", "The Sabbat", "The Independents"];

/** Creates the default relation types and factions if the tables are empty. */
export async function ensureDefaults(db: PrismaClient) {
  if ((await db.relationType.count()) === 0) {
    await db.relationType.createMany({
      data: DEFAULT_RELATION_TYPES.map((t, i) => ({
        name: t.name,
        color: t.color,
        textColor: contrastText(t.color),
        sortOrder: i,
      })),
      skipDuplicates: true,
    });
  }
  if ((await db.faction.count()) === 0) {
    await db.faction.createMany({
      data: DEFAULT_FACTIONS.map((name, i) => ({ name, sortOrder: i })),
      skipDuplicates: true,
    });
  }
}
