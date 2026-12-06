"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { CharacterName, type NameStyle } from "./CharacterName";
import type { EntryLite, GridRow, RelType } from "@/lib/data";
import { CellDialog } from "./CellDialog";
import { normSearch } from "@/lib/search";
import { contrastText, typesBackground } from "@/lib/colors";
import { Legend } from "./Legend";

/** `sub`: a small line under the name (cross-sect: the character's sect) */
export type GridCol = { id: string; name: string; style?: NameStyle; sub?: string; alias?: string };
type Row = GridRow & { sub?: string };

type Props = {
  /** URL prefix of the sect, e.g. "/s/camarilla" */
  base: string;
  monthKey: string;
  rows: Row[];
  cols: GridCol[];
  entries: Record<string, EntryLite>;
  types: RelType[];
  userId: string;
  /** characters the viewer may edit in this month */
  editableIds: string[];
  /**
   * "character": cols are characters (diagonal = self). "faction": cols are sects.
   * "cross": rows and cols are characters of different sects (no diagonal); some cells may be hidden.
   */
  kind: "character" | "faction" | "cross";
  /** rows whose name links to their character page here (default: all) */
  linkIds?: string[];
};

/**
 * The table's scroll area ends at the bottom of the screen (with the page scrolled to the top), so its
 * horizontal scrollbar is in view instead of below the fold with the page scrolling too. Follows
 * anything above it changing height (folded notes, a tab shown) and the window's size.
 */
function useFitToScreen(wrapRef: React.RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const fit = () => {
      const r = wrap.getBoundingClientRect();
      if (!r.width) return; // not shown (another tab)
      // whatever comes after the table (its hint line, a note, the page's padding) stays in view too
      const end = wrap.closest("main") ?? wrap.parentElement!;
      const below = end.getBoundingClientRect().bottom - r.bottom;
      const h = `${Math.max(320, Math.floor(window.innerHeight - (r.top + window.scrollY) - below))}px`;
      if (wrap.style.maxHeight !== h) wrap.style.maxHeight = h;
    };
    fit();
    const ro = new ResizeObserver(() => fit());
    ro.observe(document.body);
    ro.observe(wrap);
    window.addEventListener("resize", fit);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", fit);
    };
  }, [wrapRef]);
}

export function cellStyle(e: EntryLite | undefined, typeById: Map<string, RelType>) {
  if (!e) return {};
  const ts = e.typeIds.map((id) => typeById.get(id)).filter((t): t is RelType => !!t);
  if (ts.length) return { background: typesBackground(ts.map((t) => t.color)), color: ts[0].textColor };
  if (e.legacyColor) return { background: e.legacyColor, color: contrastText(e.legacyColor) };
  return {};
}

const MIN_ZOOM = 0.2;
const MAX_ZOOM = 2;
const OVERVIEW_BELOW = 0.55; // below this zoom, cells show only their colour
const clampZoom = (z: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z));
// phones start a little zoomed out, so about three columns fit next to the names
const PHONE = "(max-width: 700px)";
const PHONE_ZOOM = 0.85;

/**
 * Pan (drag with the mouse) and zoom (ctrl/⌘ + wheel, trackpad pinch, two-finger pinch on touch screens)
 * for the big grid. Zoom uses CSS `zoom` on the table, so sticky headers keep working, and is applied
 * straight to the DOM so it stays fluid with ~1500 cells.
 */
function usePanZoom(storageKey: string) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const zoomRef = useRef(1);
  const [zoomLabel, setZoomLabel] = useState(100);
  const suppressClick = useRef(false);

  const setZoom = useCallback(
    (next: number, anchor?: { x: number; y: number }) => {
      const el = wrapRef.current;
      if (!el) return;
      const prev = zoomRef.current;
      next = clampZoom(next);
      if (Math.abs(next - prev) < 0.001) return;
      const rect = el.getBoundingClientRect();
      const ax = anchor ? anchor.x - rect.left : el.clientWidth / 2;
      const ay = anchor ? anchor.y - rect.top : el.clientHeight / 2;
      const ratio = next / prev;
      const left = (el.scrollLeft + ax) * ratio - ax;
      const top = (el.scrollTop + ay) * ratio - ay;
      zoomRef.current = next;
      el.style.setProperty("--z", String(next));
      el.classList.toggle("overview", next < OVERVIEW_BELOW);
      el.scrollLeft = left;
      el.scrollTop = top;
      setZoomLabel(Math.round(next * 100));
      try {
        localStorage.setItem(storageKey, String(next));
      } catch {}
    },
    [storageKey],
  );

  const fit = useCallback(() => {
    const el = wrapRef.current;
    const table = el?.querySelector("table");
    if (!el || !table) return;
    const z = zoomRef.current;
    const w = table.getBoundingClientRect().width;
    const h = table.getBoundingClientRect().height;
    setZoom(z * Math.min(el.clientWidth / w, el.clientHeight / h) * 0.98);
    el.scrollLeft = 0;
    el.scrollTop = 0;
  }, [setZoom]);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    try {
      const saved = Number(localStorage.getItem(storageKey));
      if (saved) setZoom(saved);
      else if (window.matchMedia(PHONE).matches) setZoom(PHONE_ZOOM);
    } catch {}

    // ctrl/⌘ + wheel, and trackpad pinch (browsers report it as ctrl + wheel)
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const delta = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaY;
      setZoom(zoomRef.current * Math.exp(-delta * 0.0015), { x: e.clientX, y: e.clientY });
    };

    // mouse drag to pan; two fingers to pinch on touch screens (one finger scrolls natively)
    const touches = new Map<number, { x: number; y: number }>();
    let pinchDist = 0;
    let drag: { x: number; y: number; left: number; top: number; moved: boolean } | null = null;

    const onDown = (e: PointerEvent) => {
      if (e.pointerType === "touch") {
        touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (touches.size === 2) {
          const [a, b] = [...touches.values()];
          pinchDist = Math.hypot(a.x - b.x, a.y - b.y);
        }
        return;
      }
      if (e.button !== 0 || (e.target as HTMLElement).closest("input,select,textarea,button")) return;
      drag = { x: e.clientX, y: e.clientY, left: el.scrollLeft, top: el.scrollTop, moved: false };
    };
    const onMove = (e: PointerEvent) => {
      if (e.pointerType === "touch") {
        if (!touches.has(e.pointerId)) return;
        touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (touches.size === 2 && pinchDist > 0) {
          const [a, b] = [...touches.values()];
          const d = Math.hypot(a.x - b.x, a.y - b.y);
          setZoom(zoomRef.current * (d / pinchDist), { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
          pinchDist = d;
        }
        return;
      }
      if (!drag) return;
      const dx = e.clientX - drag.x;
      const dy = e.clientY - drag.y;
      if (!drag.moved && Math.hypot(dx, dy) < 5) return;
      if (!drag.moved) {
        drag.moved = true;
        el.classList.add("dragging");
      }
      el.scrollLeft = drag.left - dx;
      el.scrollTop = drag.top - dy;
    };
    const onUp = (e: PointerEvent) => {
      if (e.pointerType === "touch") {
        touches.delete(e.pointerId);
        if (touches.size < 2) pinchDist = 0;
        return;
      }
      if (drag?.moved) {
        suppressClick.current = true; // the release after a drag is not a click on a cell
        setTimeout(() => (suppressClick.current = false), 0);
      }
      drag = null;
      el.classList.remove("dragging");
    };

    el.addEventListener("wheel", onWheel, { passive: false });
    el.addEventListener("pointerdown", onDown);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    return () => {
      el.removeEventListener("wheel", onWheel);
      el.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
  }, [setZoom, storageKey]);

  const onClickCapture = useCallback((e: React.MouseEvent) => {
    if (suppressClick.current) {
      e.preventDefault();
      e.stopPropagation();
    }
  }, []);

  return { wrapRef, zoomRef, zoomLabel, setZoom, fit, onClickCapture };
}

export function Grid(props: Props) {
  const { base, monthKey, rows, cols, entries, types, userId, kind, editableIds, linkIds } = props;
  const linked = useMemo(() => (linkIds ? new Set(linkIds) : null), [linkIds]);
  const typeById = useMemo(() => new Map(types.map((t) => [t.id, t])), [types]);
  const editable = useMemo(() => new Set(editableIds), [editableIds]);
  const [q, setQ] = useState("");
  const [mine, setMine] = useState(false);
  const [typeFilter, setTypeFilter] = useState("");
  // phones: the colours and filters fold away behind one button, so the table gets the screen
  const [panel, setPanel] = useState(false);
  const filtering = !!q || mine || !!typeFilter;
  const [open, setOpen] = useState<{ row: Row; col: GridCol } | null>(null);
  const { wrapRef, zoomRef, zoomLabel, setZoom, fit, onClickCapture } = usePanZoom(`grid-zoom-${kind}`);
  const shellRef = useRef<HTMLDivElement>(null);
  useFitToScreen(wrapRef);
  const hoverStyle = useRef<HTMLStyleElement>(null);
  const closeDialog = useCallback(() => setOpen(null), []);

  // accents don't matter, and a name in look-alike letters is also found by its Latin reading
  const needle = normSearch(q);
  const found = (x: { name: string; alias?: string }) => normSearch(`${x.name} ${x.alias ?? ""}`).includes(needle);
  const shownRows = rows.filter((r) => (!mine || r.ownerId === userId) && (!needle || found(r)));
  const shownCols = kind !== "faction" && needle && !mine ? cols.filter(found) : cols;

  // highlight the column under the pointer (the row is done in CSS) without re-rendering the table
  const onMouseOver = (e: React.MouseEvent) => {
    const c = (e.target as HTMLElement).closest("[data-c]")?.getAttribute("data-c");
    if (hoverStyle.current)
      hoverStyle.current.textContent = c
        ? `table.rel [data-c="${CSS.escape(c)}"]{box-shadow:inset 0 0 0 2px rgba(255,255,255,.55)}`
        : "";
  };

  const toggleFullscreen = () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else shellRef.current?.requestFullscreen?.();
  };

  return (
    <div ref={shellRef} className={`grid-shell${panel ? " panel-open" : ""}`}>
      <div className="row grid-toolbar">
        <button type="button" className="grid-panel-btn" aria-expanded={panel} onClick={() => setPanel((p) => !p)}>
          Colours &amp; filters{filtering && <span className="nav-badge">on</span>}{" "}
          <span aria-hidden="true">{panel ? "▴" : "▾"}</span>
        </button>
        {/* on wider screens this wrapper is display: contents, so the toolbar looks as it always did */}
        <div className="grid-panel">
          <div className="grid-legend-phone">
            <Legend types={types} />
          </div>
          <input placeholder="Filter by name…" value={q} onChange={(e) => setQ(e.target.value)} />
          <label className="inline">
            <input type="checkbox" checked={mine} onChange={(e) => setMine(e.target.checked)} /> Only my characters
          </label>
          <label className="inline">
            <span className="muted">Highlight</span>
            <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)}>
              <option value="">all relationship types</option>
              {types
                .filter((t) => !t.archived)
                .map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
            </select>
          </label>
        </div>
        <span className="spacer" />
        <div className="zoom-controls" role="group" aria-label="Zoom">
          <button type="button" onClick={() => setZoom(zoomRef.current / 1.25)} title="Zoom out (Ctrl + scroll)">
            −
          </button>
          <button type="button" className="zoom-value" onClick={() => setZoom(1)} title="Back to 100%">
            {zoomLabel}%
          </button>
          <button type="button" onClick={() => setZoom(zoomRef.current * 1.25)} title="Zoom in (Ctrl + scroll)">
            +
          </button>
          <button type="button" onClick={fit} title="Fit the whole table">
            Fit
          </button>
          <button type="button" onClick={toggleFullscreen} title="Fullscreen">
            ⛶
          </button>
        </div>
      </div>

      <style ref={hoverStyle} />
      <div
        ref={wrapRef}
        className="grid-wrap"
        onClickCapture={onClickCapture}
        onMouseOver={onMouseOver}
        onMouseLeave={onMouseOver}
      >
        <table className="rel">
          <thead>
            <tr>
              <th className="corner">{kind === "faction" ? "Character → sect" : "Row thinks of column →"}</th>
              {shownCols.map((c) => (
                <th key={c.id} data-c={c.id}>
                  {c.style ? <CharacterName c={c.style} scale={0.75} maxPx={22} /> : <strong>{c.name}</strong>}
                  {c.sub && <div className="grid-sub">{c.sub}</div>}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shownRows.map((r) => (
              <tr key={r.id}>
                <th>
                  {!linked || linked.has(r.id) ? (
                    <Link prefetch={false} href={`${base}/c/${r.id}?m=${monthKey}`} draggable={false}>
                      <CharacterName c={r} scale={0.75} maxPx={22} />
                    </Link>
                  ) : (
                    <CharacterName c={r} scale={0.75} maxPx={22} />
                  )}
                  {r.sub && <div className="grid-sub">{r.sub}</div>}
                </th>
                {shownCols.map((c) => {
                  const e = entries[`${r.id}|${c.id}`];
                  const faded = typeFilter && !(e && e.typeIds.includes(typeFilter));
                  return (
                    <td
                      key={c.id}
                      data-c={c.id}
                      className={[
                        e ? "" : "empty",
                        e?.hidden ? "masked" : "",
                        kind === "character" && r.id === c.id ? "self" : "",
                      ].join(" ")}
                      style={{ ...cellStyle(e, typeById), opacity: faded ? 0.18 : 1 }}
                      onClick={() => (e || editable.has(r.id)) && setOpen({ row: r, col: c })}
                      title={e?.hidden ? "Has an opinion; not revealed" : e?.text || undefined}
                    >
                      {e && !e.hidden && <div className="clamp">{e.text}</div>}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="small muted grid-hint">Drag to move around · Ctrl + scroll or pinch to zoom · click a cell to read it.</p>

      {open && (
        <CellDialog
          kind={kind}
          base={base}
          monthKey={monthKey}
          row={{ id: open.row.id, name: open.row.name, style: open.row }}
          col={open.col}
          entry={entries[`${open.row.id}|${open.col.id}`]}
          reverse={kind !== "faction" ? entries[`${open.col.id}|${open.row.id}`] : undefined}
          typeById={typeById}
          canEditRow={editable.has(open.row.id)}
          canEditCol={kind !== "faction" && editable.has(open.col.id)}
          onClose={closeDialog}
        />
      )}
    </div>
  );
}
