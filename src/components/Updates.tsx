"use client";

import { useEffect, useSyncExternalStore } from "react";
import { markNoticesRead } from "@/app/actions";

/**
 * When the user's notices were last marked read, in server time. A badge rendered before that is out of
 * date (the router can show a top bar it rendered earlier); one rendered after it has the right count.
 */
let readAt = 0;
const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

/** The unread counter on the Updates tab. `at`: when the server counted. */
export function UnreadBadge({ count, at }: { count: number; at: number }) {
  const cleared = useSyncExternalStore(subscribe, () => readAt, () => 0);
  if (count <= 0 || at <= cleared) return null;
  return <span className="nav-badge">{count > 99 ? "99+" : count}</span>;
}

/**
 * Opening the Updates page marks what it shows read (the page still shows what was new on this visit).
 * Notices that arrive or change after it loaded stay unread.
 */
export function MarkRead({ ids, shownAt }: { ids: string[]; shownAt: string }) {
  const key = ids.join();
  useEffect(() => {
    if (!key) return;
    markNoticesRead(key.split(","), shownAt)
      .then((res) => {
        if (!res.ok) return;
        readAt = Math.max(readAt, res.at);
        listeners.forEach((fn) => fn());
      })
      .catch((err) => console.error(err));
  }, [key, shownAt]);
  return null;
}

/** A time in the reader's own time zone and date format. */
export function LocalTime({ iso }: { iso: string }) {
  return (
    <time dateTime={iso} suppressHydrationWarning>
      {new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}
    </time>
  );
}
