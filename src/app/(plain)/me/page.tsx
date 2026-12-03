import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { currentMonthKey, ensureMonth, monthLabel } from "@/lib/months";
import { allSects } from "@/lib/sects";
import { CharacterName } from "@/components/CharacterName";
import { ParticipationToggle } from "@/components/ParticipationToggle";
import { StyleEditor } from "@/components/StyleEditor";
import { changeSect, createCharacter } from "@/app/actions";
import { ActionForm } from "@/components/ActionForm";

export default async function MyCharactersPage() {
  const user = await requireUser();
  const key = currentMonthKey();
  await ensureMonth(db, key);
  const [chars, sects, exclusions] = await Promise.all([
    db.character.findMany({
      where: { ownerId: user.id },
      orderBy: [{ status: "asc" }, { name: "asc" }],
      include: { sect: true, participations: { where: { monthKey: key } } },
    }),
    allSects(),
    db.sectExclusion.findMany({ include: { a: true, b: true } }),
  ]);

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
          const playing = !!c.sectId && c.participations.some((p) => p.sectId === c.sectId);
          const href = c.sect ? `/s/${c.sect.slug}/c/${c.id}` : undefined;
          return (
            <div key={c.id} className="card row">
              {href ? (
                <Link prefetch={false} href={href}>
                  <CharacterName c={c} scale={0.9} maxPx={32} />
                </Link>
              ) : (
                <CharacterName c={c} scale={0.9} maxPx={32} />
              )}
              <span className="spacer" />
              <ActionForm action={changeSect} className="row" key={c.sectId ?? "none"}>
                <input type="hidden" name="id" value={c.id} />
                <select name="sectId" defaultValue={c.sectId ?? ""} aria-label="Sect">
                  {!c.sectId && <option value="">(no sect)</option>}
                  {sects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
                <button type="submit" title="Move the character to the chosen sect">
                  Change sect
                </button>
              </ActionForm>
              {c.sectId && (
                <span className="muted small">{playing ? `Playing in ${monthLabel(key)}` : "Not playing this month"}</span>
              )}
              {c.status === "ACTIVE" && c.sectId && (
                <ParticipationToggle characterId={c.id} sectId={c.sectId} monthKey={key} on={playing} label="this month" />
              )}
              {href && (
                <Link prefetch={false} className="btn" href={href}>
                  Open
                </Link>
              )}
            </div>
          );
        })}
      </div>
      {chars.length > 0 && (
        <p className="small muted">
          Changing sect moves the character to the new sect&apos;s table. The old sect still lists them as before and isn&apos;t told they
          left; you won&apos;t see that sect any more unless you have another character there.
        </p>
      )}

      <h2>New character</h2>
      <p className="muted small">A new character joins their sect&apos;s table for {monthLabel(key)} straight away.</p>
      <div className="card">
        <StyleEditor action={createCharacter} submitLabel="Create character">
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
          {exclusions.length > 0 && (
            <div className="small muted">
              One player can&apos;t have characters in{" "}
              {exclusions.map((x, i) => (
                <span key={`${x.aId}${x.bId}`}>
                  {i > 0 && (i === exclusions.length - 1 ? " or " : ", ")}
                  {x.a.name} and {x.b.name}
                </span>
              ))}{" "}
              at the same time.
            </div>
          )}
        </StyleEditor>
      </div>
    </main>
  );
}
