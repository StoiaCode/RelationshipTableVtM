import Link from "next/link";
import type { CurrentUser } from "@/lib/auth";
import { splitTitle, type SectLite } from "@/lib/sects";
import { SectSwitcher } from "./SectSwitcher";
import { UnreadBadge } from "./Updates";
import { TopMenu } from "./TopMenu";

const NO_SECT = "The tables show the sects your active characters are in. Create a character (or ask an admin to link one) to see them.";

/**
 * The bar at the top. Inside a sect it shows that sect's flavour title and its pages;
 * elsewhere (My characters, Admin, login) a neutral title, with the table tabs pointing at
 * `fallback` (the sect last looked at) or, without any sect, greyed out with the reason.
 */
export function TopBar({
  user,
  sect,
  sects,
  fallback,
  unread = 0,
}: {
  user: CurrentUser | null;
  sect?: SectLite;
  sects: SectLite[];
  fallback?: SectLite | null;
  /** notices on the Updates page not seen yet */
  unread?: number;
}) {
  const tables = sect ?? fallback ?? null;
  const [main, rest] = sect ? splitTitle(sect.title || sect.name) : ["Philadelphia", "Kindred relations"];
  const isAnyAdmin = !!user && (user.isAdmin || user.adminSectIds.length > 0);
  return (
    <header className="topbar">
      <Link href="/" className="brand" title="Start page">
        {main} {rest && <span>{rest}</span>}
      </Link>
      {user && (
        <TopMenu badge={<UnreadBadge count={unread} at={Date.now()} />}>
          <nav>
            <Link href="/">Home</Link>
            {tables ? (
              <>
                <Link href={`/s/${tables.slug}`} title={sect ? undefined : `Relations table of ${tables.name}`}>
                  Relations
                </Link>
                <Link href={`/s/${tables.slug}/sects`} title={sect ? undefined : `What ${tables.name} think of the sects`}>
                  Sect views
                </Link>
                <Link href={`/s/${tables.slug}/cross`} title={sect ? undefined : `${tables.name} and the other sects`}>
                  Cross-sect
                </Link>
                <Link href={`/s/${tables.slug}/stats`} title={sect ? undefined : `Stats of ${tables.name}`}>
                  Stats
                </Link>
              </>
            ) : (
              <>
                <Link href="/me" className="nav-off" title={NO_SECT}>
                  Relations
                </Link>
                <Link href="/me" className="nav-off" title={NO_SECT}>
                  Sect views
                </Link>
                <Link href="/me" className="nav-off" title={NO_SECT}>
                  Cross-sect
                </Link>
                <Link href="/me" className="nav-off" title={NO_SECT}>
                  Stats
                </Link>
              </>
            )}
            <Link href="/me">My characters</Link>
            <Link prefetch={false} href="/updates" title="Changes to what others wrote about your characters">
              Updates
              <UnreadBadge count={unread} at={Date.now()} />
            </Link>
            {isAnyAdmin && <Link href="/admin">Admin</Link>}
          </nav>
          {sects.length > 1 && <SectSwitcher sects={sects} current={tables?.slug} />}
          <div className="who">
            {user.avatarUrl && <img className="avatar" src={user.avatarUrl} alt="" />}
            <span>{user.displayName}</span>
            <form action="/api/auth/logout" method="post">
              <button type="submit">Log out</button>
            </form>
          </div>
        </TopMenu>
      )}
    </header>
  );
}
