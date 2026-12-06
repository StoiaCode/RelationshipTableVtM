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
  names,
  theirTypeIds,
}: {
  sectId: string;
  monthKey: string;
  target: Target;
  initial?: EntryLite;
  types: RelType[];
  /** for an entry about another character: both names, for the hint above the types */
  names?: { me: string; them: string };
  /** the types of the other character's entry about this one, to check paired types (Sire of / Childe of) against */
  theirTypeIds?: string[];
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

  // paired types (Sire of / Childe of): both picking the same side, or one side not picked yet
  const theirs = theirTypeIds ?? [];
  const pairNotes: { key: string; text: string; label: string; act: () => void }[] = [];
  if (names) {
    for (const id of typeIds) {
      const t = typeById.get(id);
      const o = t?.oppositeId ? typeById.get(t.oppositeId) : undefined;
      if (t && o && theirs.includes(id))
        pairNotes.push({
          key: `same-${id}`,
          text: `${names.them} also picked “${t.name}” about ${names.me}, and both can’t be. If ${names.them} is “${t.name}” ${names.me}, then ${names.me} is “${o.name}” ${names.them}.`,
          label: `Use “${o.name}” instead`,
          act: () => setTypeIds((cur) => [...cur.filter((x) => x !== id && x !== o.id), o.id]),
        });
    }
    for (const id of theirs) {
      const t = typeById.get(id);
      const o = t?.oppositeId ? typeById.get(t.oppositeId) : undefined;
      if (t && o && !o.archived && !typeIds.includes(o.id) && !typeIds.includes(id))
        pairNotes.push({
          key: `other-${id}`,
          text: `${names.them} picked “${t.name}” about ${names.me}, which makes ${names.me} “${o.name}” ${names.them}.`,
          label: `Add “${o.name}”`,
          act: () => setTypeIds((cur) => [...cur, o.id]),
        });
    }
  }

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
        {names && (
          <div className="small muted entry-hint">
            What {names.me} is to {names.them}, or how {names.me} sees {names.them}
          </div>
        )}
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
        {pairNotes.map((n) => (
          <div key={n.key} className="notice small row pair-note">
            <span>{n.text}</span>
            <button
              type="button"
              className="small-btn"
              onClick={() => {
                setJustSaved(false);
                n.act();
              }}
            >
              {n.label}
            </button>
          </div>
        ))}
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
