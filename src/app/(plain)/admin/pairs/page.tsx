import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { listMonthKeys, nameSelect } from "@/lib/data";
import { monthLabel, resolveMonth } from "@/lib/months";
import { allSects } from "@/lib/sects";
import { currentSectIds } from "@/lib/perms";
import { pairIssues, type PairEntry } from "@/lib/pairs";
import { CharacterName } from "@/components/CharacterName";
import { MonthPicker } from "@/components/MonthPicker";

export const metadata = { title: "Mixed-up type pairs" };

const CROSS = "cross";

/**
 * Admins of everything: paired types (Sire of / Childe of) that two characters picked the same way round
 * about each other, or where only one side is picked, in one month.
 */
export default async function PairsPage({ searchParams }: { searchParams: Promise<{ m?: string }> }) {
  await requireAdmin();
  const monthKey = await resolveMonth(db, (await searchParams).m);
  const [months, sects, types, entries, cross] = await Promise.all([
    listMonthKeys(),
    allSects(),
    db.relationType.findMany({ select: { id: true, name: true, color: true, textColor: true, oppositeId: true } }),
    db.entry.findMany({
      where: { monthKey },
      select: { sectId: true, fromId: true, toId: true, types: { select: { typeId: true } } },
    }),
    db.crossEntry.findMany({ where: { monthKey }, select: { fromId: true, toId: true, types: { select: { typeId: true } } } }),
  ]);
  const opposite = new Map(types.filter((t) => t.oppositeId).map((t) => [t.id, t.oppositeId!]));
  const all: PairEntry[] = [
    ...entries.map((e) => ({ scope: e.sectId, fromId: e.fromId, toId: e.toId, typeIds: e.types.map((t) => t.typeId) })),
    ...cross.map((e) => ({ scope: CROSS, fromId: e.fromId, toId: e.toId, typeIds: e.types.map((t) => t.typeId) })),
  ];
  const { same, oneSided } = pairIssues(all, opposite);
  const ids = [...new Set([...same.flatMap((s) => [s.aId, s.bId]), ...oneSided.flatMap((s) => [s.fromId, s.toId])])];
  const chars = new Map(
    (
      await db.character.findMany({
        where: { id: { in: ids } },
        select: { ...nameSelect, memberships: { select: { sectId: true } } },
      })
    ).map((c) => [c.id, c]),
  );
  const typeById = new Map(types.map((t) => [t.id, t]));
  const scopes = [...sects.map((s) => ({ key: s.id, name: s.name })), { key: CROSS, name: "Cross-sect opinions" }];
  const labels = Object.fromEntries(months.map((m) => [m, monthLabel(m)]));

  // where the writer's entry is edited: their character page in this sect, or (cross-sect) in a sect they are in now
  const editLink = (scope: string, fromId: string, toId: string) => {
    const c = chars.get(fromId)!;
    const sectId = scope === CROSS ? (currentSectIds(c)[0] ?? c.memberships[0]?.sectId) : scope;
    const slug = sects.find((s) => s.id === sectId)?.slug;
    return slug ? `/s/${slug}/c/${fromId}?m=${monthKey}#${scope === CROSS ? "x" : "to"}-${toId}` : null;
  };
  const who = (scope: string, id: string, aboutId: string) => {
    const href = editLink(scope, id, aboutId);
    const name = <CharacterName c={chars.get(id)!} scale={0.7} maxPx={18} />;
    return href ? <Link href={href}>{name}</Link> : name;
  };
  const chip = (id: string) => {
    const t = typeById.get(id)!;
    return (
      <span className="chip static" style={{ background: t.color, color: t.textColor }}>
        {t.name}
      </span>
    );
  };

  const groups = scopes
    .map((s) => ({ ...s, same: same.filter((x) => x.scope === s.key), oneSided: oneSided.filter((x) => x.scope === s.key) }))
    .filter((g) => g.same.length || g.oneSided.length);

  return (
    <main>
      <p className="small">
        <Link href="/admin">← Admin</Link>
      </p>
      <div className="row">
        <h1>Mixed-up type pairs</h1>
        <span className="spacer" />
        <MonthPicker months={months} value={monthKey} labels={labels} />
      </div>
      <p className="muted">
        Paired types (set on the Admin page under Relationship types) mean the same from the other side: if Otto is Sire of Ellen,
        Ellen is Childe of Otto. Listed here: two characters who picked the same side about each other, and entries where only one
        side is picked although the other character wrote about them too. Click a name to open that character&apos;s entry.
      </p>
      {opposite.size === 0 && <p className="notice">No types are paired yet.</p>}
      {opposite.size > 0 && groups.length === 0 && <p className="muted">Nothing mixed up in {monthLabel(monthKey)}.</p>}
      {groups.map((g) => (
        <section key={g.key} className="stack" style={{ marginBottom: "1.5rem" }}>
          <h2>{g.name}</h2>
          {g.same.length > 0 && (
            <>
              <h3>Same side picked by both</h3>
              <ul className="pair-issues">
                {g.same.map((x) => (
                  <li key={`${x.aId}|${x.bId}|${x.typeId}`} className="row">
                    {who(g.key, x.aId, x.bId)} and {who(g.key, x.bId, x.aId)} both picked {chip(x.typeId)} about each other. One
                    of them probably means {chip(opposite.get(x.typeId)!)}.
                  </li>
                ))}
              </ul>
            </>
          )}
          {g.oneSided.length > 0 && (
            <>
              <h3>Only one side picked</h3>
              <ul className="pair-issues">
                {g.oneSided.map((x) => (
                  <li key={`${x.fromId}|${x.toId}|${x.typeId}`} className="row">
                    {who(g.key, x.fromId, x.toId)} picked {chip(x.typeId)} about {who(g.key, x.toId, x.fromId)}, who has no{" "}
                    {chip(x.missingId)} back.
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      ))}
    </main>
  );
}
