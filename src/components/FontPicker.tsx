"use client";

import { useEffect, useMemo, useState } from "react";
import { FONT_CHOICES, FONT_GROUPS, SYSTEM_FONTS, cleanFontName, googleFontsHrefs } from "@/lib/fonts";

const fontStack = (f: string) => `'${f}', ${SYSTEM_FONTS.includes(f) ? "sans-serif" : "cursive"}`;

/**
 * Pick a font by looking at it: every choice previews the character's own name.
 * Submits the choice as the hidden field `name`.
 */
export function FontPicker({
  name,
  value,
  onChange,
  preview,
}: {
  name: string;
  value: string | null;
  onChange: (font: string | null) => void;
  preview: string;
}) {
  const [open, setOpen] = useState(false);
  const [group, setGroup] = useState<string>("All");
  const [q, setQ] = useState("");
  const [custom, setCustom] = useState("");
  const text = preview.trim() || "Character name";

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    // a search looks through every font, whichever tab is open
    if (needle) return FONT_CHOICES.filter((f) => f.toLowerCase().includes(needle));
    return group === "All" ? FONT_CHOICES : (FONT_GROUPS.find((g) => g.label === group)?.fonts ?? []);
  }, [group, q]);

  // only the letters of the preview, so dozens of fonts stay a small download
  const hrefs = open ? googleFontsHrefs(shown, text) : [];

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const pick = (f: string | null) => {
    onChange(f);
    setOpen(false);
  };
  const customFont = cleanFontName(custom);

  return (
    <div className="font-picker">
      <input type="hidden" name={name} value={value ?? ""} />
      {hrefs.map((h) => (
        <link key={h} rel="stylesheet" href={h} />
      ))}
      <button type="button" className="font-current" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <span className="muted small">Font</span>
        <span style={value ? { fontFamily: fontStack(value) } : undefined}>{value ?? "Default"}</span>
        <span className="muted">{open ? "▴" : "▾"}</span>
      </button>

      {open && (
        <div className="font-panel card">
          <div className="row">
            <input type="search" placeholder="Search fonts" value={q} onChange={(e) => setQ(e.target.value)} autoFocus style={{ flex: "1 1 10rem" }} />
            <button type="button" className="small-btn" onClick={() => setOpen(false)}>
              Close
            </button>
          </div>
          <div className="chips">
            {["All", ...FONT_GROUPS.map((g) => g.label)].map((g) => (
              <button type="button" key={g} className={`chip${group === g && !q.trim() ? " on" : ""}`} onClick={() => { setGroup(g); setQ(""); }}>
                {g}
              </button>
            ))}
          </div>
          <div className="font-grid">
            {group === "All" && !q && (
              <button type="button" className={`font-tile${value === null ? " on" : ""}`} onClick={() => pick(null)}>
                <span className="font-sample">{text}</span>
                <span className="muted small">Default</span>
              </button>
            )}
            {shown.map((f) => (
              <button type="button" key={f} className={`font-tile${value === f ? " on" : ""}`} onClick={() => pick(f)} title={f}>
                <span className="font-sample" style={{ fontFamily: fontStack(f) }}>
                  {text}
                </span>
                <span className="muted small">{f}</span>
              </button>
            ))}
            {shown.length === 0 && <p className="muted small">No font in the list matches “{q}”.</p>}
          </div>
          <details className="small">
            <summary className="muted">Want a font that isn&apos;t here?</summary>
            <div className="row" style={{ marginTop: ".4rem" }}>
              <span className="muted">
                Find one on{" "}
                <a href="https://fonts.google.com" target="_blank" rel="noreferrer">
                  fonts.google.com
                </a>{" "}
                and enter its name:
              </span>
              <input value={custom} onChange={(e) => setCustom(e.target.value)} placeholder="e.g. Rye" style={{ width: "10rem" }} />
              <button type="button" className="small-btn" disabled={!customFont} onClick={() => customFont && pick(customFont)}>
                Use
              </button>
            </div>
          </details>
        </div>
      )}
    </div>
  );
}
