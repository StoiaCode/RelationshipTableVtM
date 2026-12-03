import { NextResponse } from "next/server";
import { randomBytes } from "node:crypto";
import { appUrl } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET() {
  const clientId = process.env.DISCORD_CLIENT_ID;
  if (!clientId) return NextResponse.redirect(`${appUrl()}/login?error=not_configured`);

  const state = randomBytes(16).toString("base64url");
  const url = new URL("https://discord.com/oauth2/authorize");
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("redirect_uri", `${appUrl()}/api/auth/callback`);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", "identify guilds.members.read");
  url.searchParams.set("state", state);
  url.searchParams.set("prompt", "none");

  const res = NextResponse.redirect(url.toString());
  res.cookies.set("it_oauth_state", state, {
    httpOnly: true,
    sameSite: "lax",
    secure: appUrl().startsWith("https://"),
    path: "/api/auth",
    maxAge: 600,
  });
  return res;
}
