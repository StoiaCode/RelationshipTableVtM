"use client";

import { useLayoutEffect, useMemo, useRef, useState, useTransition } from "react";
import { answerQuestion } from "@/app/actions";
import { normSearch } from "@/lib/search";
import { toast, UNEXPECTED } from "@/lib/toast";
import { nameCss, type NameStyle } from "./CharacterName";

export type WallName = NameStyle & { id: string; alias?: string; own: boolean };

const SEARCH_FROM = 18; // fewer names than this are found faster by eye
const BASE_PX = 21;

/**
 * The question of the month's answers: every character's name in its own lettering, and you answer by
 * picking one. Once answered, the names move into order and grow with their votes.
 */
export function NameWall({
  monthKey,
  names,
  initialPick,
  initialVotes,
}: {
  monthKey: string;
  names: WallName[];
  initialPick: string | null;
  /** null until this account has answered */
  initialVotes: Record<string, number> | null;
}) {
  const [pick, setPick] = useState(initialPick);
  const [votes, setVotes] = useState(initialVotes);
  const [q, setQ] = useState("");
  const [pending, start] = useTransition();
  const wall = useRef<HTMLUListElement>(null);
  const before = useRef<Map<string, DOMRect> | null>(null);

  const shown = useMemo(() => {
    if (!votes) return names.filter((n) => !n.own);
    // your own characters can't be picked, but you see how many votes they got, none included
    return names
      .map((n, i) => ({ n, i }))
      .sort((a, b) => (votes[b.n.id] ?? 0) - (votes[a.n.id] ?? 0) || a.i - b.i)
      .map(({ n }) => n);
  }, [names, votes]);
  const most = votes ? Math.max(1, ...Object.values(votes)) : 1;
  const total = votes ? Object.values(votes).reduce((a, b) => a + b, 0) : 0;

  const answer = (id: string) => {
    if (pending || id === pick) return;
    start(async () => {
      try {
        const res = await answerQuestion(monthKey, id);
        if (!res.ok) return toast.error(res.error);
        // where every name is now, so each can travel from there to its new place
        before.current = new Map([...(wall.current?.children ?? [])].map((el) => [(el as HTMLElement).dataset.id!, el.getBoundingClientRect()]));
        setQ("");
        setPick(id);
        setVotes(res.votes);
      } catch (err) {
        console.error(err);
        toast.error(UNEXPECTED);
      }
    });
  };

  useLayoutEffect(() => {
    const from = before.current;
    before.current = null;
    if (!from || !wall.current || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    for (const el of wall.current.children as HTMLCollectionOf<HTMLElement>) {
      const a = from.get(el.dataset.id!);
      const b = el.getBoundingClientRect();
      if (!a || !b.height) continue;
      el.animate(
        [
          { transformOrigin: "0 0", transform: `translate(${a.left - b.left}px, ${a.top - b.top}px) scale(${a.height / b.height})` },
          { transformOrigin: "0 0", transform: "none" },
        ],
        { duration: 750, easing: "cubic-bezier(.2,.8,.2,1)" },
      );
    }
  }, [votes, pick]);

  const needle = normSearch(q);
  return (
    <div className={votes ? "wall-box answered" : "wall-box"}>
      {!votes && names.some((n) => n.own) && (
        <p className="small muted">Your own characters can&apos;t be picked; you&apos;ll see their votes once you&apos;ve answered.</p>
      )}
      {names.length >= SEARCH_FROM && (
        <input type="search" className="wall-search" placeholder="Find a name" aria-label="Find a name" value={q} onChange={(e) => setQ(e.target.value)} />
      )}
      <ul className="wall" ref={wall} aria-busy={pending}>
        {shown.map((n) => {
          const count = votes?.[n.id] ?? 0;
          const size = !votes ? BASE_PX : count ? Math.round(BASE_PX + 27 * Math.pow(count / most, 0.8)) : 16;
          const off = needle && !normSearch(`${n.name} ${n.alias ?? ""}`).includes(needle);
          return (
            <li key={n.id} data-id={n.id} className={off ? "off" : votes && !count ? "none" : undefined}>
              <button
                type="button"
                className={n.id === pick ? "picked" : undefined}
                aria-pressed={n.id === pick}
                disabled={n.own}
                title={n.own ? "Your own character" : undefined}
                onClick={() => answer(n.id)}
              >
                <span className="cname" style={{ ...nameCss(n), fontSize: `${size}px` }}>
                  {n.name}
                </span>
                {n.id === pick && (
                  <svg className="wall-stroke" viewBox="0 0 100 8" preserveAspectRatio="none" aria-hidden="true">
                    <path d="M1 5C18 2 33 6.500 52 4S86 2.500 99 4.500" pathLength="1" />
                  </svg>
                )}
              </button>
              {count > 0 && <span className="wall-count" title={count === 1 ? "1 vote" : `${count} votes`}>{count}</span>}
            </li>
          );
        })}
      </ul>
      {votes && (
        <p className="small muted" role="status">
          {total === 1 ? "1 vote so far, yours." : `${total} votes so far.`} Pick another name to change yours.
        </p>
      )}
    </div>
  );
}
