"use client";

import { useEffect } from "react";
import Link from "next/link";
import { CharacterName, type NameStyle } from "./CharacterName";
import type { EntryLite, RelType } from "@/lib/data";
import { contrastText } from "@/lib/colors";

type Side = { id: string; name: string; style?: NameStyle };

function Name({ s, size = 26 }: { s: Side; size?: number }) {
  return s.style ? <CharacterName c={s.style} scale={0.85} maxPx={size} /> : <strong className="sect-name">{s.name}</strong>;
}

function accent(e: EntryLite | undefined, typeById: Map<string, RelType>) {
  const t = e?.typeIds.map((id) => typeById.get(id)).find(Boolean);
  return t?.color ?? e?.legacyColor ?? "var(--border)";
}

/** One direction: what `from` thinks of `to`. */
function ViewCard(props: {
  from: Side;
  to: Side | null; // null = about themself
  e?: EntryLite;
  typeById: Map<string, RelType>;
  editHref?: string;
}) {
  const { from, to, e, typeById, editHref } = props;
  const ts = e ? e.typeIds.map((id) => typeById.get(id)).filter((t): t is RelType => !!t) : [];
  return (
    <section className="view-card" style={{ borderLeftColor: accent(e, typeById) }}>
      <header className="view-card-head">
        <Name s={from} size={20} />
        <span className="muted small">{to ? "about" : "about themself"}</span>
        {to && <Name s={to} size={20} />}
      </header>
      {e?.hidden ? (
        <p className="muted small masked-note">
          Has an opinion{to ? ` about ${to.name}` : ""}. Only its two players can read it, until {to ? `${to.name}'s` : "their"} player reveals it.
        </p>
      ) : e ? (
        <>
          {e.revealed && <div className="small muted">Revealed by {to ? `${to.name}'s` : "their"} player.</div>}
          {(ts.length > 0 || e.legacyColor) && (
            <div className="chips">
              {ts.map((t) => (
                <span key={t.id} className="chip static" style={{ background: t.color, color: t.textColor }}>
                  {t.name}
                </span>
              ))}
              {!ts.length && e.legacyColor && (
                <span className="chip static" style={{ background: e.legacyColor, color: contrastText(e.legacyColor) }}>
                  colour from the old sheet
                </span>
              )}
            </div>
          )}
          {e.text ? <blockquote className="view-quote">{e.text}</blockquote> : <p className="muted small">No text, only a type.</p>}
        </>
      ) : (
        <p className="muted small">Nothing written yet.</p>
      )}
      {editHref && (
        <div>
          <Link prefetch={false} className="btn small-btn" href={editHref}>
            {e && !e.hidden ? "Edit" : "Write something"}
          </Link>
        </div>
      )}
    </section>
  );
}

export function CellDialog(props: {
  kind: "character" | "faction" | "cross";
  base: string;
  monthKey: string;
  row: Side;
  col: Side;
  entry?: EntryLite;
  reverse?: EntryLite;
  typeById: Map<string, RelType>;
  canEditRow: boolean;
  canEditCol: boolean;
  onClose: () => void;
}) {
  const { kind, base, monthKey, row, col, entry, reverse, typeById, canEditRow, canEditCol, onClose } = props;
  const self = kind === "character" && row.id === col.id;
  const pair = kind !== "faction" && !self;
  const anchor = kind === "faction" ? "sect-" : kind === "cross" ? "x-" : "to-";

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const editRow = canEditRow ? `${base}/c/${row.id}?m=${monthKey}#${anchor}${col.id}` : undefined;
  const editCol = canEditCol ? `${base}/c/${col.id}?m=${monthKey}#${anchor}${row.id}` : undefined;

  return (
    <div className="modal-back" onClick={onClose}>
      <div className="modal stack" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        <div className="row modal-title">
          <Name s={row} />
          {!self && <span className="muted" aria-hidden>{pair ? "⇄" : "→"}</span>}
          {!self && <Name s={col} />}
          <span className="spacer" />
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>

        <div className={pair ? "view-pair" : "stack"}>
          <ViewCard from={row} to={self ? null : col} e={entry} typeById={typeById} editHref={editRow} />
          {pair && (
            <ViewCard from={col} to={row} e={reverse} typeById={typeById} editHref={editCol} />
          )}
        </div>

        {kind === "character" && (
          <div className="row small">
            <Link prefetch={false} href={`${base}/history?from=${row.id}&to=${col.id}`}>History over the months →</Link>
            <span className="spacer" />
            <span className="muted">Esc to close</span>
          </div>
        )}
      </div>
    </div>
  );
}
