import Link from "next/link";
import type { CurrentUser } from "@/lib/auth";
import { splitTitle, type SectLite } from "@/lib/sects";
import { SectSwitcher } from "./SectSwitcher";

/**
 * The bar at the top. Inside a sect it shows that sect's flavour title and its pages;
 * elsewhere (My characters, Admin, login) a neutral title.
 */
export function TopBar({ user, sect, sects }: { user: CurrentUser | null; sect?: SectLite; sects: SectLite[] }) {
  const [main, rest] = sect ? splitTitle(sect.title || sect.name) : ["Philadelphia", "Kindred relations"];
  const home = sect ? `/s/${sect.slug}` : "/";
  const isAnyAdmin = !!user && (user.isAdmin || user.adminSectIds.length > 0);
  return (
    <header className="topbar">
      <Link href={home} className="brand">
        {main} {rest && <span>{rest}</span>}
      </Link>
      {user && (
        <nav>
          {sect && (
            <>
              <Link href={`/s/${sect.slug}`}>Relations</Link>
              <Link href={`/s/${sect.slug}/sects`}>Sect views</Link>
            </>
          )}
          <Link href="/me">My characters</Link>
          {isAnyAdmin && <Link href="/admin">Admin</Link>}
        </nav>
      )}
      {user && sects.length > 1 && <SectSwitcher sects={sects} current={sect?.slug} />}
      {user && sects.length === 1 && !sect && (
        <Link className="btn" href={`/s/${sects[0].slug}`}>
          {sects[0].name}
        </Link>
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
  );
}
