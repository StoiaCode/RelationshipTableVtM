import type { CurrentUser } from "./auth";
import { isCurrentMonth } from "./months";

/** Admins of everything administer every sect. */
export function isSectAdmin(user: CurrentUser, sectId: string) {
  return user.isAdmin || user.adminSectIds.includes(sectId);
}

/**
 * Editing a character's entries in one sect's table: sect admins can edit anyone there, in any month.
 * Players edit their own character in the current month, and only in the sect the character is in now:
 * a character's rows in a sect they left stay frozen.
 */
export function canEditCharacter(
  user: CurrentUser,
  character: { ownerId: string | null; sectId: string | null },
  sectId: string,
  monthKey: string,
): boolean {
  if (isSectAdmin(user, sectId)) return true;
  return character.ownerId === user.id && character.sectId === sectId && isCurrentMonth(monthKey);
}

/** Name and style aren't tied to a month or a table. */
export function canStyleCharacter(user: CurrentUser, character: { ownerId: string | null; sectId: string | null }) {
  return character.ownerId === user.id || (character.sectId ? isSectAdmin(user, character.sectId) : user.isAdmin);
}
