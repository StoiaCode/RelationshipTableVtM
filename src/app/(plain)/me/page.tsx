import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { currentMonthKey, ensureMonth, monthLabel } from "@/lib/months";
import { currentSectIds } from "@/lib/perms";
import { allSects, visibleSects } from "@/lib/sects";
import { CharacterName } from "@/components/CharacterName";
import { ParticipationToggle } from "@/components/ParticipationToggle";
import { StyleEditor } from "@/components/StyleEditor";
import { addSecondSect, changeSect, createCharacter, leaveSect, setKind, setStatus } from "@/app/actions";
import { ActionForm } from "@/components/ActionForm";
import { CrossOptInSwitch, HidePlayerSwitch } from "@/components/CrossToggles";

const KINDS = [
  { value: "KINDRED", label: "Kindred" },
  { value: "GHOUL", label: "Ghoul" },
  { value: "MORTAL", label: "Mortal" },
];

const STATUSES = [
  { value: "ACTIVE", label: "Active" },
  { value: "RETIRED", label: "Retired (no longer played)" },
  { value: "DEAD", label: "Dead" },
];

export default async function MyCharactersPage() {
  const user = await requireUser();
  const key = currentMonthKey();
  await ensureMonth(db, key);
  const [chars, sects, visible, exclusions] = await Promise.all([
    db.character.findMany({
      where: { ownerId: user.id },
      orderBy: [{ status: "asc" }, { name: "asc" }],
      include: { participations: { where: { monthKey: key } } },
    }),
    allSects(),
    visibleSects(user),
    db.sectExclusion.findMany({ include: { a: true, b: true } }),
  ]);
  // retired and dead characters don't open their sect's tables, so there may be nothing to link to
  const canOpen = new Set(visible.map((s) => s.id));
  const sectById = new Map(sects.map((s) => [s.id, s]));

  return (
    <main>
      <h1>My characters</h1>
      {chars.length === 0 && (
        <p className="muted">
          You don&apos;t have any characters yet. Create one below, or ask an admin to link a character from the old spreadsheet to your
          account. The Relations and Sect views tabs open once you have a character in a sect: you see the tables of the sects your
          characters are in.
        </p>
      )}
      <div className="stack">
        {chars.map((c) => {
          const kindred = c.kind === "KINDRED";
          const mine = currentSectIds(c)
            .map((id) => sectById.get(id))
            .filter((s) => !!s);
          const opens = mine.filter((s) => canOpen.has(s.id));
          const others = sects.filter((s) => !mine.some((m) => m.id === s.id));
          const playingIn = (id: string) => c.participations.some((p) => p.sectId === id);
          const active = c.status === "ACTIVE";
          const sitting = active ? mine.filter((s) => !playingIn(s.id)) : [];
          return (
            <div key={c.id} className="card stack my-char">
              <div className="row my-char-head">
                {opens[0] ? (
                  <Link prefetch={false} href={`/s/${opens[0].slug}/c/${c.id}`} className="my-char-name">
                    <CharacterName c={c} scale={0.9} maxPx={32} />
                  </Link>
                ) : (
                  <CharacterName c={c} scale={0.9} maxPx={32} />
                )}
                <span className="spacer" />
                {opens.map((s) => (
                  <Link key={s.id} prefetch={false} className="btn primary" href={`/s/${s.slug}/c/${c.id}`}>
                    {mine.length > 1 ? `Open in ${s.name}` : "Open"}
                  </Link>
                ))}
              </div>
              <div className="small muted">
                {mine.length === 0 ? "Not in any sect yet." : mine.map((s) => s.name).join(" & ")}
                {active &&
                  mine.length > 0 &&
                  (sitting.length === 0
                    ? ` · playing in ${monthLabel(key)}`
                    : sitting.length === mine.length
                      ? " · not playing this month"
                      : ` · playing in ${mine.find((s) => playingIn(s.id))!.name} this month`)}
                {!active && ` · ${c.status === "DEAD" ? "Deceased" : "Retired"}`}
                {!active && mine.some((s) => playingIn(s.id)) && ` · in the table until the end of ${monthLabel(key)}`}
              </div>

              {/* only what needs doing: a sect to join, a month to join */}
              {mine.length === 0 && <SectPicker id={c.id} sects={others} label="Join sect" />}
              {sitting.map((s) => (
                <div key={s.id} className="row notice small">
                  <span>Not playing in {s.name} this month, and won&apos;t be in later months until they join again.</span>
                  <span className="spacer" />
                  <ParticipationToggle characterId={c.id} sectId={s.id} monthKey={key} on={false} label="this month" />
                </div>
              ))}

              <div className="my-char-switches">
                {mine.length > 0 && <CrossOptInSwitch characterId={c.id} name={c.name} on={c.crossOptIn} />}
                <HidePlayerSwitch characterId={c.id} name={c.name} on={c.hidePlayer} />
              </div>

              <details className="my-char-more">
                <summary>Status, kind, sects and month</summary>
                <div className="stack">
                  <ActionForm action={setStatus} className="row" key={`status-${c.status}`}>
                    <span className="muted small more-label">Status</span>
                    <input type="hidden" name="id" value={c.id} />
                    <select name="status" defaultValue={c.status} aria-label="Active, retired or dead">
                      {STATUSES.map((s) => (
                        <option key={s.value} value={s.value}>
                          {s.label}
                        </option>
                      ))}
                    </select>
                    <button type="submit">Save</button>
                  </ActionForm>

                  <ActionForm action={setKind} className="row" key={c.kind}>
                    <span className="muted small more-label">Kind</span>
                    <input type="hidden" name="id" value={c.id} />
                    <select name="kind" defaultValue={c.kind} aria-label="Kindred, ghoul or mortal">
                      {KINDS.map((k) => (
                        <option key={k.value} value={k.value}>
                          {k.label}
                        </option>
                      ))}
                    </select>
                    <button type="submit">Save</button>
                  </ActionForm>

                  {mine.map((s) => (
                    <div key={s.id} className="row">
                      <span className="muted small more-label">{s.name}</span>
                      {playingIn(s.id) && (
                        <ParticipationToggle characterId={c.id} sectId={s.id} monthKey={key} on label="this month" />
                      )}
                      {mine.length > 1 && (
                        <ActionForm action={leaveSect}>
                          <input type="hidden" name="id" value={c.id} />
                          <input type="hidden" name="sectId" value={s.id} />
                          <button type="submit" title={`Stop being around ${s.name}. ${s.name} keeps them in its table until the month ends.`}>
                            Leave {s.name}
                          </button>
                        </ActionForm>
                      )}
                    </div>
                  ))}

                  {mine.length > 0 && mine.length < 2 && others.length > 0 && (
                    <div className="row">
                      <span className="muted small more-label">Sect</span>
                      <SectPicker id={c.id} sects={others} label="Change sect" />
                      {!kindred && (
                        <ActionForm action={addSecondSect} className="row" key={`add-${c.sectId}`}>
                          <input type="hidden" name="id" value={c.id} />
                          <select name="sectId" defaultValue="" aria-label="Second sect" required>
                            <option value="" disabled>
                              also around…
                            </option>
                            {others.map((s) => (
                              <option key={s.id} value={s.id}>
                                {s.name}
                              </option>
                            ))}
                          </select>
                          <button type="submit" title="Keep the current sect and be around this one as well">
                            Add second sect
                          </button>
                        </ActionForm>
                      )}
                    </div>
                  )}
                </div>
              </details>
            </div>
          );
        })}
      </div>
      {chars.length > 0 && (
        <p className="small muted">
          No longer playing a character? Set their status to retired or dead. They stay in this month&apos;s table, marked as such, and
          aren&apos;t in the next month&apos;s. Past months keep them. You only see the tables of sects you have an active character
          in, and retired and dead Kindred no longer limit which sects you can have Kindred in. You can set them back to active; once a month has started without
          them, they join it with empty entries. Leaving a month takes a character out of its table straight away.
        </p>
      )}
      {chars.length > 0 && (
        <p className="small muted">
          Changing sect moves the character to the new sect&apos;s table. The old sect still shows them until the month ends and isn&apos;t told
          they left; you won&apos;t see that sect any more unless you have another character there. Ghouls and mortals can be around two sects
          at once, with their own entries in each table; Kindred are in one.
        </p>
      )}
      {chars.length > 0 && (
        <p className="small muted">
          Cross-sect opinions are opt-in, per character. A character that takes part can write about characters of other sects that take
          part too (never about their own sect), on their character page. They show up in the Cross-sect tables once they have written
          something. Each sect only sees the opinions by or about its own characters, and only the two players can read an opinion until
          the player of the character it is about reveals it. Turning it off hides everything; nothing is deleted.
        </p>
      )}

      <h2>New character</h2>
      <p className="muted small">A new character joins their sect&apos;s table for {monthLabel(key)} straight away.</p>
      <div className="card">
        <StyleEditor action={createCharacter} submitLabel="Create character">
          <div className="row">
            <label className="inline">
              Kind
              <select name="kind" defaultValue="KINDRED">
                {KINDS.map((k) => (
                  <option key={k.value} value={k.value}>
                    {k.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="inline">
              Sect
              <select name="sectId" required defaultValue="">
                <option value="" disabled>
                  choose…
                </option>
                {sects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="small muted">
            {exclusions.length > 0 && !user.isAdmin && (
              <>
                One player can&apos;t have Kindred in{" "}
                {exclusions.map((x, i) => (
                  <span key={`${x.aId}${x.bId}`}>
                    {i > 0 && (i === exclusions.length - 1 ? " or " : ", ")}
                    {x.a.name} and {x.b.name}
                  </span>
                ))}{" "}
                at the same time (retired and dead ones don&apos;t count).{" "}
              </>
            )}
            Ghouls and mortals can be around any sect, and a second one later.
          </div>
        </StyleEditor>
      </div>
    </main>
  );
}

/** Joining a sect (for a character without one) or moving to another. */
function SectPicker({ id, sects, label }: { id: string; sects: { id: string; name: string }[]; label: string }) {
  return (
    <ActionForm action={changeSect} className="row">
      <input type="hidden" name="id" value={id} />
      <select name="sectId" defaultValue="" aria-label="Sect" required>
        <option value="" disabled>
          {label === "Join sect" ? "sect…" : "move to…"}
        </option>
        {sects.map((s) => (
          <option key={s.id} value={s.id}>
            {s.name}
          </option>
        ))}
      </select>
      <button type="submit" title="Move the character to the chosen sect">
        {label}
      </button>
    </ActionForm>
  );
}
