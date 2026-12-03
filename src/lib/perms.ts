import type { CurrentUser } from "./auth";
import { isCurrentMonth } from "./months";

/** Players edit their own characters in the current month; admins edit everything, any month. */
export function canEditCharacter(
  user: CurrentUser,
  character: { ownerId: string | null },
  monthKey: string,
): boolean {
  if (user.isAdmin) return true;
  return character.ownerId === user.id && isCurrentMonth(monthKey);
}

/** Name and style aren't tied to a month. */
export function canStyleCharacter(user: CurrentUser, character: { ownerId: string | null }) {
  return user.isAdmin || character.ownerId === user.id;
}
