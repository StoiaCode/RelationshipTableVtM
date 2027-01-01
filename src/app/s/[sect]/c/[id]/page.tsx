import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { isCurrentMonth, monthLabel, resolveMonth } from "@/lib/months";
import { getEntries, getFactionEntries, getParticipants, getRelationTypes, listMonthKeys, nameSelect } from "@/lib/data";
import { canEditCharacter, canManageCharacter, currentSectIds, isAdminOfCharacter, isCurrentIn, isSectAdmin } from "@/lib/perms";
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
import { crossLite, crossMonth, sectLabel, seesCross, shareSect, type CrossChar, type CrossMonth } from "@/lib/cross";
import { searchText } from "@/lib/search";
import { CollapsibleSect, SearchScope } from "@/components/ListSearch";
import { CrossOptInToggle, CrossRevealButton } from "@/components/CrossToggles";
import { AskAboutEntry, QuestionNote } from "@/components/EntryQuestion";
import { CROSS_SCOPE, queriesOf, queryState } from "@/lib/queries";
import type { EntryLite, RelType } from "@/lib/data";
import { TitleList } from "@/components/Titles";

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
      crossOptIn: true,
      hidePlayer: true,
      owner: { select: { displayName: true } },
      memberships: { where: { sectId: sect.id }, select: { sectId: true } },
    },
  });
  // only characters on this sect's list exist here
  if (!ch || ch.memberships.length === 0) notFound();

  const manageTitles = canManageCharacter(user, ch) || isSectAdmin(user, sect.id);
  const [months, participants, entries, fEntries, types, sects, titles] = await Promise.all([
    listMonthKeys(),
    getParticipants(monthKey, sect.id),
    getEntries(monthKey, sect.id),
    getFactionEntries(monthKey, sect.id),
    getRelationTypes(),
    allSects(),
    // titles won in this sect only: others could give away where else the character is
    db.title.findMany({
      where: { characterId: ch.id, sectId: sect.id, ...(manageTitles ? {} : { hidden: false }) },
      orderBy: [{ monthKey: "desc" }, { title: "asc" }],
      select: { id: true, title: true, monthKey: true, count: true, shared: true, hidden: true },
    }),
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
  // cross-sect opinions: only for players who take part (or admins), and not in a sect the character left
  const crossShown = playing && !left && (await seesCross(user, sect.id));
  const x: CrossMonth | null = crossShown ? await crossMonth(monthKey) : null;
  const sectName = new Map(sects.map((s) => [s.id, s.name]));
  const sectOrder = new Map(sects.map((s, i) => [s.id, i]));
  const inCross = !!x && ch.crossOptIn && x.byId.has(ch.id);
  const crossActive = !!x && x.active.has(ch.id);
  // what this character thinks of other sects' characters: everyone they could write about when editing,
  // otherwise the opinions that show
  const crossOut: { o: CrossChar; e?: EntryLite }[] = !x
    ? []
    : editable && inCross
      ? x.open
          .filter((o) => o.id !== ch.id && !shareSect(o, ch))
          .map((o) => {
            const e = x.valid.find((v) => v.fromId === ch.id && v.toId === o.id);
            return { o, e: e && crossLite(user, e, x.byId) };
          })
      : x.shown.filter((e) => e.fromId === ch.id).map((e) => ({ o: x.byId.get(e.toId)!, e: crossLite(user, e, x.byId) }));
  const crossGroups = groupBySect(crossOut, sectName, sectOrder);
  const crossIn = x ? x.shown.filter((e) => e.toId === ch.id) : [];
  // the other character's opinion about this one, if this viewer may read it (for paired types)
  const theirCross = (oId: string) => {
    const r = x?.valid.find((v) => v.fromId === oId && v.toId === ch.id);
    const lite = r && crossLite(user, r, x!.byId);
    return lite && !lite.hidden ? lite.typeIds : undefined;
  };
  const mayReveal = ch.ownerId === user.id || user.isAdmin;
  // "What?" questions: only between the two players, and only about this month's entries
  const asking = isOwner && isCurrentMonth(monthKey);
  const queries = asking ? await queriesOf(monthKey, [sect.id, CROSS_SCOPE], ch.id) : new Map();
  const ask = (scope: string, o: { id: string; name: string; ownerId: string | null }, typeIds: string[]) =>
    asking &&
    o.ownerId !== user.id && (
      <AskAboutEntry
        monthKey={monthKey}
        scope={scope}
        fromId={o.id}
        toId={ch.id}
        writer={o.name}
        state={queryState(queries.get(`${scope}|${o.id}|${ch.id}`))}
        noPlayer={!o.ownerId}
        paired={typeIds.some((t) => typeById.get(t)?.oppositeId)}
      />
    );
  // an open question about one of this character's entries, for its writer
  const asked = (scope: string, o: { id: string; name: string }) => {
    const q = asking ? queries.get(`${scope}|${ch.id}|${o.id}`) : undefined;
    return q && !q.closedAt ? <QuestionNote queryId={q.id} asker={o.name} reason={q.reason} /> : null;
  };
  const unrevealed = crossIn.filter((r) => !r.revealed).length;
  // opinions from other sects about this character: at the top for the player who decides whether to
  // reveal them, under "What others think of them" for everyone else
  const crossInList = (
    <>
      {mayReveal && crossIn.some((r) => !r.revealed) && (
        <p className="notice warn small">
          <strong>Before you reveal:</strong> everyone in both sects who takes part can read a revealed opinion. Don&apos;t
          reveal anything that could be used out of character (secrets, plans, things your character would never say aloud).
          When in doubt, leave it hidden.
        </p>
      )}
      {crossIn.map((r) => {
        const o = x!.byId.get(r.fromId)!;
        return (
          <div className="entry" key={o.id} id={`xfrom-${o.id}`}>
            <div className="who stack">
              <CharacterName c={o} scale={0.8} maxPx={26} />
              <div className="small muted">{sectLabel(o, sectName)}</div>
            </div>
            <div className="stack">
              <CrossEntryView e={crossLite(user, r, x!.byId)} about={ch.name} typeById={typeById} />
              {mayReveal && (
                <div className="row">
                  <CrossRevealButton monthKey={monthKey} fromId={r.fromId} toId={r.toId} revealed={r.revealed} />
                  <span className="small muted">
                    {r.revealed
                      ? "Everyone who sees this cell can read it."
                      : "Only you and its writer's player can read it; others see that there is an opinion."}
                  </span>
                </div>
              )}
              {ask(CROSS_SCOPE, o, crossLite(user, r, x!.byId).typeIds)}
            </div>
          </div>
        );
      })}
    </>
  );
  const ownTexts = others.map((o) => searchText(o.name));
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
        {/* a hidden player is shown only to the player and admins */}
        {!ch.hidePlayer || isOwner || isAdminOfCharacter(user, ch) ? (
          <>
            Played by{" "}
            {ch.owner ? ch.owner.displayName : ch.playerHint ? `${ch.playerHint} (not linked to a Discord account yet)` : "nobody yet"}
            {ch.hidePlayer && " (hidden from other players)"}
          </>
        ) : (
          "Player not shown"
        )}
        {ch.status !== "ACTIVE" && ` · ${ch.status === "DEAD" ? "Deceased" : "Retired"}`}
        {isOwner && " · this is your character"}
      </p>
      <TitleList titles={titles} manage={manageTitles} />
      {left && isSectAdmin(user, sect.id) && (
        <p className="notice small">
          Admin note: {ch.name} has left for {leftFor || "no sect"}. Players of {sect.name} see them in the table until the month they
          left in ends; their own entries here are frozen. You can take them off this sect&apos;s list on the Admin page.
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
          {crossIn.length > 0 && mayReveal && (
            <CollapsibleSect
              heading="h2"
              storageKey="char-cross-in"
              className="cross-in"
              texts={[]}
              title={
                <>
                  From other sects{" "}
                  <span className="small muted">
                    {crossIn.length} opinion{crossIn.length === 1 ? "" : "s"}
                    {unrevealed > 0 && ` · ${unrevealed} not revealed`}
                  </span>
                </>
              }
            >
              {crossInList}
            </CollapsibleSect>
          )}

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
          {canManageCharacter(user, ch) && !left && (
            <div className="notice row cross-optin">
              <span className="small">
                {ch.crossOptIn ? (
                  <>
                    {ch.name} takes part in cross-sect opinions
                    {x && !crossActive && ". They show up in the cross-sect tables once they have written about someone of another sect"}.
                  </>
                ) : (
                  <>
                    Cross-sect opinions are off for {ch.name}. Turned on, {ch.name} can write about characters of other sects that take
                    part, and they about {ch.name}; those sects then see {ch.name}&apos;s name and sect.
                  </>
                )}
              </span>
              <span className="spacer" />
              <CrossOptInToggle characterId={ch.id} name={ch.name} on={ch.crossOptIn} />
            </div>
          )}
          <SearchScope
            placeholder="Search characters"
            texts={[...ownTexts, ...crossGroups.flatMap((g) => g.items.map((i) => searchText(i.o.name)))]}
          >
            <CollapsibleSect storageKey={`char-own-${sect.id}`} title={sect.name} texts={ownTexts}>
              {others.length === 0 && <p className="muted">Nobody else is playing this month.</p>}
              {others.map((o) => (
                <div className="entry" key={o.id} id={`to-${o.id}`} data-search={searchText(o.name)}>
                  <div className="who stack">
                    <Link prefetch={false} href={`${base}/c/${o.id}?m=${monthKey}`}>
                      <CharacterName c={o} scale={0.8} maxPx={26} />
                    </Link>
                    <div className="small">
                      <Link prefetch={false} href={`${base}/history?from=${ch.id}&to=${o.id}`}>history</Link>
                    </div>
                  </div>
                  <div className="stack">
                    {asked(sect.id, o)}
                    {editable ? (
                      <EntryEditor
                        sectId={sect.id}
                        monthKey={monthKey}
                        target={{ kind: "character", fromId: ch.id, toId: o.id }}
                        initial={entries[`${ch.id}|${o.id}`]}
                        types={types}
                        names={{ me: ch.name, them: o.name }}
                        theirTypeIds={entries[`${o.id}|${ch.id}`]?.typeIds}
                      />
                    ) : (
                      <EntryView e={entries[`${ch.id}|${o.id}`]} typeById={typeById} />
                    )}
                  </div>
                </div>
              ))}
            </CollapsibleSect>
            {crossGroups.map((g) => (
              <CollapsibleSect
                key={g.key}
                storageKey={`char-cross-${g.key}`}
                title={
                  <>
                    {g.label} <span className="small muted">other sect</span>
                  </>
                }
                texts={g.items.map((i) => searchText(i.o.name))}
              >
                {g.items.map(({ o, e }) => (
                  <div className="entry" key={o.id} id={`x-${o.id}`} data-search={searchText(o.name)}>
                    <div className="who stack">
                      <CharacterName c={o} scale={0.8} maxPx={26} />
                      {editable && inCross && !x!.active.has(o.id) && (
                        <div className="small muted">Not in the tables until they write something themself.</div>
                      )}
                    </div>
                    <div className="stack">
                      {asked(CROSS_SCOPE, o)}
                      {editable && inCross ? (
                        <EntryEditor
                          sectId={sect.id}
                          monthKey={monthKey}
                          target={{ kind: "cross", fromId: ch.id, toId: o.id }}
                          initial={e}
                          types={types}
                          names={{ me: ch.name, them: o.name }}
                          theirTypeIds={theirCross(o.id)}
                        />
                      ) : (
                        <CrossEntryView e={e} about={o.name} typeById={typeById} />
                      )}
                    </div>
                  </div>
                ))}
              </CollapsibleSect>
            ))}
          </SearchScope>

          <CollapsibleSect heading="h2" storageKey="char-on-sects" title="On the sects" texts={[]}>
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
          </CollapsibleSect>

          <CollapsibleSect heading="h2" storageKey="char-from-others" title="What others think of them" texts={[]}>
            {others.map((o) => {
              const e = entries[`${o.id}|${ch.id}`];
              if (!e) return null;
              return (
                <div className="entry" key={o.id} id={`from-${o.id}`}>
                  <div className="who">
                    <Link prefetch={false} href={`${base}/c/${o.id}?m=${monthKey}`}>
                      <CharacterName c={o} scale={0.8} maxPx={26} />
                    </Link>
                  </div>
                  <div className="stack">
                    <EntryView e={e} typeById={typeById} />
                    {ask(sect.id, o, e.typeIds)}
                  </div>
                </div>
              );
            })}
            {!others.some((o) => entries[`${o.id}|${ch.id}`]) && (
              <p className="muted">Nobody {crossIn.length > 0 ? `in ${sect.name} ` : ""}has written about them yet.</p>
            )}

            {crossIn.length > 0 && !mayReveal && (
              <>
                <h3>From other sects</h3>
                {crossInList}
              </>
            )}
          </CollapsibleSect>
        </>
      )}

    </main>
  );
}

/** A cross-sect opinion for someone who can't edit it: hidden ones only say that there is one. */
function CrossEntryView({ e, about, typeById }: { e?: EntryLite; about: string; typeById: Map<string, RelType> }) {
  if (e?.hidden)
    return <p className="muted masked-note">Has an opinion about {about}. It stays hidden until {about}&apos;s player reveals it.</p>;
  return (
    <div className="stack">
      {e?.revealed && <span className="small muted">Revealed by {about}&apos;s player.</span>}
      <EntryView e={e} typeById={typeById} />
    </div>
  );
}

/** Characters of other sects, grouped by their sect (or pair of sects), in the sects' order. */
function groupBySect<T extends { o: CrossChar }>(items: T[], sectName: Map<string, string>, sectOrder: Map<string, number>) {
  const groups = new Map<string, { key: string; label: string; rank: number; items: T[] }>();
  for (const it of items) {
    const ids = [it.o.sectId, it.o.secondSectId].filter((id): id is string => !!id);
    const key = ids.join("+");
    const g = groups.get(key) ?? { key, label: sectLabel(it.o, sectName), rank: Math.min(...ids.map((id) => sectOrder.get(id) ?? 99)) * 100 + ids.length, items: [] };
    g.items.push(it);
    groups.set(key, g);
  }
  return [...groups.values()].sort((a, b) => a.rank - b.rank || a.label.localeCompare(b.label));
}
