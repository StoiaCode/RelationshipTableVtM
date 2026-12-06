"use client";

import { createContext, useContext, useEffect, useId, useRef, useState } from "react";
import { normSearch as norm } from "@/lib/search";

/**
 * A search box over a server-rendered list. Rows carry `data-search` (made with searchText from lib/search);
 * rows that don't match are hidden with CSS, so the rows (and the forms in them) stay as they are.
 */
const QueryContext = createContext("");


// a CSS string can hold anything once quotes, backslashes and line breaks are escaped
const cssString = (s: string) => s.replace(/[\\"]/g, "\\$&").replace(/[\n\r\f]/g, " ");

export function SearchScope({
  placeholder,
  texts,
  children,
}: {
  placeholder: string;
  /** data-search of every row, to say when nothing matches */
  texts: string[];
  children: React.ReactNode;
}) {
  const [raw, setRaw] = useState("");
  const q = norm(raw);
  const scope = `search-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const matches = q ? texts.filter((t) => t.includes(q)).length : texts.length;
  return (
    <QueryContext.Provider value={q}>
      <div className="row list-search">
        <input type="search" value={raw} onChange={(e) => setRaw(e.target.value)} placeholder={placeholder} aria-label={placeholder} />
        {q && <span className="small muted">{matches === 0 ? "No matches" : `${matches} of ${texts.length}`}</span>}
      </div>
      {q && <style>{`.${scope} [data-search]:not([data-search*="${cssString(q)}"]) { display: none; }`}</style>}
      <div className={scope}>{children}</div>
    </QueryContext.Provider>
  );
}

/**
 * One sect's part of a list, folded open or closed (remembered in this browser). While searching it is
 * open if anything in it matches, and hidden if nothing does.
 */
export function CollapsibleSect({
  storageKey,
  title,
  texts,
  heading = "h3",
  className,
  children,
}: {
  storageKey: string;
  title: React.ReactNode;
  texts: string[];
  /** h2 for a page section, h3 (default) for a sect inside a list */
  heading?: "h2" | "h3";
  className?: string;
  children: React.ReactNode;
}) {
  const q = useContext(QueryContext);
  const Heading = heading;
  const [open, setOpen] = useState(true);
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    // a link straight to something in here (e.g. from the Updates page) opens it, without remembering that
    let hash = location.hash.slice(1);
    try {
      hash = decodeURIComponent(hash);
    } catch {} // a malformed link: look for it as it is
    const target = hash ? document.getElementById(hash) : null;
    if (target && ref.current?.contains(target)) {
      requestAnimationFrame(() => target.scrollIntoView());
      return;
    }
    const saved = localStorage.getItem(`fold:${storageKey}`);
    // on phones the notes start folded (until opened once), so what follows them fits on the screen
    if (saved === "closed" || (!saved && window.matchMedia("(max-width: 700px)").matches)) setOpen(false);
  }, [storageKey]);
  const toggle = () => {
    const next = !open;
    setOpen(next);
    localStorage.setItem(`fold:${storageKey}`, next ? "open" : "closed");
  };
  const matches = q ? texts.filter((t) => t.includes(q)).length : texts.length;
  const shown = q ? matches > 0 : open;
  return (
    <section ref={ref} className={`stack fold-sect${className ? ` ${className}` : ""}`} hidden={!!q && matches === 0} style={{ marginBottom: "1.25rem" }}>
      <Heading className="fold-head">
        <button type="button" className="fold-btn row" onClick={toggle} aria-expanded={shown} disabled={!!q} title={q ? undefined : open ? "Fold away" : "Show"}>
          <span className={`fold-arrow${shown ? " open" : ""}`} aria-hidden>
            ▸
          </span>
          {title}
          {q && <span className="small muted">{`${matches} match${matches === 1 ? "" : "es"}`}</span>}
        </button>
      </Heading>
      <div hidden={!shown}>{children}</div>
    </section>
  );
}

/** Notes above a table that can be folded down to one line (remembered in this browser), to give the table more room. */
export function FoldNotes({ storageKey, title, children }: { storageKey: string; title: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(true);
  useEffect(() => {
    const saved = localStorage.getItem(`fold:${storageKey}`);
    // on phones the notes start folded (until opened once), so what follows them fits on the screen
    if (saved === "closed" || (!saved && window.matchMedia("(max-width: 700px)").matches)) setOpen(false);
  }, [storageKey]);
  const toggle = () => {
    setOpen(!open);
    localStorage.setItem(`fold:${storageKey}`, open ? "closed" : "open");
  };
  return (
    <section className="fold-notes">
      <button type="button" className="fold-btn row" onClick={toggle} aria-expanded={open}>
        <span className={`fold-arrow${open ? " open" : ""}`} aria-hidden>
          ▸
        </span>
        {open ? title : `${title} (folded)`}
      </button>
      <div hidden={!open}>{children}</div>
    </section>
  );
}
