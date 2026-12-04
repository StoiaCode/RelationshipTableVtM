"use client";

import { useState } from "react";
import { CharacterName, type NameStyle } from "./CharacterName";
import { FontPicker } from "./FontPicker";
import { ActionForm } from "./ActionForm";
import type { ActionResult } from "@/lib/result";
import { googleFontsHrefs } from "@/lib/fonts";

/**
 * Name + font + colours with a live preview. Posts to the given server action.
 * `id` is empty when creating a new character.
 */
export function StyleEditor({
  action,
  id,
  initial,
  submitLabel,
  children,
}: {
  action: (form: FormData) => Promise<ActionResult>;
  id?: string;
  initial?: Partial<NameStyle>;
  submitLabel: string;
  /** extra form fields shown above the button (e.g. the sect of a new character) */
  children?: React.ReactNode;
}) {
  const [s, setS] = useState<NameStyle>({
    name: initial?.name ?? "",
    nameFont: initial?.nameFont ?? null,
    nameSize: initial?.nameSize ?? 24,
    nameBold: initial?.nameBold ?? false,
    nameItalic: initial?.nameItalic ?? false,
    nameColor: initial?.nameColor ?? null,
    nameBg: initial?.nameBg ?? null,
  });
  const set = <K extends keyof NameStyle>(k: K, v: NameStyle[K]) => setS((p) => ({ ...p, [k]: v }));
  const previewHrefs = googleFontsHrefs([s.nameFont]);

  return (
    <ActionForm action={action} className="stack">
      {previewHrefs.map((h) => (
        <link key={h} rel="stylesheet" href={h} />
      ))}
      {id && <input type="hidden" name="id" value={id} />}
      <div className="card" style={{ textAlign: "center", padding: "1.25rem" }}>
        <CharacterName c={{ ...s, name: s.name || "Character name" }} />
      </div>
      <label className="stack" style={{ display: "block" }}>
        <div className="muted small">Name</div>
        <input name="name" required value={s.name} onChange={(e) => set("name", e.target.value)} style={{ width: "100%" }} maxLength={80} />
      </label>
      <FontPicker name="nameFont" value={s.nameFont} onChange={(f) => set("nameFont", f)} preview={s.name} />
      <div className="row">
        <label className="inline">
          Size
          <input name="nameSize" type="number" min={10} max={48} value={s.nameSize} onChange={(e) => set("nameSize", Number(e.target.value))} style={{ width: "4.5rem" }} />
        </label>
        <label className="inline">
          <input type="checkbox" name="nameBold" checked={s.nameBold} onChange={(e) => set("nameBold", e.target.checked)} /> Bold
        </label>
        <label className="inline">
          <input type="checkbox" name="nameItalic" checked={s.nameItalic} onChange={(e) => set("nameItalic", e.target.checked)} /> Italic
        </label>
      </div>
      <div className="row">
        <label className="inline">
          <input type="checkbox" name="useColor" checked={!!s.nameColor} onChange={(e) => set("nameColor", e.target.checked ? "#ffffff" : null)} />
          Text colour
        </label>
        {s.nameColor && <input type="color" name="nameColor" value={s.nameColor} onChange={(e) => set("nameColor", e.target.value)} />}
        <label className="inline">
          <input type="checkbox" name="useBg" checked={!!s.nameBg} onChange={(e) => set("nameBg", e.target.checked ? "#3a2f3c" : null)} />
          Background
        </label>
        {s.nameBg && <input type="color" name="nameBg" value={s.nameBg} onChange={(e) => set("nameBg", e.target.value)} />}
      </div>
      {children}
      <div>
        <button className="primary" type="submit">
          {submitLabel}
        </button>
      </div>
    </ActionForm>
  );
}
