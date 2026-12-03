import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { isCurrentMonth, monthLabel, resolveMonth } from "@/lib/months";
import { getEntries, getFactionEntries, getParticipants, getRelationTypes, listMonthKeys, nameSelect } from "@/lib/data";
import { canEditCharacter, canManageCharacter, currentSectIds, isCurrentIn, isSectAdmin } from "@/lib/perms";
import { allSects, requireSect } from "@/lib/sects";
import { CharacterName } from "@/components/CharacterName";
import { EntryEditor } from "@/components/EntryEditor";
import { EntryView } from "@/components/EntryView";
import { MonthPicker } from "@/components/MonthPicker";
import { ParticipationToggle } from "@/components/ParticipationToggle";
import { StyleEditor } from "@/components/StyleEditor";
import { CharacterStats } from "@/components/CharacterStats";
import { characterStats } from "@/lib/stats";
import { updateCharacter } from "@/app/actions";

export default async function CharacterPage({
  params,
  searchParams,
}: {
  params: Promise<{ sect: string; id: string }>;
  searchParams: Promise<{ m?: string }>;
}) {
  const user = await requireUser();
  const { sect: slug, id } = await params;
  const sect = await requireSect(user, slug);
  const base = `/s/${sect.slug}`;
  const monthKey = await resolveMonth(db, (await searchParams).m);
  // only what this page shows: in particular not the sect a character moved to
  const ch = await db.character.findUnique({
    where: { id },
    select: {
      ...nameSelect,
      playerHint: true,
      owner: { select: { displayName: true } },
      memberships: { where: { sectId: sect.id }, select: { sectId: true } },
    },
  });
  // only characters on this sect's list exist here
  if (!ch || ch.memberships.length === 0) notFound();

  const [months, participants, entries, fEntries, types, sects] = await Promise.all([
    listMonthKeys(),
    getParticipants(monthKey, sect.id),
    getEntries(monthKey, sect.id),
    getFactionEntries(monthKey, sect.id),
    getRelationTypes(),
    allSects(),
  ]);
  const typeById = new Map(types.map((t) => [t.id, t]));
  const playing = participants.some((p) => p.id === ch.id);
  const mayEdit = canEditCharacter(user, ch, sect.id, monthKey);
  const editable = mayEdit && playing;
  const others = participants.filter((p) => p.id !== ch.id);
  const labels = Object.fromEntries(months.map((m) => [m, monthLabel(m)]));
  const isOwner = ch.ownerId === user.id;
  const left = !isCurrentIn(ch, sect.id); // only admins of this sect are told
  const leftFor =
    left && isSectAdmin(user, sect.id)
      ? sects
          .filter((s) => currentSectIds(ch).includes(s.id))
          .map((s) => s.name)
          .join(" and ")
      : "";
  const style = {
    name: ch.name,
    nameFont: ch.nameFont,
    nameSize: ch.nameSize,
    nameBold: ch.nameBold,
    nameItalic: ch.nameItalic,
    nameColor: ch.nameColor,
    nameBg: ch.nameBg,
    status: ch.status,
    kind: ch.kind,
  };

  return (
    <main>
      <div className="row">
        <CharacterName c={style} scale={1.2} maxPx={56} />
        <span className="spacer" />
        <MonthPicker months={months} value={monthKey} labels={labels} />
      </div>
      <p className="muted">
        Played by {ch.owner ? ch.owner.displayName : ch.playerHint ? `${ch.playerHint} (not linked to a Discord account yet)` : "nobody yet"}
        {ch.status !== "ACTIVE" && ` · ${ch.status === "DEAD" ? "Deceased" : "Retired"}`}
        {isOwner && " · this is your character"}
      </p>
      {left && isSectAdmin(user, sect.id) && (
        <p className="notice small">
          Admin note: {ch.name} has left for {leftFor || "no sect"}. Players of {sect.name} still see them here as before; their own
          entries here are frozen. You can take them off this sect&apos;s list on the Admin page.
        </p>
      )}

      {canManageCharacter(user, ch) && !left && (
        // at the top but folded away: the entries below get long
        <details className="card style-box">
          <summary>Name and style</summary>
          <div style={{ marginTop: ".75rem" }}>
            <StyleEditor action={updateCharacter} id={ch.id} initial={style} submitLabel="Save style" />
          </div>
        </details>
      )}

      {isOwner && playing && (
        <CharacterStats
          stats={characterStats(entries, types, new Set(participants.map((p) => p.id)), ch.id)}
          chars={participants}
          base={base}
          monthKey={monthKey}
        />
      )}

      <div className="row">
        {playing ? <span>Playing in {monthLabel(monthKey)}.</span> : <span className="muted">Not playing in {monthLabel(monthKey)}.</span>}
        {mayEdit && (
          <ParticipationToggle characterId={ch.id} sectId={sect.id} monthKey={monthKey} on={playing} label={monthLabel(monthKey)} />
        )}
        {!isCurrentMonth(monthKey) && !isSectAdmin(user, sect.id) && <span className="notice small">Past month: read only.</span>}
      </div>

      {playing && (
        <>
          <h2>How they see themself</h2>
          <div id={`to-${ch.id}`}>
            {editable ? (
              <EntryEditor
                sectId={sect.id}
                monthKey={monthKey}
                target={{ kind: "character", fromId: ch.id, toId: ch.id }}
                initial={entries[`${ch.id}|${ch.id}`]}
                types={types}
              />
            ) : (
              <EntryView e={entries[`${ch.id}|${ch.id}`]} typeById={typeById} />
            )}
          </div>

          <h2>What they think of others</h2>
          {others.length === 0 && <p className="muted">Nobody else is playing this month.</p>}
          {others.map((o) => (
            <div className="entry" key={o.id} id={`to-${o.id}`}>
              <div className="who stack">
                <Link prefetch={false} href={`${base}/c/${o.id}?m=${monthKey}`}>
                  <CharacterName c={o} scale={0.8} maxPx={26} />
                </Link>
                <div className="small">
                  <Link prefetch={false} href={`${base}/history?from=${ch.id}&to=${o.id}`}>history</Link>
                </div>
              </div>
              {editable ? (
                <EntryEditor
                  sectId={sect.id}
                  monthKey={monthKey}
                  target={{ kind: "character", fromId: ch.id, toId: o.id }}
                  initial={entries[`${ch.id}|${o.id}`]}
                  types={types}
                />
              ) : (
                <EntryView e={entries[`${ch.id}|${o.id}`]} typeById={typeById} />
              )}
            </div>
          ))}

          <h2>On the sects</h2>
          {sects.map((f) => (
            <div className="entry" key={f.id} id={`sect-${f.id}`}>
              <div className="who">
                <strong>{f.name}</strong>
              </div>
              {editable ? (
                <EntryEditor
                  sectId={sect.id}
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
                  <Link prefetch={false} href={`${base}/c/${o.id}?m=${monthKey}`}>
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

    </main>
  );
}
