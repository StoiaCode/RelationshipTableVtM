"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Several views of a page, one shown at a time (the last one picked is remembered in this browser).
 * A link straight to something inside a view opens that view.
 */
export function ViewTabs({
  storageKey,
  tabs,
  children,
}: {
  storageKey: string;
  tabs: { label: React.ReactNode; count?: number }[];
  /** one panel per tab, in the same order */
  children: React.ReactNode[];
}) {
  const [active, setActive] = useState(0);
  const panels = useRef<(HTMLDivElement | null)[]>([]);
  useEffect(() => {
    let hash = location.hash.slice(1);
    try {
      hash = decodeURIComponent(hash);
    } catch {} // a malformed link: look for it as it is
    const target = hash ? document.getElementById(hash) : null;
    const linked = target ? panels.current.findIndex((p) => p?.contains(target)) : -1;
    if (linked >= 0) {
      setActive(linked);
      requestAnimationFrame(() => target!.scrollIntoView());
      return;
    }
    const saved = Number(localStorage.getItem(`tab:${storageKey}`));
    if (saved > 0 && saved < tabs.length) setActive(saved);
  }, [storageKey, tabs.length]);
  const pick = (i: number) => {
    setActive(i);
    localStorage.setItem(`tab:${storageKey}`, String(i));
  };
  return (
    <>
      <div className="view-tabs" role="tablist">
        {tabs.map((t, i) => (
          <button
            key={i}
            type="button"
            role="tab"
            aria-selected={i === active}
            className={`view-tab${i === active ? " active" : ""}`}
            onClick={() => pick(i)}
          >
            {t.label}
            {t.count !== undefined && <span className="view-tab-count">{t.count}</span>}
          </button>
        ))}
      </div>
      {children.map((c, i) => (
        <div key={i} role="tabpanel" hidden={i !== active} ref={(el) => void (panels.current[i] = el)}>
          {c}
        </div>
      ))}
    </>
  );
}
