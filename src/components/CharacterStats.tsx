import Link from "next/link";
import type { CharLite } from "@/lib/data";
import type { CharacterStats as Stats, Place } from "@/lib/stats";
import { CharacterName } from "./CharacterName";

const ordinal = (n: number) => {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
};

function placeText(p: Place, what: string) {
  if (!p) return null;
  // "the most loved of 12", "joint most loved of 12", "3rd most loved of 12", "joint 3rd most loved of 12"
  const prefix = p.place === 1 ? (p.shared ? "joint" : "the") : `${p.shared ? "joint " : ""}${ordinal(p.place)}`;
  return `${prefix} ${what} of ${p.of}`;
}

function Tile({ n, label, place, kind }: { n: number; label: string; place: string | null; kind: "pos" | "neg" }) {
  return (
    <div className={`stat-tile ${kind}`}>
      <div className="stat-n">{n}</div>
      <div className="stat-label">{label}</div>
      <div className="small muted">{place ?? " "}</div>
    </div>
  );
}

function TypeChips({ rows }: { rows: Stats["gotByType"] }) {
  if (rows.length === 0) return <p className="muted small">Nothing yet.</p>;
  return (
    <div className="chips">
      {rows.map(({ type, count }) => (
        <span key={type.id} className="chip static" style={{ background: type.color, color: type.textColor }}>
          {type.name} <strong>{count}</strong>
        </span>
      ))}
    </div>
  );
}

/**
 * A character's own numbers in one sect's table for one month, shown only to their player on the
 * character page. Counted like the sect's Stats page.
 */
export function CharacterStats({
  stats,
  chars,
  base,
  monthKey,
}: {
  stats: Stats;
  chars: CharLite[];
  base: string;
  monthKey: string;
}) {
  const byId = new Map(chars.map((c) => [c.id, c]));
  const people = (n: number) => (n === 1 ? "1 character" : `${n} characters`);
  const names = (ids: string[]) =>
    ids.map((id, i) => {
      const c = byId.get(id);
      return (
        <span key={id}>
          {i > 0 && ", "}
          {c ? (
            <Link prefetch={false} href={`${base}/c/${id}?m=${monthKey}`}>
              <CharacterName c={c} scale={0.7} maxPx={18} />
            </Link>
          ) : (
            "?"
          )}
        </span>
      );
    });
  const { got, gave, places, mutual } = stats;
  const pairs = [
    { label: "Both ways positive", ids: mutual.bothPositive },
    { label: "Both ways negative", ids: mutual.bothNegative },
    { label: "You feel positive, they feel negative", ids: mutual.youLikeTheyDont },
    { label: "They feel positive, you feel negative", ids: mutual.theyLikeYouDont },
  ].filter((p) => p.ids.length > 0);

  return (
    <details className="card style-box char-stats" open>
      <summary>Your numbers (only you see this)</summary>
      <div className="stack" style={{ marginTop: ".75rem" }}>
        <div className="stat-tiles">
          <Tile n={got.positive} kind="pos" label={`Loved by ${people(got.positive)}`} place={placeText(places.loved, "most loved")} />
          <Tile n={got.negative} kind="neg" label={`Hated by ${people(got.negative)}`} place={placeText(places.hated, "most hated")} />
          <Tile n={gave.positive} kind="pos" label={`You love ${people(gave.positive)}`} place={placeText(places.loving, "most loving")} />
          <Tile n={gave.negative} kind="neg" label={`You hate ${people(gave.negative)}`} place={placeText(places.hater, "biggest hater")} />
        </div>

        <div className="grid-2">
          <div>
            <h3>How others see you</h3>
            <TypeChips rows={stats.gotByType} />
          </div>
          <div>
            <h3>How you see others</h3>
            <TypeChips rows={stats.gaveByType} />
          </div>
        </div>

        {pairs.length > 0 && (
          <div>
            <h3>Both sides</h3>
            <table className="plain both-sides">
              <tbody>
                {pairs.map((p) => (
                  <tr key={p.label}>
                    <th style={{ width: "18rem" }}>{p.label}</th>
                    <td>{names(p.ids)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <p className="small muted" style={{ margin: 0 }}>
          This month, in this sect&apos;s table. &quot;Loved&quot; and &quot;hated&quot; mean any positive or negative relationship type
          (the admins decide which are which); a cell with both counts as both. Cells with only text aren&apos;t counted.
        </p>
      </div>
    </details>
  );
}
