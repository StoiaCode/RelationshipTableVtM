import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { monthLabel, resolveMonth } from "@/lib/months";
import { getEntries, getFactionEntries, getParticipants, getRelationTypes, listMonthKeys, type CharLite, type EntryLite } from "@/lib/data";
import { allSects } from "@/lib/sects";
import { crossMonth } from "@/lib/cross";
import { currentSectIds, isCurrentIn } from "@/lib/perms";
import { crossSectPairs, filledCells, sectStats, sectViewStats, type Ranked, type ToneTotals } from "@/lib/stats";
import { MonthPicker } from "@/components/MonthPicker";
import { CollapsibleSect } from "@/components/ListSearch";
import { MoodBar, pct, RankList, times, Who } from "@/components/StatsParts";

export const metadata = { title: "All sects in numbers" };

/** How many months the "over the months" table goes back. */
const TREND_MONTHS = 12;

/**
 * Every sect's numbers side by side, for admins of everything: the relations tables, the sect views
 * (what each sect thinks of the others) and the cross-sect opinions, including hidden ones.
 */
export default async function AllStatsPage({ searchParams }: { searchParams: Promise<{ m?: string }> }) {
  await requireAdmin();
  const monthKey = await resolveMonth(db, (await searchParams).m);
  const [months, types, sects, x] = await Promise.all([listMonthKeys(), getRelationTypes(), allSects(), crossMonth(monthKey)]);
  const labels = Object.fromEntries(months.map((m) => [m, monthLabel(m)]));
  const sectIds = sects.map((s) => s.id);
  const sectName = new Map(sects.map((s) => [s.id, s.name]));

  const perSect = await Promise.all(
    sects.map(async (s) => {
      const [chars, entries, fEntries] = await Promise.all([
        getParticipants(monthKey, s.id),
        getEntries(monthKey, s.id),
        getFactionEntries(monthKey, s.id),
      ]);
      const playing = new Set(chars.map((c) => c.id));
      return {
        s,
        base: `/s/${s.slug}`,
        chars,
        charById: new Map(chars.map((c) => [c.id, c])),
        stats: sectStats(entries, types, playing),
        views: sectViewStats(fEntries, types, sectIds, playing),
        cells: filledCells(entries, playing),
      };
    }),
  );

  // cross-sect: every opinion that shows in the tables, hidden ones included
  const pairs = crossSectPairs(x.shown, (id) => currentSectIds(x.byId.get(id)!), types);
  const crossBySect = sects.map((s) => ({
    s,
    open: x.open.filter((c) => isCurrentIn(c, s.id)).length,
    active: x.open.filter((c) => x.active.has(c.id) && isCurrentIn(c, s.id)).length,
  }));
  const crossTotal = x.shown.length;
  const crossHidden = x.shown.filter((e) => !e.revealed).length;

  const trendMonths = months.filter((m) => m <= monthKey).slice(0, TREND_MONTHS).reverse();
  const trend = await moodsOverTime(trendMonths, sectIds, types);

  const top = (r: Ranked) => r.filter((x) => x.rank === 1);

  return (
    <main className="wide">
      <div className="row" style={{ marginBottom: ".75rem" }}>
        <h1 style={{ margin: 0 }}>All sects in numbers — {monthLabel(monthKey)}</h1>
        <MonthPicker months={months} value={monthKey} labels={labels} />
        <span className="spacer" />
        <Link href="/admin" className="small">
          ← Admin
        </Link>
      </div>
      <p className="small muted">
        Only admins of everything see this page. The numbers count what the characters playing that month wrote, the same way as
        each sect&apos;s Stats page.
      </p>

      <h2>Sects side by side</h2>
      <div className="table-scroll">
        <table className="plain all-stats">
          <thead>
            <tr>
              <th>Sect</th>
              <th>Playing</th>
              <th title="Cells with anything in them, of all possible ones (everyone about everyone else)">Table filled</th>
              <th>Mood</th>
              <th>Most loved</th>
              <th>Most hated</th>
              <th>Likes most</th>
              <th>Dislikes most</th>
            </tr>
          </thead>
          <tbody>
            {perSect.map(({ s, base, chars, charById, stats, views, cells }) => (
              <tr key={s.id}>
                <td className="sect-name">
                  <Link href={`${base}/stats?m=${monthKey}`}>{s.name}</Link>
                </td>
                <td>{chars.length}</td>
                <td>
                  {cells.possible ? `${pct(cells.filled, cells.possible)}\u00a0%` : "–"}
                  <div className="small muted">
                    {cells.filled} of {cells.possible}
                  </div>
                </td>
                <td style={{ minWidth: 180 }}>
                  {stats.mood.total ? <MoodLine mood={stats.mood} /> : <span className="muted">–</span>}
                </td>
                <td>
                  <Names ranked={top(stats.mostLoved)} charById={charById} base={base} />
                </td>
                <td>
                  <Names ranked={top(stats.mostHated)} charById={charById} base={base} />
                </td>
                <td>{views.friendliest.map((id) => sectName.get(id)).join(", ") || <span className="muted">–</span>}</td>
                <td>{views.mostHated.map((id) => sectName.get(id)).join(", ") || <span className="muted">–</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h2>How the sects see each other</h2>
      <p className="small muted">
        From the Sect views pages: what the playing members of each sect (rows) marked about each sect (columns). Green is more positive
        than negative, red the other way round; the diagonal is a sect about itself.
      </p>
      <ToneMatrix
        sects={sects}
        corner="Members of ↓ about →"
        cell={(from, to) => {
          const r = perSect.find((p) => p.s.id === from)!.views.rows.find((v) => v.id === to);
          return r && { positive: r.positive, negative: r.negative, neutral: r.neutral };
        }}
      />

      <h2>Cross-sect opinions</h2>
      <p className="small muted">
        What characters of one sect (rows) wrote about characters of another (columns), counting every opinion that shows in the
        cross-sect tables, hidden ones included. A ghoul or mortal around two sects counts for both. Not part of the sects&apos; own
        Stats pages.
      </p>
      {crossTotal === 0 ? (
        <p className="muted">No cross-sect opinions in {monthLabel(monthKey)}.</p>
      ) : (
        <>
          <ToneMatrix
            sects={sects}
            corner="Characters of ↓ about →"
            cell={(from, to) => {
              const p = pairs.get(`${from}|${to}`);
              return p && { positive: p.positive, negative: p.negative, neutral: p.neutral, count: p.opinions, hidden: p.hidden };
            }}
          />
          <p className="small">
            {crossTotal} opinion{crossTotal === 1 ? "" : "s"}, {crossHidden} not revealed.
          </p>
        </>
      )}
      <table className="plain all-stats" style={{ maxWidth: 640 }}>
        <thead>
          <tr>
            <th>Sect</th>
            <th title="Opted in and playing this month">Taking part</th>
            <th title="Have written at least one cross-sect opinion, so they are in the tables">In the tables</th>
          </tr>
        </thead>
        <tbody>
          {crossBySect.map(({ s, open, active }) => (
            <tr key={s.id}>
              <td className="sect-name">{s.name}</td>
              <td>{open}</td>
              <td>{active}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <h2>Mood over the months</h2>
      <p className="small muted">Each sect&apos;s relations table: positive and negative relations as a share of those with a colour.</p>
      <div className="table-scroll">
        <table className="plain all-stats trend">
          <thead>
            <tr>
              <th>Sect</th>
              {trendMonths.map((m) => (
                <th key={m}>
                  <Link href={`/admin/stats?m=${m}`}>{monthLabel(m)}</Link>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sects.map((s) => (
              <tr key={s.id}>
                <td className="sect-name">{s.name}</td>
                {trendMonths.map((m) => {
                  const mood = trend.get(`${m}|${s.id}`);
                  return (
                    <td key={m}>
                      {mood && mood.total ? (
                        <>
                          <MoodBar mood={mood} legend={false} />
                          <div className="small">
                            <span className="pos-text">{pct(mood.positive, mood.total)}&nbsp;%</span> ·{" "}
                            <span className="neg-text">{pct(mood.negative, mood.total)}&nbsp;%</span>{" "}
                            <span className="muted">of {mood.total}</span>
                          </div>
                        </>
                      ) : (
                        <span className="muted">–</span>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h2>Each sect in detail</h2>
      {perSect.map(({ s, base, charById, stats }) => (
        <CollapsibleSect key={s.id} storageKey={`all-stats-${s.id}`} title={s.name} texts={[]}>
          {stats.mood.total === 0 ? (
            <p className="muted">No relations with a colour in this table this month.</p>
          ) : (
            <>
              <div className="card stack">
                <MoodBar mood={stats.mood} />
              </div>
              <div className="grid-3 awards" style={{ marginTop: "1rem" }}>
                {(
                  [
                    ["Most loved", stats.mostLoved],
                    ["Most hated", stats.mostHated],
                    ["Most loving", stats.mostLoving],
                    ["Biggest hater", stats.biggestHater],
                  ] as const
                ).map(([title, ranked]) => (
                  <div className="card" key={title}>
                    <h3>{title}</h3>
                    <RankList ranked={ranked} charById={charById} base={base} unit={times} />
                  </div>
                ))}
                {stats.byType.map(({ type, ranked, total }) => (
                  <div key={type.id} className="card">
                    <div className="row" style={{ marginBottom: ".4rem" }}>
                      <span className="chip static" style={{ background: type.color, color: type.textColor }}>
                        {type.name}
                      </span>
                      <span className="small muted">{total}× in the table</span>
                    </div>
                    <RankList ranked={ranked} charById={charById} base={base} unit={(n) => `${n}×`} />
                  </div>
                ))}
              </div>
            </>
          )}
        </CollapsibleSect>
      ))}
    </main>
  );
}

/** Each sect's mood per month, keyed "month|sect". */
async function moodsOverTime(monthKeys: string[], sectIds: string[], types: Awaited<ReturnType<typeof getRelationTypes>>) {
  const [entries, parts] = await Promise.all([
    db.entry.findMany({
      where: { monthKey: { in: monthKeys } },
      select: { monthKey: true, sectId: true, fromId: true, toId: true, text: true, legacyColor: true, types: { select: { typeId: true } } },
    }),
    db.participation.findMany({ where: { monthKey: { in: monthKeys } }, select: { monthKey: true, sectId: true, characterId: true } }),
  ]);
  const byTable = new Map<string, Record<string, EntryLite>>();
  for (const e of entries) {
    const key = `${e.monthKey}|${e.sectId}`;
    if (!byTable.has(key)) byTable.set(key, {});
    byTable.get(key)![`${e.fromId}|${e.toId}`] = { text: e.text, typeIds: e.types.map((t) => t.typeId), legacyColor: e.legacyColor };
  }
  const playing = new Map<string, Set<string>>();
  for (const p of parts) {
    const key = `${p.monthKey}|${p.sectId}`;
    if (!playing.has(key)) playing.set(key, new Set());
    playing.get(key)!.add(p.characterId);
  }
  const out = new Map<string, ToneTotals>();
  for (const m of monthKeys)
    for (const s of sectIds) {
      const key = `${m}|${s}`;
      out.set(key, sectStats(byTable.get(key) ?? {}, types, playing.get(key) ?? new Set()).mood);
    }
  return out;
}

function MoodLine({ mood }: { mood: ToneTotals }) {
  return (
    <>
      <MoodBar mood={mood} legend={false} />
      <div className="small">
        <span className="pos-text">{pct(mood.positive, mood.total)}&nbsp;% positive</span> ·{" "}
        <span className="neg-text">{pct(mood.negative, mood.total)}&nbsp;% negative</span> <span className="muted">of {mood.total}</span>
      </div>
    </>
  );
}

function Names({ ranked, charById, base }: { ranked: Ranked; charById: Map<string, CharLite>; base: string }) {
  if (ranked.length === 0) return <span className="muted">–</span>;
  return (
    <div className="stack" style={{ gap: ".15rem" }}>
      {ranked.map((r) => {
        const c = charById.get(r.id);
        return c ? (
          <span key={r.id} className="row" style={{ gap: ".35rem" }}>
            <Who c={c} base={base} />
            <span className="small muted">{r.count}</span>
          </span>
        ) : null;
      })}
    </div>
  );
}

type ToneCellData = { positive: number; negative: number; neutral: number; count?: number; hidden?: number };

/** Sects against sects; each cell coloured by how positive it is overall. */
function ToneMatrix({
  sects,
  corner,
  cell,
}: {
  sects: { id: string; name: string }[];
  corner: string;
  cell: (from: string, to: string) => ToneCellData | undefined;
}) {
  return (
    <div className="table-scroll">
      <table className="plain tone-matrix">
        <thead>
          <tr>
            <th className="small muted">{corner}</th>
            {sects.map((s) => (
              <th key={s.id} className="sect-name">
                {s.name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {sects.map((from) => (
            <tr key={from.id}>
              <th className="sect-name">{from.name}</th>
              {sects.map((to) => {
                const d = cell(from.id, to.id);
                const n = d ? d.positive + d.negative + d.neutral : 0;
                const net = n ? (d!.positive - d!.negative) / n : 0;
                const bg =
                  net > 0 ? `rgba(79,157,105,${0.15 + 0.55 * net})` : net < 0 ? `rgba(184,52,76,${0.15 + 0.55 * -net})` : undefined;
                return (
                  <td key={to.id} className={from.id === to.id ? "self" : undefined} style={{ background: bg }}>
                    {!d || (n === 0 && !d.count) ? (
                      <span className="muted">–</span>
                    ) : (
                      <>
                        {n > 0 && (
                          <>
                            <span title="positive">+{d.positive}</span> <span title="negative">−{d.negative}</span>{" "}
                            <span className="muted" title="only neutral">
                              ·{d.neutral}
                            </span>
                          </>
                        )}
                        {d.count !== undefined && (
                          <div className="small muted">
                            {d.count} opinion{d.count === 1 ? "" : "s"}
                            {n < d.count && `, ${d.count - n} text only`}
                            {d.hidden ? `, ${d.hidden} hidden` : ""}
                          </div>
                        )}
                      </>
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
