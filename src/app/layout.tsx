import "./globals.css";
import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { appUrl, getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { googleFontsHref } from "@/lib/fonts";

const TITLE = "The Ivory Tower of Philadelphia";
const DESCRIPTION = "Who thinks what of whom in the Ivory Tower: the relationship web of the Philadelphia court, month by month.";

// Discord, Slack etc. fetch links without a login, so they only ever see this site-wide preview
// (plus the image in opengraph-image.tsx). Nothing about individual characters is exposed.
export async function generateMetadata(): Promise<Metadata> {
  return {
    metadataBase: new URL(appUrl()),
    title: { default: TITLE, template: `%s · ${TITLE}` },
    description: DESCRIPTION,
    applicationName: TITLE,
    openGraph: { type: "website", siteName: TITLE, title: TITLE, description: DESCRIPTION, url: "/", locale: "en_US" },
    twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION },
    robots: { index: false, follow: false },
  };
}

// colour of the strip on the left of a Discord embed
export const viewport: Viewport = { themeColor: "#a3243b", colorScheme: "dark" };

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
