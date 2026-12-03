"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { adminDeleteRelationType, adminReorderRelationTypes, adminSaveRelationTypes, type RelationTypeInput } from "@/app/actions";
import { ActionForm } from "./ActionForm";
import { contrastText } from "@/lib/colors";
import { toast, UNEXPECTED } from "@/lib/toast";

type Row = RelationTypeInput;
const FIELDS = ["name", "color", "textColor", "tone", "archived"] as const;
const same = (a: Row, b: Row) => FIELDS.every((f) => a[f] === b[f]);

/**
 * The relationship types on the Admin page. Drag a row by its handle (or use the arrows) to reorder:
 * the order is saved when you drop. Other edits stay here until you save that row, or all edited rows at once.
 */
export function RelationTypesEditor({ types }: { types: Row[] }) {
  const [rows, setRows] = useState<Row[]>(types);
  // what the server has, to tell which rows are edited
  const [saved, setSaved] = useState<Map<string, Row>>(() => new Map(types.map((t) => [t.id, t])));
  const [dragId, setDragId] = useState<string | null>(null);
  const [handleId, setHandleId] = useState<string | null>(null);
  const orderBeforeDrag = useRef<string[]>([]);
  const [pending, start] = useTransition();

  // After the server sends new data (a type added, deleted or archived elsewhere on the page), take it
  // over without throwing away edits that aren't saved yet.
  useEffect(() => {
    setSaved(new Map(types.map((t) => [t.id, t])));
    setRows((cur) => {
      const curById = new Map(cur.map((r) => [r.id, r]));
      const savedBefore = saved;
      return types.map((t) => {
        const mine = curById.get(t.id);
        const before = savedBefore.get(t.id);
        // keep local edits; otherwise show what the server has
        return mine && before && !same(mine, before) ? mine : t;
      });
    });
  }, [types]);

  const dirty = rows.filter((r) => {
    const s = saved.get(r.id);
    return !s || !same(r, s);
  });
  const isDirty = (r: Row) => dirty.some((d) => d.id === r.id);

  const edit = (id: string, patch: Partial<Row>) => setRows((cur) => cur.map((r) => (r.id === id ? { ...r, ...patch } : r)));

  function save(list: Row[]) {
    if (!list.length) return;
    start(async () => {
      try {
        const res = await adminSaveRelationTypes(list);
        if (!res.ok) return toast.error(res.error);
        setSaved((cur) => {
          const next = new Map(cur);
          for (const r of list) next.set(r.id, { ...r, name: r.name.trim() });
          return next;
        });
        setRows((cur) => cur.map((r) => (list.some((l) => l.id === r.id) ? { ...r, name: r.name.trim() } : r)));
        toast.ok(res.message);
      } catch (err) {
        console.error(err);
        toast.error(UNEXPECTED);
      }
    });
  }

  function saveOrder(ids: string[]) {
    start(async () => {
      try {
        const res = await adminReorderRelationTypes(ids);
        if (res.ok) toast.ok(res.message);
        else toast.error(res.error);
      } catch (err) {
        console.error(err);
        toast.error(UNEXPECTED);
      }
    });
  }

  function move(id: string, by: number) {
    const i = rows.findIndex((r) => r.id === id);
    const j = i + by;
    if (i < 0 || j < 0 || j >= rows.length) return;
    const next = [...rows];
    [next[i], next[j]] = [next[j], next[i]];
    setRows(next);
    saveOrder(next.map((r) => r.id));
  }

  function dragOver(e: React.DragEvent, overId: string) {
    if (!dragId || dragId === overId) return;
    e.preventDefault();
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const after = e.clientY > rect.top + rect.height / 2;
    setRows((cur) => {
      const dragged = cur.find((r) => r.id === dragId);
      if (!dragged) return cur;
      const rest = cur.filter((r) => r.id !== dragId);
      const to = rest.findIndex((r) => r.id === overId) + (after ? 1 : 0);
      const next = [...rest.slice(0, to), dragged, ...rest.slice(to)];
      return next.every((r, i) => r.id === cur[i].id) ? cur : next;
    });
  }

  function dragEnd() {
    const now = rows.map((r) => r.id);
    if (now.join() !== orderBeforeDrag.current.join()) saveOrder(now);
    setDragId(null);
    setHandleId(null);
  }

  return (
    <>
      <table className="plain types-editor" aria-busy={pending}>
        <thead>
          <tr>
            <th aria-label="Order" />
            <th>Type</th>
            <th>Name / colours / tone</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {rows.map((t, i) => (
            <tr
              key={t.id}
              draggable={handleId === t.id}
              onDragStart={(e) => {
                orderBeforeDrag.current = rows.map((r) => r.id);
                setDragId(t.id);
                e.dataTransfer.effectAllowed = "move";
                e.dataTransfer.setData("text/plain", t.id);
              }}
              onDragOver={(e) => dragOver(e, t.id)}
              onDrop={(e) => e.preventDefault()}
              onDragEnd={dragEnd}
              className={[dragId === t.id ? "dragging" : "", t.archived ? "archived" : "", isDirty(t) ? "dirty-row" : ""].join(" ")}
            >
              <td className="order-cell">
                <span
                  className="drag-handle"
                  title="Drag to reorder"
                  onMouseDown={() => setHandleId(t.id)}
                  onMouseUp={() => !dragId && setHandleId(null)}
                >
                  ⠿
                </span>
                <span className="order-arrows">
                  <button type="button" className="icon-btn" disabled={i === 0 || pending} onClick={() => move(t.id, -1)} aria-label={`Move ${t.name} up`}>
                    ↑
                  </button>
                  <button
                    type="button"
                    className="icon-btn"
                    disabled={i === rows.length - 1 || pending}
                    onClick={() => move(t.id, 1)}
                    aria-label={`Move ${t.name} down`}
                  >
                    ↓
                  </button>
                </span>
              </td>
              <td>
                <span className="chip static" style={{ background: t.color, color: t.textColor }}>
                  {t.name || "…"}
                </span>
              </td>
              <td>
                <div className="row one-line">
                  <input value={t.name} onChange={(e) => edit(t.id, { name: e.target.value })} size={14} maxLength={40} aria-label="Name" />
                  <input type="color" value={t.color} onChange={(e) => edit(t.id, { color: e.target.value })} title="Colour" />
                  <input type="color" value={t.textColor} onChange={(e) => edit(t.id, { textColor: e.target.value })} title="Text colour" />
                  <button type="button" className="small-btn" onClick={() => edit(t.id, { textColor: contrastText(t.color) })} title="Black or white text, whichever reads better">
                    auto text
                  </button>
                  <select value={t.tone} onChange={(e) => edit(t.id, { tone: e.target.value })} title="Counts as positive or negative on the Stats pages">
                    <option value="POSITIVE">positive</option>
                    <option value="NEUTRAL">neutral</option>
                    <option value="NEGATIVE">negative</option>
                  </select>
                  <label className="inline small">
                    <input type="checkbox" checked={t.archived} onChange={(e) => edit(t.id, { archived: e.target.checked })} /> archived
                  </label>
                  <button type="button" disabled={!isDirty(t) || pending} onClick={() => save([t])}>
                    Save
                  </button>
                  {isDirty(t) && <span className="dirty">unsaved</span>}
                </div>
              </td>
              <td>
                <ActionForm action={adminDeleteRelationType}>
                  <input type="hidden" name="id" value={t.id} />
                  <button className="danger" type="submit">
                    Delete
                  </button>
                </ActionForm>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="row" style={{ margin: ".6rem 0 1rem" }}>
        <button type="button" className="primary" disabled={dirty.length === 0 || pending} onClick={() => save(dirty)}>
          {dirty.length > 1 ? `Save all changes (${dirty.length})` : "Save all changes"}
        </button>
        <span className="small muted">Drag rows by ⠿ (or use the arrows) to change the order; it is saved when you let go.</span>
      </div>
    </>
  );
}
