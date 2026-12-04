import "./globals.css";
import type { Metadata, Viewport } from "next";
import { appUrl, getCurrentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { googleFontsHrefs, SCRIPT_FALLBACK_FONTS } from "@/lib/fonts";
import { Toaster } from "@/components/Toaster";

const TITLE = "Kindred of Philadelphia";
const DESCRIPTION = "Who thinks what of whom among the Kindred of Philadelphia, month by month.";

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
  // Every font a character name uses, plus the UI heading font. Known fonts come in one request.
  const fonts = user
    ? (await db.character.findMany({ where: { nameFont: { not: null } }, distinct: ["nameFont"], select: { nameFont: true } })).map(
        (c) => c.nameFont,
      )
    : [];
  const hrefs = googleFontsHrefs(["Cinzel", ...SCRIPT_FALLBACK_FONTS, ...fonts]);

  return (
    // suppressHydrationWarning: browser extensions (Dark Reader etc.) add attributes to <html> before React loads.
    <html lang="en" suppressHydrationWarning>
      <head>
        {/* The site is already dark; tell Dark Reader to leave it alone so it doesn't rewrite every inline colour. */}
        <meta name="darkreader-lock" />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        {hrefs.map((h) => (
          <link key={h} rel="stylesheet" href={h} />
        ))}
      </head>
      <body>
        {children}
        <Toaster />
      </body>
    </html>
  );
}
