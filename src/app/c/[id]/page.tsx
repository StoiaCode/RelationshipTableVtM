import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { isCurrentMonth, monthLabel, resolveMonth } from "@/lib/months";
import { getEntries, getFactionEntries, getParticipants, getRelationTypes, listMonthKeys } from "@/lib/data";
import { canEditCharacter, canStyleCharacter } from "@/lib/perms";
import { CharacterName } from "@/components/CharacterName";
import { EntryEditor } from "@/components/EntryEditor";
import { EntryView } from "@/components/EntryView";
import { MonthPicker } from "@/components/MonthPicker";
import { ParticipationToggle } from "@/components/ParticipationToggle";
import { StyleEditor } from "@/components/StyleEditor";
import { updateCharacter } from "@/app/actions";

export default async function CharacterPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ m?: string }>;
}) {
  const user = await requireUser();
  const { id } = await params;
  const monthKey = await resolveMonth(db, (await searchParams).m);
  const ch = await db.character.findUnique({ where: { id }, include: { owner: true } });
  if (!ch) notFound();

  const [months, participants, entries, fEntries, types, factions] = await Promise.all([
    listMonthKeys(),
    getParticipants(monthKey),
    getEntries(monthKey),
    getFactionEntries(monthKey),
    getRelationTypes(),
    db.faction.findMany({ orderBy: [{ sortOrder: "asc" }, { name: "asc" }] }),
  ]);
  const typeById = new Map(types.map((t) => [t.id, t]));
  const playing = participants.some((p) => p.id === ch.id);
  const editable = canEditCharacter(user, ch, monthKey) && playing;
  const others = participants.filter((p) => p.id !== ch.id);
  const labels = Object.fromEntries(months.map((m) => [m, monthLabel(m)]));
  const isOwner = ch.ownerId === user.id;

  return (
    <main>
      <div className="row">
        <CharacterName c={ch} scale={1.2} maxPx={56} />
        <span className="spacer" />
        <MonthPicker months={months} value={monthKey} labels={labels} />
      </div>
      <p className="muted">
        Played by {ch.owner ? ch.owner.displayName : ch.playerHint ? `${ch.playerHint} (not linked to a Discord account yet)` : "nobody yet"}
        {ch.status !== "ACTIVE" && ` · ${ch.status === "DEAD" ? "Deceased" : "Retired"}`}
        {isOwner && " · this is your character"}
      </p>

      <div className="row">
        {playing ? <span>Playing in {monthLabel(monthKey)}.</span> : <span className="muted">Not playing in {monthLabel(monthKey)}.</span>}
        {canEditCharacter(user, ch, monthKey) && (
          <ParticipationToggle characterId={ch.id} monthKey={monthKey} on={playing} label={monthLabel(monthKey)} />
        )}
        {!isCurrentMonth(monthKey) && !user.isAdmin && <span className="notice small">Past month: read only.</span>}
      </div>

      {playing && (
        <>
          <h2>How they see themself</h2>
          <div id={`to-${ch.id}`}>
            {editable ? (
              <EntryEditor monthKey={monthKey} target={{ kind: "character", fromId: ch.id, toId: ch.id }} initial={entries[`${ch.id}|${ch.id}`]} types={types} />
            ) : (
              <EntryView e={entries[`${ch.id}|${ch.id}`]} typeById={typeById} />
            )}
          </div>

          <h2>What they think of others</h2>
          {others.length === 0 && <p className="muted">Nobody else is playing this month.</p>}
          {others.map((o) => (
            <div className="entry" key={o.id} id={`to-${o.id}`}>
              <div className="who stack">
                <Link href={`/c/${o.id}?m=${monthKey}`}>
                  <CharacterName c={o} scale={0.8} maxPx={26} />
                </Link>
                <div className="small">
                  <Link href={`/history?from=${ch.id}&to=${o.id}`}>history</Link>
                </div>
              </div>
              {editable ? (
                <EntryEditor monthKey={monthKey} target={{ kind: "character", fromId: ch.id, toId: o.id }} initial={entries[`${ch.id}|${o.id}`]} types={types} />
              ) : (
                <EntryView e={entries[`${ch.id}|${o.id}`]} typeById={typeById} />
              )}
            </div>
          ))}

          <h2>On the sects</h2>
          {factions.map((f) => (
            <div className="entry" key={f.id} id={`sect-${f.id}`}>
              <div className="who">
                <strong>{f.name}</strong>
              </div>
              {editable ? (
                <EntryEditor
                  monthKey={monthKey}
                  target={{ kind: "faction", characterId: ch.id, factionId: f.id }}
                  initial={fEntries[`${ch.id}|${f.id}`]}
                  types={types}
                />
              ) : (
                <EntryView e={fEntries[`${ch.id}|${f.id}`]} typeById={typeById} />
              )}
            </div>
          ))}

          <h2>What others think of them</h2>
          {others.map((o) => {
            const e = entries[`${o.id}|${ch.id}`];
            if (!e) return null;
            return (
              <div className="entry" key={o.id}>
                <div className="who">
                  <Link href={`/c/${o.id}?m=${monthKey}`}>
                    <CharacterName c={o} scale={0.8} maxPx={26} />
                  </Link>
                </div>
                <EntryView e={e} typeById={typeById} />
              </div>
            );
          })}
          {!others.some((o) => entries[`${o.id}|${ch.id}`]) && <p className="muted">Nobody has written about them yet.</p>}
        </>
      )}

      {canStyleCharacter(user, ch) && (
        <>
          <h2>Name and style</h2>
          <div className="card">
            <StyleEditor action={updateCharacter} id={ch.id} initial={ch} submitLabel="Save style" />
          </div>
        </>
      )}
    </main>
  );
}
