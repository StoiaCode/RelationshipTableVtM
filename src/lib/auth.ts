import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { createHash, randomBytes } from "node:crypto";
import { db } from "./db";

export const SESSION_COOKIE = "it_session";
const SESSION_DAYS = 14;

export function appUrl(): string {
  return (process.env.APP_URL || "http://localhost:3000").replace(/\/+$/, "");
}

const secureCookies = () => appUrl().startsWith("https://");

function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export async function createSession(userId: string) {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 24 * 3600 * 1000);
  await db.session.create({ data: { id: hashToken(token), userId, expiresAt } });
  const jar = await cookies();
  jar.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: secureCookies(),
    path: "/",
    expires: expiresAt,
  });
}

export async function destroySession() {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) await db.session.deleteMany({ where: { id: hashToken(token) } });
  jar.delete(SESSION_COOKIE);
}

export const getCurrentUser = cache(async () => {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const session = await db.session.findUnique({ where: { id: hashToken(token) }, include: { user: true } });
  if (!session || session.expiresAt < new Date()) return null;
  return session.user;
});

export type CurrentUser = NonNullable<Awaited<ReturnType<typeof getCurrentUser>>>;

export async function requireUser(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return user;
}

export async function requireAdmin(): Promise<CurrentUser> {
  const user = await requireUser();
  if (!user.isAdmin) redirect("/");
  return user;
}

export function adminDiscordIds(): Set<string> {
  return new Set(
    (process.env.ADMIN_DISCORD_IDS || "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
  );
}

export function devLoginEnabled() {
  return process.env.DEV_LOGIN === "true" && process.env.NODE_ENV !== "production";
}

/** Gives unowned characters whose "Who plays Who" hint matches this Discord account to the user. */
export async function autoClaimCharacters(userId: string, names: string[]) {
  const wanted = names.map((n) => n.toLowerCase().trim()).filter((n) => n.length >= 3);
  if (!wanted.length) return;
  const unowned = await db.character.findMany({
    where: { ownerId: null, playerHint: { not: null } },
    select: { id: true, playerHint: true },
  });
  const ids = unowned
    .filter((c) => {
      const hint = c.playerHint!.toLowerCase();
      // "tasjawon7 (ana)" matches username "tasjawon7"
      const firstWord = hint.split(/[\s(]/)[0];
      return wanted.some((w) => w === hint || w === firstWord);
    })
    .map((c) => c.id);
  if (ids.length) await db.character.updateMany({ where: { id: { in: ids } }, data: { ownerId: userId } });
}
