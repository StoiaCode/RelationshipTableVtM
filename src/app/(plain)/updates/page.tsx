import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { currentMonthKey, ensureMonth, monthLabel } from "@/lib/months";
import { getRelationTypes, nameSelect, type EntryLite } from "@/lib/data";
import { visibleSects } from "@/lib/sects";
import { CharacterName } from "@/components/CharacterName";
import { EntryView } from "@/components/EntryView";
import { LocalTime, MarkRead } from "@/components/Updates";
import { QuestionNote } from "@/components/EntryQuestion";
import { QUERY_REASONS } from "@/lib/queryReasons";
import { titleLine } from "@/lib/titleRules";

/** What other characters added, changed or removed about the user's characters, newest first. */
export default async function UpdatesPage() {
  const user = await requireUser();
  // a new month hands out last month's titles on its first request, which may be this one
  const thisMonth = currentMonthKey();
  await ensureMonth(db, thisMonth);
  const shownAt = new Date().toISOString(); // before loading: anything changed after this stays unread
  const [notices, types, sects] = await Promise.all([
    db.notice.findMany({
      // only characters that are still theirs: changes about them, questions about what they wrote
      where: {
        userId: user.id,
        OR: [
          { kind: { in: ["SECT", "CROSS"] }, to: { ownerId: user.id } },
          { kind: "QUERY", from: { ownerId: user.id } },
          { kind: "TITLE", to: { ownerId: user.id } },
        ],
      },
      orderBy: { updatedAt: "desc" },
      take: 200,
      include: {
        from: { select: nameSelect },
        to: { select: nameSelect },
        sect: { select: { name: true, slug: true } },
        query: { select: { id: true, reason: true, closedAt: true, closedAs: true } },
        title: { select: { title: true, monthKey: true, count: true, shared: true, hidden: true } },
      },
    }),
    getRelationTypes(),
    visibleSects(user),
  ]);
  const typeById = new Map(types.map((t) => [t.id, t]));
  const slugOf = new Map(sects.map((s) => [s.id, s.slug]));
  const unreadIds = notices.filter((n) => !n.readAt).map((n) => n.id);
  // last month's titles in the sects this player can see, for everyone
  const lastMonth = await db.month.findFirst({ where: { key: { lt: thisMonth } }, orderBy: { key: "desc" }, select: { key: true } });
  const awarded = lastMonth
    ? await db.title.findMany({
        where: { monthKey: lastMonth.key, sectId: { in: sects.map((s) => s.id) }, hidden: false },
        orderBy: [{ title: "asc" }, { characterId: "asc" }],
        include: { character: { select: nameSelect } },
      })
    : [];
  const awardedBySect = sects
    .map((s) => ({ sect: s, titles: awarded.filter((t) => t.sectId === s.id) }))
    .filter((g) => g.titles.length > 0);
  const lite = (text: string | null, typeIds: string[]): EntryLite | undefined =>
    text === null ? undefined : { text, typeIds, legacyColor: null };

  return (
    <main>
      <MarkRead ids={unreadIds} shownAt={shownAt} />
      <h1>Updates</h1>
      <p className="muted small">
        When another player&apos;s character adds, changes or removes their entry about one of your characters, it shows up here: in
        the sect tables, and in the cross-sect tables once your character is in them. Several saves in a row count as one change.
        When another player asks &ldquo;What?&rdquo; about one of your entries, or one of your characters wins a title at the end
        of a month, that shows up here too. Kept for 60 days.
      </p>
      {awardedBySect.length > 0 && lastMonth && (
        <section className="card stack" style={{ marginBottom: "1rem" }}>
          <h2 style={{ margin: 0 }}>Titles of {monthLabel(lastMonth.key)}</h2>
          {awardedBySect.map(({ sect, titles }) => (
            <div key={sect.id}>
              {awardedBySect.length > 1 && <h3 style={{ margin: ".25rem 0" }}>{sect.name}</h3>}
              <ul className="title-winners">
                {titles.map((t) => (
                  <li key={t.id}>
                    <span className="title-name">{t.title}</span>
                    <Link prefetch={false} href={`/s/${sect.slug}/c/${t.characterId}?m=${t.monthKey}`}>
                      <CharacterName c={t.character} scale={0.75} maxPx={22} />
                    </Link>
                    <span className="small muted">{t.count} times</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </section>
      )}
      {notices.length === 0 && <p className="muted">Nothing yet.</p>}
      <div className="stack">
        {notices.map((n) => {
          if (n.kind === "TITLE") {
            const slug = n.sectId && slugOf.get(n.sectId);
            const t = n.title;
            return (
              <article key={n.id} className={`card notice-item${n.readAt ? "" : " unread"}`}>
                <header className="row">
                  {!n.readAt && <span className="new-tag">new</span>}
                  <CharacterName c={n.to} scale={0.75} maxPx={22} />
                  <span className="muted">won a title:</span>
                  <strong className="title-name">{t ? titleLine(t.title, t.monthKey) : "a title"}</strong>
                  <span className="spacer" />
                  <span className="small muted">
                    {n.sect?.name} · <LocalTime iso={n.updatedAt.toISOString()} />
                  </span>
                  {slug && (
                    <Link prefetch={false} className="btn small-btn" href={`/s/${slug}/c/${n.toId}`}>
                      Open
                    </Link>
                  )}
                </header>
                {t && (
                  <p className="small muted" style={{ margin: ".5rem 0 0" }}>
                    {t.count} times{t.shared && ", shared with one other character"}.{" "}
                    {t.hidden
                      ? "You hid it from other players."
                      : "It shows on the character page; you can hide it there."}
                  </p>
                )}
              </article>
            );
          }
          if (n.kind === "QUERY") {
            // the writer's own character page, at the entry, to change it
            const slug =
              n.sectId ? slugOf.get(n.sectId) : [n.from.sectId, n.from.secondSectId].map((id) => id && slugOf.get(id)).find(Boolean);
            const href = slug ? `/s/${slug}/c/${n.fromId}?m=${n.monthKey}#${n.sectId ? "to-" : "x-"}${n.toId}` : null;
            const q = n.query;
            const entry = lite(n.afterText, n.afterTypeIds);
            return (
              <article key={n.id} className={`card notice-item${n.readAt ? "" : " unread"}`}>
                <header className="row">
                  {!n.readAt && <span className="new-tag">new</span>}
                  <CharacterName c={n.to} scale={0.75} maxPx={22} />
                  <span className="muted">asks about what</span>
                  <CharacterName c={n.from} scale={0.75} maxPx={22} />
                  <span className="muted">wrote about them</span>
                  <span className="spacer" />
                  <span className="small muted">
                    {n.sectId ? n.sect?.name : "Cross-sect"}
                    {n.monthKey !== thisMonth && ` · ${monthLabel(n.monthKey)}`} · <LocalTime iso={n.updatedAt.toISOString()} />
                  </span>
                  {href && (
                    <Link prefetch={false} className="btn small-btn" href={href}>
                      Open
                    </Link>
                  )}
                </header>
                {q && !q.closedAt && n.monthKey === thisMonth ? (
                  <QuestionNote queryId={q.id} asker={n.to.name} reason={q.reason} />
                ) : (
                  <p className="small" style={{ margin: ".5rem 0 0" }}>
                    &ldquo;{q ? QUERY_REASONS[q.reason].full : ""}&rdquo;{" "}
                    <span className="muted">
                      {q?.closedAs === "CHANGED"
                        ? "You have changed the entry since."
                        : q?.closedAs === "KEPT"
                          ? "You kept it as it is."
                          : "Closed with its month."}
                    </span>
                  </p>
                )}
                <div style={{ marginTop: ".6rem" }}>
                  <div className="small muted">Your entry when they asked</div>
                  <EntryView e={entry} typeById={typeById} />
                </div>
              </article>
            );
          }
          const before = lite(n.beforeText, n.beforeTypeIds);
          const after = lite(n.afterText, n.afterTypeIds);
          const verb = !before ? "added an entry about" : !after ? "removed their entry about" : "changed their entry about";
          // the character page where it can be read, if the user can still see that sect
          const slug = n.kind === "SECT" ? n.sectId && slugOf.get(n.sectId) : [n.to.sectId, n.to.secondSectId].map((id) => id && slugOf.get(id)).find(Boolean);
          const href = slug ? `/s/${slug}/c/${n.toId}?m=${n.monthKey}#${n.kind === "SECT" ? "from-" : "xfrom-"}${n.fromId}` : null;
          return (
            <article key={n.id} className={`card notice-item${n.readAt ? "" : " unread"}`}>
              <header className="row">
                {!n.readAt && <span className="new-tag">new</span>}
                <CharacterName c={n.from} scale={0.75} maxPx={22} />
                <span className="muted">{verb}</span>
                <CharacterName c={n.to} scale={0.75} maxPx={22} />
                <span className="spacer" />
                <span className="small muted">
                  {n.kind === "SECT" ? n.sect?.name : "Cross-sect"}
                  {n.monthKey !== thisMonth && ` · ${monthLabel(n.monthKey)}`} · <LocalTime iso={n.updatedAt.toISOString()} />
                </span>
                {href && (
                  <Link prefetch={false} className="btn small-btn" href={href}>
                    Open
                  </Link>
                )}
              </header>
              <div className="before-after">
                <div>
                  <div className="small muted">Before</div>
                  {before ? <EntryView e={before} typeById={typeById} /> : <p className="muted">Nothing.</p>}
                </div>
                <div>
                  <div className="small muted">After</div>
                  {after ? <EntryView e={after} typeById={typeById} /> : <p className="muted">Removed.</p>}
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </main>
  );
}
