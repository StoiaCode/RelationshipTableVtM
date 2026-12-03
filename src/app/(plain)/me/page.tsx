import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { currentMonthKey, ensureMonth, monthLabel } from "@/lib/months";
import { currentSectIds } from "@/lib/perms";
import { allSects } from "@/lib/sects";
import { CharacterName } from "@/components/CharacterName";
import { ParticipationToggle } from "@/components/ParticipationToggle";
import { StyleEditor } from "@/components/StyleEditor";
import { addSecondSect, changeSect, createCharacter, leaveSect, setKind } from "@/app/actions";
import { ActionForm } from "@/components/ActionForm";
import { CrossOptInToggle } from "@/components/CrossToggles";

const KINDS = [
  { value: "KINDRED", label: "Kindred" },
  { value: "GHOUL", label: "Ghoul" },
  { value: "MORTAL", label: "Mortal" },
];

export default async function MyCharactersPage() {
  const user = await requireUser();
  const key = currentMonthKey();
  await ensureMonth(db, key);
  const [chars, sects, exclusions] = await Promise.all([
    db.character.findMany({
      where: { ownerId: user.id },
      orderBy: [{ status: "asc" }, { name: "asc" }],
      include: { participations: { where: { monthKey: key } } },
    }),
    allSects(),
    db.sectExclusion.findMany({ include: { a: true, b: true } }),
  ]);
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
          const others = sects.filter((s) => !mine.some((m) => m.id === s.id));
          return (
            <div key={c.id} className="card stack my-char">
              <div className="row">
                <CharacterName c={c} scale={0.9} maxPx={32} />
                <span className="spacer" />
                <ActionForm action={setKind} className="row" key={c.kind}>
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
              </div>

              {mine.length === 0 && <p className="muted small">Not in any sect. Pick one below.</p>}
              {mine.map((s) => {
                const playing = c.participations.some((p) => p.sectId === s.id);
                const href = `/s/${s.slug}/c/${c.id}`;
                return (
                  <div key={s.id} className="row my-sect">
                    <span className="sect-name">{s.name}</span>
                    <span className="muted small">{playing ? `Playing in ${monthLabel(key)}` : "Not playing this month"}</span>
                    <span className="spacer" />
                    {c.status === "ACTIVE" && (
                      <ParticipationToggle characterId={c.id} sectId={s.id} monthKey={key} on={playing} label="this month" />
                    )}
                    <Link prefetch={false} className="btn" href={href}>
                      Open
                    </Link>
                    {mine.length > 1 && (
                      <ActionForm action={leaveSect}>
                        <input type="hidden" name="id" value={c.id} />
                        <input type="hidden" name="sectId" value={s.id} />
                        <button type="submit" title={`Stop being around ${s.name}. ${s.name} keeps them on its list, as before.`}>
                          Leave {s.name}
                        </button>
                      </ActionForm>
                    )}
                  </div>
                );
              })}

              {mine.length > 0 && (
                <div className="row my-sect">
                  <span className="sect-name">Cross-sect opinions</span>
                  <span className="muted small">
                    {c.crossOptIn ? "On: in the cross-sect tables once they have written something" : "Off"}
                  </span>
                  <span className="spacer" />
                  <CrossOptInToggle characterId={c.id} name={c.name} on={c.crossOptIn} />
                </div>
              )}

              {mine.length < 2 && others.length > 0 && (
                <div className="row">
                  <ActionForm action={changeSect} className="row" key={`move-${c.sectId ?? "none"}`}>
                    <input type="hidden" name="id" value={c.id} />
                    <select name="sectId" defaultValue="" aria-label="Sect" required>
                      <option value="" disabled>
                        {mine.length ? "move to…" : "sect…"}
                      </option>
                      {others.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                    <button type="submit" title="Move the character to the chosen sect">
                      {mine.length ? "Change sect" : "Join sect"}
                    </button>
                  </ActionForm>
                  {!kindred && mine.length === 1 && (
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
          );
        })}
      </div>
      {chars.length > 0 && (
        <p className="small muted">
          Changing sect moves the character to the new sect&apos;s table. The old sect still lists them as before and isn&apos;t told they
          left; you won&apos;t see that sect any more unless you have another character there. Ghouls and mortals can be around two sects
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
            {exclusions.length > 0 && (
              <>
                One player can&apos;t have Kindred in{" "}
                {exclusions.map((x, i) => (
                  <span key={`${x.aId}${x.bId}`}>
                    {i > 0 && (i === exclusions.length - 1 ? " or " : ", ")}
                    {x.a.name} and {x.b.name}
                  </span>
                ))}{" "}
                at the same time.{" "}
              </>
            )}
            Ghouls and mortals can be around any sect, and a second one later.
          </div>
        </StyleEditor>
      </div>
    </main>
  );
}
