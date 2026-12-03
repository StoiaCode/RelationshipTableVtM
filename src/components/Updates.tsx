"use client";

import { useEffect } from "react";
import { markNoticesRead } from "@/app/actions";

/** Opening the Updates page marks everything read (the page still shows what was new on this visit). */
export function MarkRead({ unread }: { unread: number }) {
  useEffect(() => {
    if (!unread) return;
    markNoticesRead()
      .then((res) => {
        if (res.ok) document.querySelectorAll(".nav-badge").forEach((el) => el.remove());
      })
      .catch((err) => console.error(err));
  }, [unread]);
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
