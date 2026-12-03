import type { EntryLite, RelType } from "@/lib/data";
import { contrastText } from "@/lib/colors";

export function EntryView({ e, typeById }: { e?: EntryLite; typeById: Map<string, RelType> }) {
  if (!e) return <p className="muted">Nothing written yet.</p>;
  const ts = e.typeIds.map((id) => typeById.get(id)).filter((t): t is RelType => !!t);
  return (
    <div className="stack">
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
      {e.text ? <div className="quote">{e.text}</div> : <p className="muted">No text.</p>}
    </div>
  );
}
