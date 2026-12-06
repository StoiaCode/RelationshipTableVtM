"use client";

import { useMemo, useState, useTransition } from "react";
import { saveCrossEntry, saveEntry, saveFactionEntry } from "@/app/actions";
import type { EntryLite, RelType } from "@/lib/data";
import { contrastText } from "@/lib/colors";
import { toast, UNEXPECTED } from "@/lib/toast";
import { EntryView } from "./EntryView";

type Target =
  | { kind: "character"; fromId: string; toId: string }
  | { kind: "faction"; characterId: string; factionId: string }
  /** an opinion about a character of another sect (not tied to this sect's table) */
  | { kind: "cross"; fromId: string; toId: string };

export function EntryEditor({
  sectId,
  monthKey,
  target,
  initial,
  types,
}: {
  sectId: string;
  monthKey: string;
  target: Target;
  initial?: EntryLite;
  types: RelType[];
}) {
  const [text, setText] = useState(initial?.text ?? "");
  const [typeIds, setTypeIds] = useState<string[]>(initial?.typeIds ?? []);
  const [saved, setSaved] = useState({ text: initial?.text ?? "", typeIds: initial?.typeIds ?? [] });
  const [error, setError] = useState<string | null>(null);
  const [justSaved, setJustSaved] = useState(false);
  const [pending, start] = useTransition();
  // phones: the entry shows as it reads, the editor opens on "Edit" (wider screens always show the editor)
  const [editing, setEditing] = useState(false);
  const typeById = useMemo(() => new Map(types.map((t) => [t.id, t])), [types]);

  const dirty = text !== saved.text || typeIds.slice().sort().join() !== saved.typeIds.slice().sort().join();
  const visibleTypes = types.filter((t) => !t.archived || typeIds.includes(t.id));

  function toggle(id: string) {
    setJustSaved(false);
    setTypeIds((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));
  }

  function save() {
    setError(null);
    start(async () => {
      let res: Awaited<ReturnType<typeof saveEntry>>;
      try {
        res =
          target.kind === "character"
            ? await saveEntry({ sectId, monthKey, fromId: target.fromId, toId: target.toId, text, typeIds })
            : target.kind === "cross"
              ? await saveCrossEntry({ monthKey, fromId: target.fromId, toId: target.toId, text, typeIds })
              : await saveFactionEntry({
                  sectId,
                  monthKey,
                  characterId: target.characterId,
                  factionId: target.factionId,
                  text,
                  typeIds,
                });
      } catch (err) {
        console.error(err);
        res = { ok: false, error: UNEXPECTED };
      }
      if (res.ok) {
        setSaved({ text, typeIds });
        setJustSaved(true);
        setEditing(false);
        toast.ok();
      } else {
        setError(res.error);
        toast.error(res.error);
      }
    });
  }

  const shown: EntryLite | undefined =
    saved.text || saved.typeIds.length || initial?.legacyColor
      ? { text: saved.text, typeIds: saved.typeIds, legacyColor: initial?.legacyColor ?? null }
      : undefined;

  return (
    <div className={`entry-editor${editing ? " editing" : ""}`}>
      {/* phones only (hidden by CSS on wider screens) */}
      <div className="entry-read">
        {shown ? <EntryView e={shown} typeById={typeById} /> : <span className="muted">Nothing written yet.</span>}
        <button type="button" className="small-btn" onClick={() => setEditing(true)}>
          {shown ? "Edit" : "Write…"}
        </button>
      </div>
      <div className="stack entry-edit">
        <div className="chips">
          {visibleTypes.map((t) => (
            <button
              type="button"
              key={t.id}
              className={`chip ${typeIds.includes(t.id) ? "on" : ""}`}
              style={{ background: t.color, color: t.textColor }}
              onClick={() => toggle(t.id)}
              aria-pressed={typeIds.includes(t.id)}
            >
              {t.name}
            </button>
          ))}
        </div>
        {!typeIds.length && initial?.legacyColor && (
          <div className="small muted">
            Imported colour{" "}
            <span
              className="swatch"
              style={{ background: initial.legacyColor, borderColor: contrastText(initial.legacyColor) }}
            />{" "}
            didn't match a relationship type. Pick one above to replace it.
          </div>
        )}
        <textarea
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setJustSaved(false);
          }}
          onKeyDown={(e) => {
            if ((e.ctrlKey || e.metaKey) && e.key === "Enter" && dirty) save();
          }}
          placeholder="In character: what do they think?"
          maxLength={4000}
        />
        <div className="row">
          <button type="button" className="primary" onClick={save} disabled={!dirty || pending}>
            {pending ? "Saving…" : "Save"}
          </button>
          {dirty && !pending && <span className="dirty">Unsaved changes</span>}
          {justSaved && !dirty && <span className="saved">Saved</span>}
          {error && <span className="err">{error}</span>}
          <button
            type="button"
            className="small-btn entry-close"
            onClick={() => {
              // closing without saving drops the changes
              setText(saved.text);
              setTypeIds(saved.typeIds);
              setError(null);
              setEditing(false);
            }}
          >
            {dirty ? "Cancel" : "Close"}
          </button>
        </div>
      </div>
    </div>
  );
}
