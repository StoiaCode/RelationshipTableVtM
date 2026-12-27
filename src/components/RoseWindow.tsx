"use client";

import Link from "next/link";
import { useId, useState } from "react";
import type { EntryLite, RelType } from "@/lib/data";
import { CharacterName, type NameStyle } from "./CharacterName";

/** Someone in the same table: what they think of the character, and what the character thinks of them. */
export type Petal = { id: string; name: NameStyle; theirs?: EntryLite; yours?: EntryLite };

const TEXT_ONLY = "#7d7280"; // an opinion without a relationship type
const MIN_SLOTS = 12; // a small table still makes a round window; the spare panes stay dark

const at = (r: number, a: number) => `${(r * Math.sin(a)).toFixed(2)} ${(-r * Math.cos(a)).toFixed(2)}`;

/** A pane with a pointed gothic arch at its outer end. */
function outerPane(a0: number, a1: number) {
  const m = (a0 + a1) / 2;
  return `M${at(100, a0)}L${at(158, a0)}Q${at(181, a0 + (m - a0) * 0.25)} ${at(192, m)}Q${at(181, a1 - (a1 - m) * 0.25)} ${at(158, a1)}L${at(100, a1)}A100 100 0 0 0 ${at(100, a0)}Z`;
}
const innerPane = (a0: number, a1: number) =>
  `M${at(60, a0)}L${at(93, a0)}A93 93 0 0 1 ${at(93, a1)}L${at(60, a1)}A60 60 0 0 0 ${at(60, a0)}Z`;

const colours = (e: EntryLite, typeById: Map<string, RelType>) => {
  const own = e.typeIds.map((id) => typeById.get(id)?.color).filter((c): c is string => !!c);
  return own.length ? own : [e.legacyColor ?? TEXT_ONLY];
};
/** Black and navy panes would vanish on the dark page: they get a light edge. */
const isDark = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b < 55;
};

/**
 * A character's month as a rose window: one pane per other character in the table. The outer ring is what
 * they think of the character, the inner ring what the character thinks of them, in the relationship colours.
 */
export function RoseWindow({
  who,
  petals,
  types,
  href,
  summary,
}: {
  who: string;
  petals: Petal[];
  types: RelType[];
  /** the character's page; null shows an unlit window */
  href: string | null;
  summary: string;
}) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const typeById = new Map(types.map((t) => [t.id, t]));
  const [hover, setHover] = useState<string | null>(null);
  const [pinned, setPinned] = useState<string | null>(null);
  const sel = petals.find((p) => p.id === (hover ?? pinned));

  const slots = Math.max(MIN_SLOTS, petals.length);
  const step = (2 * Math.PI) / slots;
  // more than one type on a pane: bands of colour from the inside out, like the stripes in the tables
  const bands = new Map<string, { id: string; stops: string[]; r0: number; r1: number }>();
  const fill = (e: EntryLite, r0: number, r1: number) => {
    const cs = colours(e, typeById);
    if (cs.length === 1) return cs[0];
    const key = `${r0}|${cs.join()}`;
    if (!bands.has(key)) bands.set(key, { id: `${uid}b${bands.size}`, stops: cs, r0, r1 });
    return `url(#${bands.get(key)!.id})`;
  };
  const pane = (d: string, e: EntryLite | undefined, r0: number, r1: number) =>
    e ? (
      <path d={d} fill={fill(e, r0, r1)} className={colours(e, typeById).some(isDark) ? "glass dark" : "glass"} />
    ) : (
      <path d={d} className="glass unlit" />
    );

  const panes = Array.from({ length: slots }, (_, i) => {
    const p = petals[i];
    const a0 = i * step + 0.008;
    const a1 = (i + 1) * step - 0.008;
    return (
      <g
        key={p?.id ?? i}
        className={p && sel?.id === p.id ? "pane on" : "pane"}
        style={{ animationDelay: `${Math.round((i / slots) * 900)}ms` }}
        onPointerEnter={p && ((e) => e.pointerType === "mouse" && setHover(p.id))}
        onClick={p && (() => setPinned((x) => (x === p.id ? null : p.id)))}
      >
        {pane(outerPane(a0, a1), p?.theirs, 100, 192)}
        {pane(innerPane(a0, a1), p?.yours, 60, 93)}
      </g>
    );
  });
  const count = petals.filter((p) => p.theirs).length;

  return (
    <div className="rose">
      <svg
        viewBox="-200 -200 400 400"
        role="img"
        aria-label={`${who}: ${summary}`}
        className={sel ? "looking" : undefined}
        onPointerLeave={() => setHover(null)}
      >
        <defs>
          <radialGradient id={`${uid}shade`} gradientUnits="userSpaceOnUse" cx="0" cy="0" r="198">
            <stop offset=".5" stopColor="#0e0c0f" stopOpacity="0" />
            <stop offset="1" stopColor="#0e0c0f" stopOpacity=".55" />
          </radialGradient>
          {[...bands.values()].map((b) => (
            <radialGradient key={b.id} id={b.id} gradientUnits="userSpaceOnUse" cx="0" cy="0" r={b.r1}>
              {b.stops.flatMap((c, i) => {
                const pos = (k: number) => (b.r0 + ((b.r1 - b.r0) * k) / b.stops.length) / b.r1;
                return [<stop key={`${i}a`} offset={pos(i)} stopColor={c} />, <stop key={`${i}b`} offset={pos(i + 1)} stopColor={c} />];
              })}
            </radialGradient>
          ))}
        </defs>
        <circle r="198" className="stone" />
        {panes}
        <circle r="198" fill={`url(#${uid}shade)`} pointerEvents="none" />
        <circle r="53" className="hub" />
        <text className="rose-count" y="13" textAnchor="middle">
          {count}
        </text>
      </svg>
      <div className="rose-caption">
        {sel ? (
          <div key={sel.id} className="rose-who">
            <CharacterName c={sel.name} scale={0.9} maxPx={26} />
            <Opinion label={`thinks of ${who}`} e={sel.theirs} typeById={typeById} />
            <Opinion label={`${who} thinks of them`} e={sel.yours} typeById={typeById} />
            {href && pinned === sel.id && sel.theirs && <Link prefetch={false} href={`${href}#from-${sel.id}`}>Read it on {who}&apos;s page</Link>}
          </div>
        ) : (
          <p className="muted">{summary}</p>
        )}
      </div>
    </div>
  );
}

function Opinion({ label, e, typeById }: { label: string; e?: EntryLite; typeById: Map<string, RelType> }) {
  const ts = e?.typeIds.map((id) => typeById.get(id)).filter((t): t is RelType => !!t) ?? [];
  return (
    <div className="rose-opinion">
      <span className="muted">{label}:</span>{" "}
      {!e && <span className="muted">nothing yet</span>}
      {ts.map((t) => (
        <span key={t.id} className="rose-type">
          <span className="swatch" style={{ background: t.color }} /> {t.name}
        </span>
      ))}
      {e?.text && <span className="rose-text">{e.text}</span>}
    </div>
  );
}
