import { notFound } from "next/navigation";
import { db } from "./db";
import type { CurrentUser } from "./auth";
import { currentSectIds } from "./perms";

export type SectLite = { id: string; slug: string; name: string; title: string; accent: string };
export const sectSelect = { id: true, slug: true, name: true, title: true, accent: true } as const;

export async function allSects(): Promise<SectLite[]> {
  return db.faction.findMany({ orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: sectSelect });
}

/** The sects a user's active characters are in right now (both sects of a ghoul or mortal). */
export async function playedSectIds(userId: string): Promise<string[]> {
  const own = await db.character.findMany({
    where: { ownerId: userId, status: "ACTIVE", sectId: { not: null } },
    select: { sectId: true, secondSectId: true },
  });
  return [...new Set(own.flatMap(currentSectIds))];
}

/**
 * Sects a user may see: every sect for admins of everything; otherwise the sects they administer
 * plus the sects their active characters are in right now (both sects of a ghoul or mortal). A character
 * who left a sect, or is retired or dead, doesn't keep its player looking into it.
 */
export async function visibleSects(user: CurrentUser): Promise<SectLite[]> {
  const sects = await allSects();
  if (user.isAdmin) return sects;
  const ids = new Set([...user.adminSectIds, ...(await playedSectIds(user.id))]);
  return sects.filter((s) => ids.has(s.id));
}

/** The sect for a /s/<slug> URL, or a 404 if it doesn't exist or the user may not see it. */
export async function requireSect(user: CurrentUser, slug: string): Promise<SectLite> {
  const sect = (await visibleSects(user)).find((s) => s.slug === slug);
  if (!sect) notFound();
  return sect;
}

/** The sect the table tabs point at by default: the sect of their first active character, else the first sect they can see. */
export async function homeSect(user: CurrentUser): Promise<SectLite | null> {
  const visible = await visibleSects(user);
  const mine = await db.character.findFirst({
    where: { ownerId: user.id, status: "ACTIVE", sectId: { not: null } },
    orderBy: { createdAt: "asc" },
    select: { sectId: true },
  });
  return visible.find((s) => s.id === mine?.sectId) ?? visible[0] ?? null;
}

/**
 * If giving `userId` a Kindred in `sectId` would put their Kindred in two sects that exclude each other
 * (e.g. Anarchs and Camarilla), returns the name of the sect it clashes with. Only active
 * Kindred count: callers skip this check for ghouls and mortals (they can be around any sect) and for retired
 * and dead characters (they give no access to their sect), and make it when one becomes active again.
 * Admins of everything are exempt: they see every sect anyway.
 */
export async function exclusionConflict(userId: string, sectId: string, ignoreCharacterId?: string): Promise<string | null> {
  const player = await db.user.findUnique({ where: { id: userId }, select: { isAdmin: true } });
  if (player?.isAdmin) return null;
  const others = await db.character.findMany({
    where: {
      ownerId: userId,
      kind: "KINDRED",
      status: "ACTIVE",
      sectId: { not: null, notIn: [sectId] },
      ...(ignoreCharacterId ? { id: { not: ignoreCharacterId } } : {}),
    },
    select: { sectId: true },
  });
  const otherIds = [...new Set(others.map((c) => c.sectId!))];
  if (!otherIds.length) return null;
  const clash = await db.sectExclusion.findFirst({
    where: {
      OR: [
        { aId: sectId, bId: { in: otherIds } },
        { bId: sectId, aId: { in: otherIds } },
      ],
    },
    include: { a: true, b: true },
  });
  if (!clash) return null;
  return clash.aId === sectId ? clash.b.name : clash.a.name;
}

export function slugify(name: string) {
  return (
    name
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/^the\s+/, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40) || "sect"
  );
}

/** Splits "The Ivory Tower of Philadelphia" into ["The Ivory Tower", "of Philadelphia"] for the two-tone title. */
export function splitTitle(title: string): [string, string] {
  const i = title.toLowerCase().lastIndexOf(" of ");
  return i > 0 ? [title.slice(0, i), title.slice(i + 1)] : [title, ""];
}
