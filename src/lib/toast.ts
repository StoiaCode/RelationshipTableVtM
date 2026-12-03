"use client";

export type Toast = { id: number; kind: "ok" | "error"; text: string };

let next = 1;
const listeners = new Set<(t: Toast) => void>();

function push(kind: Toast["kind"], text: string) {
  const t = { id: next++, kind, text };
  listeners.forEach((l) => l(t));
}

/** Small notices in the corner; shown by <Toaster /> in the root layout. */
export const toast = {
  ok: (text = "Saved") => push("ok", text),
  error: (text: string) => push("error", text),
  subscribe(l: (t: Toast) => void) {
    listeners.add(l);
    return () => void listeners.delete(l);
  },
};

export const UNEXPECTED = "That didn't save: something went wrong. Try again, or reload the page.";
