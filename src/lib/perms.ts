import type { CurrentUser } from "./auth";
import { isCurrentMonth } from "./months";

/** Where a character is now: Kindred in one sect, ghouls and mortals in up to two. */
export type SectHolder = { sectId: string | null; secondSectId: string | null };

export function currentSectIds(c: SectHolder): string[] {
  return [c.sectId, c.secondSectId].filter((id, i, all): id is string => !!id && all.indexOf(id) === i);
}

export function isCurrentIn(c: SectHolder, sectId: string): boolean {
  return c.sectId === sectId || c.secondSectId === sectId;
}

/** Admins of everything administer every sect. */
export function isSectAdmin(user: CurrentUser, sectId: string) {
  return user.isAdmin || user.adminSectIds.includes(sectId);
}

/**
 * Managing a character as an admin (owner, status, kind, sects, delete): admins of any sect the character
 * is in now. A character without a sect only by admins of everything.
 */
export function isAdminOfCharacter(user: CurrentUser, c: SectHolder): boolean {
  const ids = currentSectIds(c);
  return ids.length ? ids.some((id) => isSectAdmin(user, id)) : user.isAdmin;
}

/**
 * Editing a character's entries in one sect's table: sect admins can edit anyone there, in any month.
 * Players edit their own character in the current month, and only in a sect the character is in now:
 * a character's rows in a sect they left stay frozen.
 */
export function canEditCharacter(
  user: CurrentUser,
  character: { ownerId: string | null } & SectHolder,
  sectId: string,
  monthKey: string,
): boolean {
  if (isSectAdmin(user, sectId)) return true;
  return character.ownerId === user.id && isCurrentIn(character, sectId) && isCurrentMonth(monthKey);
}

/** Name, style, kind and sects aren't tied to a month or a table: the owner, or an admin of the character. */
export function canManageCharacter(user: CurrentUser, character: { ownerId: string | null } & SectHolder) {
  return character.ownerId === user.id || isAdminOfCharacter(user, character);
}
