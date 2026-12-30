import { NextResponse, type NextRequest } from "next/server";

/**
 * A sect's table opened without a login (which is how Discord reads a link) shows the login page, told which
 * sect it was, so that the link preview can be the sect's. Everything else is left to the pages' own checks.
 */
export function middleware(req: NextRequest) {
  // the name of the session cookie, see lib/auth (which can't be imported here: it needs the database)
  if (req.cookies.has("it_session")) return NextResponse.next();
  const url = req.nextUrl.clone();
  const slug = url.pathname.split("/")[2] ?? "";
  url.pathname = "/login";
  url.search = "";
  url.searchParams.set("sect", slug);
  return NextResponse.rewrite(url);
}

export const config = { matcher: "/s/:sect" };
