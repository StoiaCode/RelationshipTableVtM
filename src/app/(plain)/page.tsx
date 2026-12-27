import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { getEntries, getParticipants, getRelationTypes, nameSelect, toGridRow, type EntryLite, type RelType } from "@/lib/data";
import { currentMonthKey, ensureMonth, monthLabel } from "@/lib/months";
import { noticesOf } from "@/lib/notices";
import { currentSectIds, isSectAdmin } from "@/lib/perms";
import { answerable, monthQuestion, tally } from "@/lib/questions";
import { playedSectIds, visibleSects } from "@/lib/sects";
import { characterStats, toneOf } from "@/lib/stats";
import { titleLine } from "@/lib/titleRules";
import { mixHex } from "@/lib/colors";
import { CharacterName } from "@/components/CharacterName";
import { NameWall } from "@/components/NameWall";
import { RoseWindow, type Petal } from "@/components/RoseWindow";
import { LocalTime } from "@/components/Updates";

const NEWS = 6;
const people = (n: number) => (n === 1 ? "1 person" : `${n} people`);
const monthName = (key: string) => monthLabel(key).split(" ")[0];

/** Start page: the question of the month, what is new about your characters, and how each of them stands. */
export default async function HomePage() {
  const user = await requireUser();
  const key = currentMonthKey();
  await ensureMonth(db, key);
  const [sects, types, mine, question, answer, candidates, notices, previous] = await Promise.all([
    visibleSects(user),
    getRelationTypes(),
    db.character.findMany({
      where: { ownerId: user.id },
      orderBy: { createdAt: "asc" },
      select: { ...nameSelect, participations: { where: { monthKey: key }, select: { sectId: true } } },
    }),
    monthQuestion(key),
    db.questionAnswer.findUnique({ where: { monthKey_userId: { monthKey: key, userId: user.id } } }),
    answerable(user, key),
    db.notice.findMany({
      where: noticesOf(user.id),
      orderBy: { updatedAt: "desc" },
      take: NEWS,
      include: { from: { select: nameSelect }, to: { select: nameSelect }, title: { select: { title: true, monthKey: true } } },
    }),
    db.month.findFirst({ where: { key: { lt: key } }, orderBy: { key: "desc" }, select: { key: true, questionText: true } }),
  ]);
  const typeById = new Map(types.map((t) => [t.id, t]));
  const votes = answer ? await tally(key, candidates.map((c) => c.id)) : null;
  const lastWinners = previous?.questionText ? await winners(previous.key, await playedSectIds(user.id)) : null;

  // one window per active character and sect
  const sectById = new Map(sects.map((s) => [s.id, s]));
  const active = mine.filter((c) => c.status === "ACTIVE");
  const gone = mine.filter((c) => c.status !== "ACTIVE");
  const places = active.flatMap((c) => currentSectIds(c).flatMap((id) => (sectById.has(id) ? [{ c, sect: sectById.get(id)! }] : [])));
  const tables = new Map(
    await Promise.all(
      [...new Set(places.map((p) => p.sect.id))].map(async (id) => {
        const [chars, entries] = await Promise.all([getParticipants(key, id), getEntries(key, id)]);
        return [id, { chars, entries, playing: new Set(chars.map((c) => c.id)) }] as const;
      }),
    ),
  );
  const windows = places.map(({ c, sect }) => {
    const t = tables.get(sect.id)!;
    const playing = t.playing.has(c.id);
    const petals = playing ? petalsOf(c.id, t.chars, t.entries, typeById) : [];
    return { c, sect, playing, petals, stats: playing ? characterStats(t.entries, types, t.playing, c.id) : null };
  });
  const stats = windows.flatMap((w) => (w.stats ? [w.stats] : []));
  const opinions = windows.reduce((n, w) => n + w.petals.filter((p) => p.theirs).length, 0);
  const oneSided = stats.reduce((n, s) => n + s.mutual.theyLikeYouDont.length, 0);
  const unloved = stats.reduce((n, s) => n + s.mutual.youLikeTheyDont.length, 0);
  const got = new Map<string, number>();
  for (const s of stats) for (const { type, count } of s.gotByType) got.set(type.id, (got.get(type.id) ?? 0) + count);
  const top = [...got].sort((a, b) => b[1] - a[1])[0];
  const ownSects = new Set(places.map((p) => p.sect.id));
  const adminSects = sects.filter((s) => !ownSects.has(s.id) && isSectAdmin(user, s.id));

  return (
    <main className="home">
      {!question && user.isAdmin && (
        <p className="muted home-empty">
          No question this month. <Link href="/admin#questions">Add one</Link> and everyone finds it here. Only admins see this note.
        </p>
      )}
      {question && (
        <section className="home-question">
          <h1>{question}</h1>
          <p className="muted home-note">
            {monthName(key)}&apos;s question, just for fun and out of character. One answer per player, not per character; nobody sees who
            picked whom.
          </p>
          {candidates.some((c) => c.ownerId !== user.id) ? (
            <NameWall
              monthKey={key}
              names={candidates.map((c) => ({ ...toGridRow(user.id)(c), own: c.ownerId === user.id }))}
              initialPick={answer?.characterId ?? null}
              initialVotes={votes}
            />
          ) : (
            <p>There is nobody to pick yet: the names come from the tables of the sects your active characters are in.</p>
          )}
          {previous?.questionText && lastWinners && lastWinners.chars.length > 0 && (
            <p className="home-last">
              <span className="muted">
                In {monthName(previous.key)}: {previous.questionText}
              </span>{" "}
              {lastWinners.chars.map((c, i) => (
                <span key={c.id}>
                  {i > 0 && " and "}
                  <CharacterName c={c} scale={0.8} maxPx={22} />
                </span>
              ))}{" "}
              <span className="muted">
                with {lastWinners.votes} {lastWinners.votes === 1 ? "vote" : "votes"}
                {lastWinners.chars.length > 1 && " each"}
              </span>
            </p>
          )}
        </section>
      )}

      <div className={question ? "home-columns" : "home-columns first"}>
        <section>
          <h2>How your characters stand</h2>
          {windows.length === 0 ? (
            <p className="home-lead">
              You have no active character in a sect right now. <Link href="/me">Create one</Link> and their window lights up here as
              others write about them.
            </p>
          ) : (
            <p className="home-lead">
              {opinions === 0 ? (
                "Nobody has written about them this month yet."
              ) : (
                <>
                  {opinions === 1 ? "One opinion" : `${opinions} opinions`} about them this month
                  {top && (
                    <>
                      , most often <strong>{typeById.get(top[0])!.name}</strong> ({top[1]})
                    </>
                  )}
                  .{oneSided > 0 && ` ${oneSided === 1 ? "One person is" : `${oneSided} people are`} fonder of yours than yours are of them.`}
                  {unloved > 0 && ` The other way around: ${unloved}.`}
                </>
              )}{" "}
              <span className="muted">In each window the outer panes are what others think, the inner ones what your character thinks back.</span>
            </p>
          )}
          <div className={windows.length === 1 ? "windows single" : "windows"}>
            {windows.map(({ c, sect, playing, petals, stats: s }) => {
              const href = `/s/${sect.slug}/c/${c.id}`;
              return (
                <article key={`${c.id}|${sect.id}`}>
                  <header>
                    <Link prefetch={false} href={href} className="window-name">
                      <CharacterName c={c} scale={1.25} maxPx={40} />
                    </Link>
                    <Link prefetch={false} href={`/s/${sect.slug}`} className="window-sect" style={{ color: mixHex(sect.accent, "#ffffff", 0.45) }}>
                      {sect.name}
                    </Link>
                  </header>
                  <RoseWindow
                    who={c.name}
                    petals={petals}
                    types={types}
                    href={playing ? href : null}
                    summary={!playing || !s ? `Not playing in ${monthLabel(key)}.` : standing(petals.length, petals.filter((p) => p.theirs).length, s.got)}
                  />
                </article>
              );
            })}
          </div>
          {adminSects.length > 0 && (
            <p className="muted">
              As an admin you can also open{" "}
              {adminSects.map((s, i) => (
                <span key={s.id}>
                  {i > 0 && (i === adminSects.length - 1 ? " and " : ", ")}
                  <Link prefetch={false} href={`/s/${s.slug}`} style={{ color: mixHex(s.accent, "#ffffff", 0.45) }}>
                    {s.name}
                  </Link>
                </span>
              ))}
              .
            </p>
          )}
          {gone.length > 0 && (
            <p className="muted">
              No longer played:{" "}
              {gone.map((c, i) => (
                <span key={c.id}>
                  {i > 0 && ", "}
                  <CharacterName c={c} scale={0.75} maxPx={20} />
                </span>
              ))}
            </p>
          )}
        </section>

        <section className="home-news">
          <h2>What others wrote</h2>
          {notices.length === 0 && <p className="muted">Nothing in the last 60 days.</p>}
          <ul>
            {notices.map((n) => (
              <li key={n.id} className={n.readAt ? "read" : undefined}>
                <NewsItem n={n} typeById={typeById} />
                <div className="small muted">
                  {!n.readAt && "New, "}
                  <LocalTime iso={n.updatedAt.toISOString()} />
                </div>
              </li>
            ))}
          </ul>
          {notices.length > 0 && <Link href="/updates">All updates, with what they said before</Link>}
        </section>
      </div>
    </main>
  );
}

type News = {
  kind: string;
  from: Parameters<typeof CharacterName>[0]["c"];
  to: Parameters<typeof CharacterName>[0]["c"];
  afterText: string | null;
  afterTypeIds: string[];
  title: { title: string; monthKey: string } | null;
};

/** An update with only what is true now; the Updates page also has what it said before. */
function NewsItem({ n, typeById }: { n: News; typeById: Map<string, RelType> }) {
  const name = (c: News["from"]) => <CharacterName c={c} scale={0.8} maxPx={22} />;
  if (n.kind === "TITLE")
    return (
      <p>
        {name(n.to)} won <span className="title-name">{n.title ? titleLine(n.title.title, n.title.monthKey) : "a title"}</span>
      </p>
    );
  if (n.kind === "QUERY")
    return (
      <p>
        {name(n.to)} <span className="muted">has a question about what</span> {name(n.from)} <span className="muted">wrote</span>
      </p>
    );
  const ts = n.afterTypeIds.map((id) => typeById.get(id)).filter((t): t is RelType => !!t);
  return (
    <>
      <p>
        {name(n.from)} <span className="muted">{n.afterText === null ? "took back what they wrote about" : "on"}</span> {name(n.to)}
      </p>
      {ts.length > 0 && (
        <p className="news-types">
          {ts.map((t) => (
            <span key={t.id} className="rose-type">
              <span className="swatch" style={{ background: t.color }} /> {t.name}
            </span>
          ))}
        </p>
      )}
      {n.afterText && <p className="news-text">{n.afterText}</p>}
    </>
  );
}

function standing(others: number, wrote: number, got: { positive: number; negative: number }): string {
  if (others === 0) return "Nobody else is playing this month.";
  if (wrote === 0) return "Nobody has written about them this month yet.";
  const first = `${wrote} of ${others} have written about them.`;
  const { positive: good, negative: bad } = got;
  if (!good && !bad) return `${first} Nobody is clearly for or against them.`;
  if (!good) return `${first} ${people(bad)} can't stand them.`;
  return `${first} ${people(good)} ${good === 1 ? "likes" : "like"} them${bad ? `, ${bad} can't stand them` : ""}.`;
}

/** Everyone else in the table, sorted so that the colours run from good through mixed to bad to nothing. */
function petalsOf(
  id: string,
  chars: Awaited<ReturnType<typeof getParticipants>>,
  entries: Record<string, EntryLite>,
  typeById: Map<string, RelType>,
): Petal[] {
  const rank = (e?: EntryLite) => {
    if (!e) return 4;
    const t = toneOf(e, typeById);
    return t.pos ? (t.neg ? 1 : 0) : t.neg ? 3 : 2;
  };
  const key = (p: Petal) => `${rank(p.theirs)}${p.theirs?.typeIds[0] ?? ""}|${rank(p.yours)}${p.yours?.typeIds[0] ?? ""}`;
  return chars
    .filter((c) => c.id !== id)
    .map((c): Petal => ({
      id: c.id,
      name: {
        name: c.name, nameFont: c.nameFont, nameSize: c.nameSize, nameBold: c.nameBold, nameItalic: c.nameItalic,
        nameColor: c.nameColor, nameBg: c.nameBg, status: c.status, kind: c.kind,
      },
      theirs: entries[`${c.id}|${id}`],
      yours: entries[`${id}|${c.id}`],
    }))
    .sort((a, b) => key(a).localeCompare(key(b)));
}

/** Who got the most votes in a past month, among the characters of the tables of these sects. */
async function winners(monthKey: string, sectIds: string[]) {
  const chars = await db.character.findMany({
    where: { participations: { some: { monthKey, sectId: { in: sectIds } } } },
    select: nameSelect,
  });
  const votes = await tally(monthKey, chars.map((c) => c.id));
  const most = Math.max(0, ...Object.values(votes));
  return { votes: most, chars: most ? chars.filter((c) => votes[c.id] === most) : [] };
}
