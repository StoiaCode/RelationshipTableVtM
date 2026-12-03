import "./globals.css";
import type { Metadata } from "next";
import Link from "next/link";
import { getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { googleFontsHref } from "@/lib/fonts";

export const metadata: Metadata = {
  title: "The Ivory Tower of Philadelphia",
  description: "Who thinks what of whom.",
};

export const dynamic = "force-dynamic";

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  // One stylesheet request covering every font a character name uses, plus the UI heading font.
  const fonts = user
    ? (await db.character.findMany({ where: { nameFont: { not: null } }, distinct: ["nameFont"], select: { nameFont: true } })).map(
        (c) => c.nameFont,
      )
    : [];
  const href = googleFontsHref(["Cinzel", ...fonts]);

  return (
    // suppressHydrationWarning: browser extensions (Dark Reader etc.) add attributes to <html> before React loads.
    <html lang="en" suppressHydrationWarning>
      <head>
        {/* The site is already dark; tell Dark Reader to leave it alone so it doesn't rewrite every inline colour. */}
        <meta name="darkreader-lock" />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        {href && <link rel="stylesheet" href={href} />}
      </head>
      <body>
        <header className="topbar">
          <Link href="/" className="brand">
            The Ivory Tower <span>of Philadelphia</span>
          </Link>
          {user && (
            <nav>
              <Link href="/">Relations</Link>
              <Link href="/sects">Sects</Link>
              <Link href="/me">My characters</Link>
              {user.isAdmin && <Link href="/admin">Admin</Link>}
            </nav>
          )}
          {user && (
            <div className="who">
              {user.avatarUrl && <img className="avatar" src={user.avatarUrl} alt="" />}
              <span>{user.displayName}</span>
              <form action="/api/auth/logout" method="post">
                <button type="submit">Log out</button>
              </form>
            </div>
          )}
        </header>
        {children}
      </body>
    </html>
  );
}
