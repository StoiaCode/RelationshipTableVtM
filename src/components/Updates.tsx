"use client";

import { useEffect } from "react";
import { markNoticesRead } from "@/app/actions";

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
        if (res.ok) document.querySelectorAll(".nav-badge").forEach((el) => el.remove());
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
