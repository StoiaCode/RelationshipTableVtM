import { NextResponse, type NextRequest } from "next/server";
import { db } from "@/lib/db";
import { adminDiscordIds, appUrl, autoClaimCharacters, createSession } from "@/lib/auth";

export const dynamic = "force-dynamic";

const API = "https://discord.com/api/v10";

function fail(error: string) {
  const res = NextResponse.redirect(`${appUrl()}/login?error=${error}`);
  res.cookies.delete({ name: "it_oauth_state", path: "/api/auth" });
  return res;
}

type DiscordUser = { id: string; username: string; global_name: string | null; avatar: string | null };
type DiscordMember = { nick: string | null; avatar: string | null };

export async function GET(req: NextRequest) {
  const code = req.nextUrl.searchParams.get("code");
  const state = req.nextUrl.searchParams.get("state");
  const expected = req.cookies.get("it_oauth_state")?.value;
  if (!code || !state || !expected || state !== expected) return fail("state");

  const guildId = process.env.DISCORD_GUILD_ID;
  const clientId = process.env.DISCORD_CLIENT_ID;
  const clientSecret = process.env.DISCORD_CLIENT_SECRET;
  if (!guildId || !clientId || !clientSecret) return fail("not_configured");

  const tokenRes = await fetch(`${API}/oauth2/token`, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Authorization: `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString("base64")}`,
    },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: `${appUrl()}/api/auth/callback`,
    }),
  });
  if (!tokenRes.ok) return fail("discord");
  const { access_token } = (await tokenRes.json()) as { access_token: string };
  const auth = { Authorization: `Bearer ${access_token}` };

  const meRes = await fetch(`${API}/users/@me`, { headers: auth });
  if (!meRes.ok) return fail("discord");
  const me = (await meRes.json()) as DiscordUser;

  const memberRes = await fetch(`${API}/users/@me/guilds/${guildId}/member`, { headers: auth });
  let member: DiscordMember | null = null;
  if (memberRes.status === 404) {
    // not on the server: only accounts on the Admin page's list get in
    if (!(await db.allowedLogin.findUnique({ where: { discordId: me.id } }))) return fail("not_member");
  } else if (!memberRes.ok) return fail("discord");
  else member = (await memberRes.json()) as DiscordMember;

  // without the server, the server nickname is unknown: a returning player keeps the name they had
  const known = member ? null : await db.user.findUnique({ where: { discordId: me.id }, select: { displayName: true } });
  const displayName = member?.nick || known?.displayName || me.global_name || me.username;
  const avatarUrl = member?.avatar
    ? `https://cdn.discordapp.com/guilds/${guildId}/users/${me.id}/avatars/${member.avatar}.png?size=64`
    : me.avatar
      ? `https://cdn.discordapp.com/avatars/${me.id}/${me.avatar}.png?size=64`
      : null;
  const forceAdmin = adminDiscordIds().has(me.id);

  const user = await db.user.upsert({
    where: { discordId: me.id },
    create: { discordId: me.id, username: me.username, displayName, avatarUrl, isAdmin: forceAdmin },
    update: {
      username: me.username,
      displayName,
      avatarUrl,
      lastLoginAt: new Date(),
      ...(forceAdmin ? { isAdmin: true } : {}),
    },
  });

  await autoClaimCharacters(user.id, [me.username, me.global_name ?? "", member?.nick ?? ""]);
  await createSession(user.id);

  const res = NextResponse.redirect(`${appUrl()}/`);
  res.cookies.delete({ name: "it_oauth_state", path: "/api/auth" });
  return res;
}
