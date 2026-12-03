import { NextResponse, type NextRequest } from "next/server";
import { db } from "@/lib/db";
import { appUrl, autoClaimCharacters, createSession, devLoginEnabled } from "@/lib/auth";

export const dynamic = "force-dynamic";

// Local testing without Discord. Disabled unless DEV_LOGIN=true and NODE_ENV is not production.
export async function POST(req: NextRequest) {
  if (!devLoginEnabled()) return new NextResponse("Not found", { status: 404 });
  const form = await req.formData();
  const name = String(form.get("name") || "").trim().slice(0, 40);
  if (!/^[A-Za-z0-9_. -]{2,40}$/.test(name)) return NextResponse.redirect(`${appUrl()}/login?error=dev`, 303);
  const isAdmin = form.get("admin") === "on";
  const discordId = `dev-${name.toLowerCase()}`;
  const user = await db.user.upsert({
    where: { discordId },
    create: { discordId, username: name, displayName: name, isAdmin },
    update: { isAdmin, lastLoginAt: new Date() },
  });
  await autoClaimCharacters(user.id, [name]);
  await createSession(user.id);
  return NextResponse.redirect(`${appUrl()}/`, 303);
}
