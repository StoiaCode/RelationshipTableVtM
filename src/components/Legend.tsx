import type { RelType } from "@/lib/data";

export function Legend({ types }: { types: RelType[] }) {
  return (
    <div className="legend">
      {types
        .filter((t) => !t.archived)
        .map((t) => (
          <span key={t.id} className="chip static" style={{ background: t.color, color: t.textColor }}>
            {t.name}
          </span>
        ))}
    </div>
  );
}
