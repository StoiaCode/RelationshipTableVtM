import { NextResponse } from "next/server";
import { appUrl, destroySession } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function POST() {
  await destroySession();
  return NextResponse.redirect(`${appUrl()}/login`, { status: 303 });
}
