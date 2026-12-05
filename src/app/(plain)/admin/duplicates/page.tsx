import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { monthLabel } from "@/lib/months";
import { nameSelect } from "@/lib/data";
import { allSects } from "@/lib/sects";
import { currentSectIds } from "@/lib/perms";
import { plainName } from "@/lib/lookalikes";
import { findDuplicates, REASON_TEXT } from "@/lib/duplicates";
import { planMerge, type Collision } from "@/lib/merge";
import { CharacterName } from "@/components/CharacterName";
import { ActionForm } from "@/components/ActionForm";
import { adminMergeCharacters, adminNotDuplicate } from "@/app/actions";

export const metadata = { title: "Duplicate characters" };

const loadChars = () =>
  db.character.findMany({
    orderBy: [{ name: "asc" }],
    select: {
      ...nameSelect,
      playerHint: true,
      createdAt: true,
      owner: { select: { displayName: true, username: true } },
      memberships: { select: { sectId: true } },
      _count: { select: { entriesFrom: true, entriesTo: true, crossFrom: true } },
    },
  });
type Char = Awaited<ReturnType<typeof loadChars>>[number];

/**
 * Admins of everything: characters that may be the same one twice, and merging one into the other.
 * With ?keep=&drop= it shows what a merge would do, and the form to do it.
 */
export default async function DuplicatesPage({ searchParams }: { searchParams: Promise<{ keep?: string; drop?: string }> }) {
  await requireAdmin();
  const { keep: keepId, drop: dropId } = await searchParams;
  const [chars, sects, skipped, played] = await Promise.all([
    loadChars(),
    allSects(),
    db.notDuplicate.findMany({ select: { aId: true, bId: true } }),
    db.participation.groupBy({ by: ["characterId", "monthKey"] }),
  ]);
  const sectName = new Map(sects.map((s) => [s.id, s.name]));
  const byId = new Map(chars.map((c) => [c.id, c]));
  const months = new Map<string, number>();
  for (const p of played) months.set(p.characterId, (months.get(p.characterId) ?? 0) + 1);

  const player = (c: Char) => {
    if (c.owner) return `${plainName(c.owner.displayName) ?? c.owner.displayName} (@${c.owner.username})`;
    return c.playerHint ? `${c.playerHint} (from the spreadsheet)` : "nobody";
  };
  const sectLine = (c: Char) => {
    const now = currentSectIds(c);
    const left = c.memberships.map((m) => m.sectId).filter((id) => !now.includes(id));
    return (
      <>
        {now.length ? now.map((id) => sectName.get(id)).join(" and ") : "no sect"}
        {left.length > 0 && <span className="muted"> · left {left.map((id) => sectName.get(id)).join(", ")}</span>}
      </>
    );
  };
  // the character page in their current sect, or else one they were in
  const slugFor = (c: Char) => {
    const id = currentSectIds(c)[0] ?? c.memberships[0]?.sectId;
    return sects.find((s) => s.id === id)?.slug;
  };
  const card = (c: Char) => (
    <div className="stack dup-card">
      {slugFor(c) ? (
        <Link href={`/s/${slugFor(c)}/c/${c.id}`}>
          <CharacterName c={c} scale={0.85} maxPx={28} />
        </Link>
      ) : (
        <CharacterName c={c} scale={0.85} maxPx={28} />
      )}
      <div className="small">{sectLine(c)}</div>
      <div className="small muted">
        Played by {player(c)} · {c.kind.toLowerCase()}
        {c.status !== "ACTIVE" && ` · ${c.status.toLowerCase()}`}
      </div>
      <div className="small muted">
        {months.get(c.id) ?? 0} month{months.get(c.id) === 1 ? "" : "s"} played · wrote {c._count.entriesFrom + c._count.crossFrom} entries ·{" "}
        {c._count.entriesTo} about them · added {c.createdAt.toLocaleDateString("de-DE")}
      </div>
    </div>
  );

  // equal names need more to tell them apart in a list: sect, player, months played, when added
  const optionLabel = (c: Char) => {
    const sect = currentSectIds(c).map((id) => sectName.get(id)).join(" and ") || "no sect";
    const who = c.owner ? `@${c.owner.username}` : c.playerHint || "nobody";
    const twin = chars.some((o) => o.id !== c.id && o.name === c.name);
    const n = months.get(c.id) ?? 0;
    const extra = twin ? ` · ${n} month${n === 1 ? "" : "s"} · added ${c.createdAt.toLocaleDateString("de-DE")}` : "";
    return `${c.name} — ${sect} · ${who}${extra}`;
  };

  const keep = keepId ? byId.get(keepId) : undefined;
  const drop = dropId ? byId.get(dropId) : undefined;

  if (keep && drop && keep.id !== drop.id) {
    const plan = await planMerge(db, keep.id, drop.id);
    const ownerClash = keep.ownerId && drop.ownerId && keep.ownerId !== drop.ownerId;
    const options = [...new Set([...currentSectIds(keep), ...currentSectIds(drop)])];
    const allSectsAfter = new Set([...keep.memberships, ...drop.memberships].map((m) => m.sectId));
    const what = (c: Collision) => {
      const other = c.otherId ? (c.kind === "sectPage" ? sectName.get(c.otherId) : byId.get(c.otherId)?.name) ?? "?" : null;
      if (c.kind === "sectPage") return `Opinion of ${other}`;
      if (!other) return "Self-description";
      return c.direction === "by" ? `About ${other}` : `${other} about them`;
    };
    return (
      <main>
        <p className="small">
          <Link href="/admin/duplicates">← All possible duplicates</Link>
        </p>
        <h1>Merge two characters</h1>
        <div className="dup-pair">
          <div>
            <div className="small muted">Stays</div>
            {card(keep)}
          </div>
          <div>
            <div className="small muted">Is merged in and deleted</div>
            {card(drop)}
          </div>
        </div>
        <p className="small">
          <Link href={`/admin/duplicates?keep=${drop.id}&drop=${keep.id}`}>Swap: keep the other one instead</Link>
        </p>

        <h2>What happens</h2>
        <ul>
          <li>
            {keep.name} keeps their name, style, kind and status. {drop.name}&apos;s entries, sect-page opinions, cross-sect opinions, months
            and titles move to {keep.name}: {plan.moved} entr{plan.moved === 1 ? "y" : "ies"}, {plan.participations} more month
            {plan.participations === 1 ? "" : "s"} in a table, {plan.titles} title{plan.titles === 1 ? "" : "s"}.
          </li>
          <li>
            {plan.collisions.length === 0
              ? "No entries collide."
              : `${plan.collisions.length} time${plan.collisions.length === 1 ? "" : "s"} both have an entry in the same place: the one edited last stays (listed below).`}
          </li>
          {plan.between > 0 && (
            <li>
              {plan.between} entr{plan.between === 1 ? "y" : "ies"} the two wrote about each other {plan.between === 1 ? "is" : "are"} dropped.
            </li>
          )}
          <li>Open &ldquo;What?&rdquo; questions and Updates notices about {drop.name} are deleted.</li>
          <li>
            Player:{" "}
            {ownerClash ? (
              <strong>they belong to different players. Give both the same player (or none) on the Admin page first.</strong>
            ) : (
              player(keep.owner ? keep : drop)
            )}
          </li>
          <li>This can&apos;t be undone.</li>
        </ul>

        {plan.collisions.length > 0 && (
          <div className="table-scroll">
            <table className="plain">
              <thead>
                <tr>
                  <th>Month</th>
                  <th>Where</th>
                  <th>Entry</th>
                  <th>Stays</th>
                </tr>
              </thead>
              <tbody>
                {plan.collisions.map((c, i) => (
                  <tr key={i}>
                    <td>{monthLabel(c.monthKey)}</td>
                    <td>{c.kind === "cross" ? "Cross-sect" : `${sectName.get(c.sectId!)}${c.kind === "sectPage" ? " sect page" : ""}`}</td>
                    <td>{what(c)}</td>
                    <td>{c.keptFrom === "keep" ? keep.name : drop.name}&apos;s (edited last)</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {!ownerClash && (
          <ActionForm action={adminMergeCharacters} className="card stack" style={{ marginTop: "1rem" }}>
            <input type="hidden" name="keep" value={keep.id} />
            <input type="hidden" name="drop" value={drop.id} />
            {options.length > 0 && (
              <div className="row">
                <label>
                  Current sect{" "}
                  <select name="sectId" defaultValue={keep.sectId ?? options[0]}>
                    {options.map((id) => (
                      <option key={id} value={id}>
                        {sectName.get(id)}
                      </option>
                    ))}
                  </select>
                </label>
                {keep.kind !== "KINDRED" && options.length > 1 && (
                  <label>
                    Second sect{" "}
                    <select name="secondSectId" defaultValue={keep.secondSectId ?? ""}>
                      <option value="">none</option>
                      {options.map((id) => (
                        <option key={id} value={id}>
                          {sectName.get(id)}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </div>
            )}
            <p className="small muted">
              Afterwards {keep.name} is on the list of {[...allSectsAfter].map((id) => sectName.get(id)).join(", ") || "no sect"}. A sect
              that isn&apos;t picked as current counts as one they left: their rows there stay, frozen.
            </p>
            <div className="row">
              <input name="confirm" placeholder="type MERGE" size={12} autoComplete="off" />
              <button className="danger" type="submit">
                Merge {drop.name} into {keep.name}
              </button>
            </div>
          </ActionForm>
        )}
      </main>
    );
  }

  const pairs = findDuplicates(chars, new Set(skipped.map((s) => `${s.aId}|${s.bId}`)));
  return (
    <main>
      <p className="small">
        <Link href="/admin">← Admin</Link>
      </p>
      <h1>Duplicate characters</h1>
      <p className="muted">
        Characters whose names are the same once case, accents and look-alike letters are ignored, where one name is part of the other
        (&ldquo;Myron&rdquo; and &ldquo;Myron Berners&rdquo;), or that are a typo or two apart. Nothing changes until you merge.
      </p>

      <form className="row card" method="get">
        <strong>Pick two yourself</strong>
        <select name="keep" required defaultValue="">
          <option value="" disabled>
            keep…
          </option>
          {chars.map((c) => (
            <option key={c.id} value={c.id}>
              {optionLabel(c)}
            </option>
          ))}
        </select>
        <select name="drop" required defaultValue="">
          <option value="" disabled>
            merge in…
          </option>
          {chars.map((c) => (
            <option key={c.id} value={c.id}>
              {optionLabel(c)}
            </option>
          ))}
        </select>
        <button type="submit">Show what a merge does</button>
      </form>

      <h2>
        Possible duplicates <span className="muted small">{pairs.length}</span>
      </h2>
      {pairs.length === 0 && <p className="muted">None found.</p>}
      <div className="stack">
        {pairs.map(({ a, b, reason }) => (
          <section key={`${a.id}|${b.id}`} className="card stack">
            <div className="small muted">{REASON_TEXT[reason]}</div>
            <div className="dup-pair">
              {[
                [a, b],
                [b, a],
              ].map(([k, d]) => (
                // the button sits under the character it keeps: with two equal names, the place is what tells them apart
                <div key={k.id} className="stack dup-side">
                  {card(k)}
                  <div>
                    <Link className="btn small-btn" href={`/admin/duplicates?keep=${k.id}&drop=${d.id}`}>
                      Keep this one, merge the other in…
                    </Link>
                  </div>
                </div>
              ))}
            </div>
            <div className="row">
              <span className="spacer" />
              <ActionForm action={adminNotDuplicate} className="row">
                <input type="hidden" name="a" value={a.id} />
                <input type="hidden" name="b" value={b.id} />
                <button type="submit" className="small-btn">
                  Not the same
                </button>
              </ActionForm>
            </div>
          </section>
        ))}
      </div>
    </main>
  );
}
