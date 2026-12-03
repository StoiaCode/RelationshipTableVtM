"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { CharacterName, type NameStyle } from "./CharacterName";
import type { CharLite, EntryLite, RelType } from "@/lib/data";
import { EntryView } from "./EntryView";
import { contrastText, typesBackground } from "@/lib/colors";

export type GridCol = { id: string; name: string; style?: NameStyle };

type Props = {
  monthKey: string;
  rows: CharLite[];
  cols: GridCol[];
  entries: Record<string, EntryLite>;
  types: RelType[];
  userId: string;
  /** characters the viewer may edit in this month */
  editableIds: string[];
  /** "character": cols are characters (diagonal = self). "faction": cols are sects. */
  kind: "character" | "faction";
};

export function cellStyle(e: EntryLite | undefined, typeById: Map<string, RelType>) {
  if (!e) return {};
  const ts = e.typeIds.map((id) => typeById.get(id)).filter((t): t is RelType => !!t);
  if (ts.length) return { background: typesBackground(ts.map((t) => t.color)), color: ts[0].textColor };
  if (e.legacyColor) return { background: e.legacyColor, color: contrastText(e.legacyColor) };
  return {};
}

export function Grid(props: Props) {
  const { monthKey, rows, cols, entries, types, userId, kind, editableIds } = props;
  const typeById = useMemo(() => new Map(types.map((t) => [t.id, t])), [types]);
  const editable = useMemo(() => new Set(editableIds), [editableIds]);
  const [q, setQ] = useState("");
  const [mine, setMine] = useState(false);
  const [typeFilter, setTypeFilter] = useState("");
  const [open, setOpen] = useState<{ row: CharLite; col: GridCol } | null>(null);

  const needle = q.trim().toLowerCase();
  const shownRows = rows.filter(
    (r) => (!mine || r.ownerId === userId) && (!needle || r.name.toLowerCase().includes(needle)),
  );
  const shownCols = kind === "character" && needle && !mine ? cols.filter((c) => c.name.toLowerCase().includes(needle)) : cols;

  const openEntry = open ? entries[`${open.row.id}|${open.col.id}`] : undefined;
  const reverse = open && kind === "character" ? entries[`${open.col.id}|${open.row.id}`] : undefined;

  return (
    <>
      <div className="row" style={{ marginBottom: ".75rem" }}>
        <input placeholder="Filter by name…" value={q} onChange={(e) => setQ(e.target.value)} />
        <label className="inline">
          <input type="checkbox" checked={mine} onChange={(e) => setMine(e.target.checked)} /> Only my characters
        </label>
        <label className="inline">
          <span className="muted">Highlight</span>
          <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)}>
            <option value="">all relationship types</option>
            {types.filter((t) => !t.archived).map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="grid-wrap">
        <table className="rel">
          <thead>
            <tr>
              <th className="corner">{kind === "character" ? "Row thinks of column →" : "Character → sect"}</th>
              {shownCols.map((c) => (
                <th key={c.id}>
                  {c.style ? <CharacterName c={c.style} scale={0.75} maxPx={22} /> : <strong>{c.name}</strong>}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shownRows.map((r) => (
              <tr key={r.id}>
                <th>
                  <Link href={`/c/${r.id}?m=${monthKey}`}>
                    <CharacterName c={r} scale={0.75} maxPx={22} />
                  </Link>
                </th>
                {shownCols.map((c) => {
                  const e = entries[`${r.id}|${c.id}`];
                  const faded = typeFilter && !(e && e.typeIds.includes(typeFilter));
                  return (
                    <td
                      key={c.id}
                      className={[e ? "" : "empty", kind === "character" && r.id === c.id ? "self" : ""].join(" ")}
                      style={{ ...cellStyle(e, typeById), opacity: faded ? 0.18 : 1 }}
                      onClick={() => (e || editable.has(r.id)) && setOpen({ row: r, col: c })}
                      title={e?.text || undefined}
                    >
                      {e && <div className="clamp">{e.text}</div>}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {open && (
        <div className="modal-back" onClick={() => setOpen(null)}>
          <div className="modal stack" onClick={(e) => e.stopPropagation()}>
            <div className="row">
              <CharacterName c={open.row} scale={0.9} maxPx={30} />
              <span className="muted">{kind === "character" && open.row.id === open.col.id ? "about themself" : "→"}</span>
              {!(kind === "character" && open.row.id === open.col.id) &&
                (open.col.style ? <CharacterName c={open.col.style} scale={0.9} maxPx={30} /> : <strong>{open.col.name}</strong>)}
              <span className="spacer" />
              <button onClick={() => setOpen(null)}>Close</button>
            </div>
            <EntryView e={openEntry} typeById={typeById} />
            {reverse && open.row.id !== open.col.id && (
              <>
                <h3>And the other way around</h3>
                <EntryView e={reverse} typeById={typeById} />
              </>
            )}
            <div className="row">
              {editable.has(open.row.id) && (
                <Link className="btn primary" href={`/c/${open.row.id}?m=${monthKey}#${kind === "faction" ? "sect-" : "to-"}${open.col.id}`}>
                  Edit
                </Link>
              )}
              {kind === "character" && (
                <Link className="btn" href={`/history?from=${open.row.id}&to=${open.col.id}`}>
                  History over the months
                </Link>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
