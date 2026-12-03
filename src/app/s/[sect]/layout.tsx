import type { CSSProperties } from "react";
import { requireUser } from "@/lib/auth";
import { requireSect, visibleSects } from "@/lib/sects";
import { mixHex } from "@/lib/colors";
import { TopBar } from "@/components/TopBar";
import { RememberSect } from "@/components/RememberSect";
import { unreadCount } from "@/lib/notices";

/** Everything under /s/<sect>: only for players with a character in that sect (and its admins). */
export default async function SectLayout({ children, params }: { children: React.ReactNode; params: Promise<{ sect: string }> }) {
  const user = await requireUser();
  const sect = await requireSect(user, (await params).sect);
  const sects = await visibleSects(user);
  const theme = { "--accent": sect.accent, "--accent-2": mixHex(sect.accent, "#ffffff", 0.25) } as CSSProperties;
  return (
    <div className="sect-theme" style={theme}>
      <RememberSect slug={sect.slug} />
      <TopBar user={user} sect={sect} sects={sects} unread={await unreadCount(user.id)} />
      {children}
    </div>
  );
}
