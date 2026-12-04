import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { monthLabel, resolveMonth } from "@/lib/months";
import { getEntries, getFactionEntries, getParticipants, getRelationTypes, listMonthKeys } from "@/lib/data";
import { allSects, requireSect } from "@/lib/sects";
import { sectStats, sectViewStats, type Ranked } from "@/lib/stats";
import { MonthPicker } from "@/components/MonthPicker";
import { Bar, MoodBar, RankList, times } from "@/components/StatsParts";

/** Numbers about one sect's relations table and its sect views, for one month. */
export default async function StatsPage({
  params,
  searchParams,
}: {
  params: Promise<{ sect: string }>;
  searchParams: Promise<{ m?: string }>;
}) {
  const user = await requireUser();
  const sect = await requireSect(user, (await params).sect);
  const base = `/s/${sect.slug}`;
  const monthKey = await resolveMonth(db, (await searchParams).m);
  const [months, chars, entries, factionEntries, types, sects] = await Promise.all([
    listMonthKeys(),
    getParticipants(monthKey, sect.id),
    getEntries(monthKey, sect.id),
    getFactionEntries(monthKey, sect.id),
    getRelationTypes(),
    allSects(),
  ]);
  const labels = Object.fromEntries(months.map((m) => [m, monthLabel(m)]));
  const playing = new Set(chars.map((c) => c.id));
  const charById = new Map(chars.map((c) => [c.id, c]));
  const stats = sectStats(entries, types, playing);
  const views = sectViewStats(factionEntries, types, sects.map((s) => s.id), playing);
  const sectById = new Map(sects.map((s) => [s.id, s]));
  const { mood } = stats;
  const viewsCounted = views.rows.some((r) => r.positive + r.negative + r.neutral > 0);
  const maxView = Math.max(1, ...views.rows.map((r) => Math.max(r.positive, r.negative)));

  const list = (ranked: Ranked, unit: (n: number) => string) => <RankList ranked={ranked} charById={charById} base={base} unit={unit} />;

  return (
    <main>
      <div className="row" style={{ marginBottom: ".75rem" }}>
        <h1 style={{ margin: 0 }}>
          {sect.name} in numbers — {monthLabel(monthKey)}
        </h1>
        <MonthPicker months={months} value={monthKey} labels={labels} />
        {user.isAdmin && (
          <>
            <span className="spacer" />
            <Link href={`/admin/stats?m=${monthKey}`} className="small">
              All sects compared →
            </Link>
          </>
        )}
      </div>

      <h2>The mood</h2>
      {mood.total === 0 ? (
        <p className="muted">No relations with a colour in this table this month.</p>
      ) : (
        <div className="card stack">
          <MoodBar mood={mood} />
        </div>
      )}

      <h2>Loved and hated</h2>
      <div className="grid-3 awards">
        <div className="card">
          <h3>Most loved</h3>
          <p className="small muted">Most positive feelings from others</p>
          {list(stats.mostLoved, times)}
        </div>
        <div className="card">
          <h3>Most hated</h3>
          <p className="small muted">Most negative feelings from others</p>
          {list(stats.mostHated, times)}
        </div>
        <div className="card">
          <h3>Most loving</h3>
          <p className="small muted">Feels positive about the most others</p>
          {list(stats.mostLoving, times)}
        </div>
        <div className="card">
          <h3>Biggest hater</h3>
          <p className="small muted">Feels negative about the most others</p>
          {list(stats.biggestHater, times)}
        </div>
      </div>

      <h2>Most of each kind</h2>
      {stats.byType.length === 0 ? (
        <p className="muted">Nothing yet.</p>
      ) : (
        <div className="grid-3">
          {stats.byType.map(({ type, ranked, total }) => (
            <div key={type.id} className="card">
              <div className="row" style={{ marginBottom: ".4rem" }}>
                <span className="chip static" style={{ background: type.color, color: type.textColor }}>
                  {type.name}
                </span>
                <span className="small muted">{total}× in the table</span>
              </div>
              {list(ranked, (n) => `${n}×`)}
            </div>
          ))}
        </div>
      )}

      <h2>The sects, as {sect.name} see them</h2>
      {!viewsCounted ? (
        <p className="muted">
          Nobody has rated the sects this month. <Link href={`${base}/sects?m=${monthKey}`}>Sect views</Link>
        </p>
      ) : (
        <div className="card stack">
          <div className="row">
            {views.friendliest.length > 0 && (
              <span>
                Liked most: <strong>{views.friendliest.map((id) => sectById.get(id)?.name).join(", ")}</strong>
              </span>
            )}
            {views.mostHated.length > 0 && (
              <span>
                Hated most: <strong>{views.mostHated.map((id) => sectById.get(id)?.name).join(", ")}</strong>
              </span>
            )}
          </div>
          <table className="plain sect-views">
            <thead>
              <tr>
                <th>Sect</th>
                <th>Positive</th>
                <th>Negative</th>
                <th>Only neutral</th>
              </tr>
            </thead>
            <tbody>
              {views.rows.map((r) => (
                <tr key={r.id}>
                  <td className="sect-name">{sectById.get(r.id)?.name}</td>
                  <td>
                    <Bar n={r.positive} max={maxView} kind="pos" />
                  </td>
                  <td>
                    <Bar n={r.negative} max={maxView} kind="neg" />
                  </td>
                  <td className="muted">{r.neutral}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <p className="small muted" style={{ marginTop: "1.5rem" }}>
        Counts the characters playing in this table this month. Which relationship types count as positive or negative is
        set by the admins. A cell with a positive and a negative type counts as both. Self-descriptions, and cells with only
        text or only an old sheet colour, aren&apos;t counted.
      </p>
    </main>
  );
}
