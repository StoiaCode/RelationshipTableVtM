"use client";

import { useEffect, useState } from "react";
import { toast, type Toast } from "@/lib/toast";

export function Toaster() {
  const [items, setItems] = useState<Toast[]>([]);
  useEffect(
    () =>
      toast.subscribe((t) => {
        setItems((cur) => [...cur.slice(-3), t]);
        // errors stay longer: they usually need reading
        setTimeout(() => setItems((cur) => cur.filter((x) => x.id !== t.id)), t.kind === "ok" ? 2500 : 8000);
      }),
    [],
  );
  const close = (id: number) => setItems((cur) => cur.filter((x) => x.id !== id));

  return (
    <div className="toasts" aria-live="polite">
      {items.map((t) => (
        <div key={t.id} className={`toast ${t.kind}`} role={t.kind === "error" ? "alert" : "status"}>
          <span>{t.kind === "ok" ? "✓" : "✕"}</span>
          <span>{t.text}</span>
          <button type="button" className="toast-x" onClick={() => close(t.id)} aria-label="Dismiss">
            ×
          </button>
        </div>
      ))}
    </div>
  );
}
