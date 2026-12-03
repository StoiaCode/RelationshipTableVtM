import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { monthLabel } from "@/lib/months";
import { getRelationTypes, nameSelect, type EntryLite } from "@/lib/data";
import { requireSect } from "@/lib/sects";
import { CharacterName } from "@/components/CharacterName";
import { EntryView } from "@/components/EntryView";

/** Month by month, what two characters thought of each other in this sect's table. */
export default async function HistoryPage({
  params,
  searchParams,
}: {
  params: Promise<{ sect: string }>;
  searchParams: Promise<{ from?: string; to?: string }>;
}) {
  const user = await requireUser();
  const sect = await requireSect(user, (await params).sect);
  const base = `/s/${sect.slug}`;
  const { from, to } = await searchParams;
  if (!from || !to) notFound();
  const onList = await db.sectMembership.count({ where: { sectId: sect.id, characterId: { in: [from, to] } } });
  if (onList < (from === to ? 1 : 2)) notFound();
  const [a, b] = await Promise.all([
    db.character.findUnique({ where: { id: from }, select: nameSelect }),
    db.character.findUnique({ where: { id: to }, select: nameSelect }),
  ]);
  if (!a || !b) notFound();
  const self = a.id === b.id;

  const rows = await db.entry.findMany({
    where: { sectId: sect.id, OR: [{ fromId: a.id, toId: b.id }, { fromId: b.id, toId: a.id }] },
    include: { types: true },
  });
  const types = await getRelationTypes();
  const typeById = new Map(types.map((t) => [t.id, t]));
  const byMonth = new Map<string, { ab?: EntryLite; ba?: EntryLite }>();
  for (const e of rows) {
    const slot = byMonth.get(e.monthKey) ?? {};
    const lite = { text: e.text, typeIds: e.types.map((t) => t.typeId), legacyColor: e.legacyColor };
    if (e.fromId === a.id && e.toId === b.id) slot.ab = lite;
    if (!self && e.fromId === b.id && e.toId === a.id) slot.ba = lite;
    byMonth.set(e.monthKey, slot);
  }
  const months = [...byMonth.keys()].sort().reverse();

  return (
    <main>
      <h1 className="row">
        <Link prefetch={false} href={`${base}/c/${a.id}`}>
          <CharacterName c={a} scale={0.9} maxPx={32} />
        </Link>
        {self ? (
          <span className="muted">about themself, over time</span>
        ) : (
          <>
            <span className="muted">and</span>
            <Link prefetch={false} href={`${base}/c/${b.id}`}>
              <CharacterName c={b} scale={0.9} maxPx={32} />
            </Link>
          </>
        )}
      </h1>
      {months.length === 0 && <p className="muted">Nothing written yet.</p>}
      <div className="timeline">
        {months.map((m) => {
          const s = byMonth.get(m)!;
          return (
            <div key={m}>
              <h3>{monthLabel(m)}</h3>
              <div className={self ? "" : "grid-2"}>
                <div className="card stack">
                  <div className="small muted">{self ? "Self" : `${a.name} → ${b.name}`}</div>
                  <EntryView e={s.ab} typeById={typeById} />
                </div>
                {!self && (
                  <div className="card stack">
                    <div className="small muted">{`${b.name} → ${a.name}`}</div>
                    <EntryView e={s.ba} typeById={typeById} />
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </main>
  );
}
