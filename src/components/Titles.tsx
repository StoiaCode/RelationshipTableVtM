"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { setTitleHidden } from "@/app/actions";
import { titleLine } from "@/lib/titleRules";
import { toast, UNEXPECTED } from "@/lib/toast";

export type TitleItem = { id: string; title: string; monthKey: string; count: number; shared: boolean; hidden: boolean };

/** A character's titles in one sect, newest first. `manage`: the owner or an admin, who can hide them. */
export function TitleList({ titles, manage }: { titles: TitleItem[]; manage: boolean }) {
  const [pending, start] = useTransition();
  const router = useRouter();
  if (titles.length === 0) return null;
  const toggle = (t: TitleItem) =>
    start(async () => {
      try {
        const res = await setTitleHidden(t.id, !t.hidden);
        if (!res.ok) return toast.error(res.error);
        toast.ok(t.hidden ? "Shown on the page again" : "Hidden from other players");
        router.refresh();
      } catch (err) {
        console.error(err);
        toast.error(UNEXPECTED);
      }
    });

  return (
    <ul className="titles">
      {titles.map((t) => (
        <li key={t.id} className={t.hidden ? "hidden-title" : undefined}>
          <span className="title-name" title={`${t.count} times${t.shared ? ", shared with one other character" : ""}`}>
            {titleLine(t.title, t.monthKey)}
          </span>
          {t.shared && <span className="small muted"> (shared)</span>}
          {manage && (
            <>
              {t.hidden && <span className="small muted"> · hidden from other players</span>}{" "}
              <button type="button" className="small-btn" disabled={pending} onClick={() => toggle(t)}>
                {t.hidden ? "Show" : "Hide"}
              </button>
            </>
          )}
        </li>
      ))}
    </ul>
  );
}
