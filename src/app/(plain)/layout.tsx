import { cookies } from "next/headers";
import { getCurrentUser } from "@/lib/auth";
import { homeSect, visibleSects } from "@/lib/sects";
import { LAST_SECT_COOKIE } from "@/lib/lastSect";
import { TopBar } from "@/components/TopBar";
import { unreadCount } from "@/lib/notices";

/** Pages that don't belong to one sect: My characters, Admin, login. */
export default async function PlainLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  const sects = user ? await visibleSects(user) : [];
  // the table tabs point at the sect looked at last, else the player's own
  const last = (await cookies()).get(LAST_SECT_COOKIE)?.value;
  const fallback = sects.find((s) => s.slug === last) ?? (user ? await homeSect(user) : null);
  return (
    <>
      <TopBar user={user} sects={sects} fallback={fallback} unread={user ? await unreadCount(user.id) : 0} />
      {children}
    </>
  );
}
