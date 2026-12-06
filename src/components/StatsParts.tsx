import Link from "next/link";
import type { CharLite } from "@/lib/data";
import type { Ranked, ToneTotals } from "@/lib/stats";
import { CharacterName } from "./CharacterName";

/** Pieces shared by the Stats pages. */

export const pct = (n: number, total: number) => (total ? Math.round((n / total) * 100) : 0);

export const times = (n: number) => (n === 1 ? "1 character" : `${n} characters`);

/** Positive, neutral and negative as one bar; with `legend` the numbers underneath. */
export function MoodBar({ mood, legend = true }: { mood: ToneTotals; legend?: boolean }) {
  const label = `${mood.positive} positive, ${mood.neutral} neutral, ${mood.negative} negative`;
  return (
    <>
      <div className="mood-bar" role="img" aria-label={label} title={legend ? undefined : label}>
        {mood.positive > 0 && <span className="pos" style={{ flexGrow: mood.positive }} />}
        {mood.neutral > 0 && <span className="neu" style={{ flexGrow: mood.neutral }} />}
        {mood.negative > 0 && <span className="neg" style={{ flexGrow: mood.negative }} />}
      </div>
      {legend && (
        <div className="row small">
          <span>
            <span className="swatch pos" /> {mood.positive} positive ({pct(mood.positive, mood.total)}&nbsp;%)
          </span>
          <span>
            <span className="swatch neu" /> {mood.neutral} only neutral ({pct(mood.neutral, mood.total)}&nbsp;%)
          </span>
          <span>
            <span className="swatch neg" /> {mood.negative} negative ({pct(mood.negative, mood.total)}&nbsp;%)
          </span>
          <span className="muted">out of {mood.total} relations</span>
        </div>
      )}
    </>
  );
}

/** A top list of characters; `base` is the sect's URL prefix for the links to their pages. */
export function RankList({
  ranked,
  charById,
  base,
  unit,
}: {
  ranked: Ranked;
  charById: Map<string, CharLite>;
  base: string;
  unit: (n: number) => string;
}) {
  if (ranked.length === 0) return <p className="muted small">Nobody yet.</p>;
  return (
    <ol className="rank">
      {ranked.map((r) => {
        const c = charById.get(r.id);
        return (
          <li key={r.id}>
            <span className="rank-no">{r.rank}</span>
            {c ? <Who c={c} base={base} /> : <span className="muted">?</span>}
            <span className="rank-count">{unit(r.count)}</span>
          </li>
        );
      })}
    </ol>
  );
}

export function Who({ c, base }: { c: CharLite; base: string }) {
  return (
    <Link prefetch={false} href={`${base}/c/${c.id}`} className="rank-who">
      <CharacterName c={c} scale={0.8} maxPx={20} />
    </Link>
  );
}

export function Bar({ n, max, kind }: { n: number; max: number; kind: "pos" | "neg" }) {
  return (
    <span className="hbar">
      {n > 0 && <span className={kind} style={{ width: `${(n / max) * 100}%` }} />}
      <span className="hbar-n">{n}</span>
    </span>
  );
}
