import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { currentMonthKey, ensureMonth, monthLabel } from "@/lib/months";
import { CharacterName } from "@/components/CharacterName";
import { ParticipationToggle } from "@/components/ParticipationToggle";
import { StyleEditor } from "@/components/StyleEditor";
import { createCharacter } from "@/app/actions";

export default async function MyCharactersPage() {
  const user = await requireUser();
  const key = currentMonthKey();
  await ensureMonth(db, key);
  const chars = await db.character.findMany({
    where: { ownerId: user.id },
    orderBy: [{ status: "asc" }, { name: "asc" }],
    include: { participations: { where: { monthKey: key } } },
  });

  return (
    <main>
      <h1>My characters</h1>
      {chars.length === 0 && (
        <p className="muted">
          You don&apos;t have any characters yet. Create one below, or ask an admin to link a character from the old spreadsheet to your
          account.
        </p>
      )}
      <div className="stack">
        {chars.map((c) => {
          const playing = c.participations.length > 0;
          return (
            <div key={c.id} className="card row">
              <Link href={`/c/${c.id}`}>
                <CharacterName c={c} scale={0.9} maxPx={32} />
              </Link>
              <span className="spacer" />
              <span className="muted small">{playing ? `Playing in ${monthLabel(key)}` : "Not playing this month"}</span>
              {c.status === "ACTIVE" && (
                <ParticipationToggle characterId={c.id} monthKey={key} on={playing} label="this month" />
              )}
              <Link className="btn" href={`/c/${c.id}`}>
                Open
              </Link>
            </div>
          );
        })}
      </div>

      <h2>New character</h2>
      <p className="muted small">A new character joins {monthLabel(key)} straight away and appears as a row and a column in the grid.</p>
      <div className="card">
        <StyleEditor action={createCharacter} submitLabel="Create character" />
      </div>
    </main>
  );
}
