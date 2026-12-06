/** One character's entry about another: `scope` is the sect, or "cross" for a cross-sect opinion. */
export type PairEntry = { scope: string; fromId: string; toId: string; typeIds: string[] };

/** Both picked the same type of a pair about each other (both "Domitor of"). */
export type SameSide = { scope: string; aId: string; bId: string; typeId: string };
/** One picked a type of a pair, the other wrote about them too but picked neither side. */
export type OneSided = { scope: string; fromId: string; toId: string; typeId: string; missingId: string };

/**
 * Mixed-up paired types (Sire of / Childe of) between two characters in the same table. `opposite` maps a
 * type to its other side. Characters that haven't written about each other aren't listed: that is normal.
 */
export function pairIssues(entries: PairEntry[], opposite: Map<string, string>) {
  const byKey = new Map(entries.map((e) => [`${e.scope}|${e.fromId}|${e.toId}`, e]));
  const same: SameSide[] = [];
  const oneSided: OneSided[] = [];
  for (const e of entries) {
    if (e.fromId === e.toId) continue;
    const back = byKey.get(`${e.scope}|${e.toId}|${e.fromId}`);
    if (!back) continue;
    for (const t of e.typeIds) {
      const o = opposite.get(t);
      if (!o) continue;
      if (back.typeIds.includes(t)) {
        // listed once, from the side with the smaller id
        if (e.fromId < e.toId) same.push({ scope: e.scope, aId: e.fromId, bId: e.toId, typeId: t });
      } else if (!back.typeIds.includes(o))
        oneSided.push({ scope: e.scope, fromId: e.fromId, toId: e.toId, typeId: t, missingId: o });
    }
  }
  return { same, oneSided };
}
