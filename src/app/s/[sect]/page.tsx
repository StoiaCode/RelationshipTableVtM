import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { isCurrentMonth, monthLabel, resolveMonth } from "@/lib/months";
import { getEntries, getParticipants, getRelationTypes, listMonthKeys, nameSelect, toGridRow } from "@/lib/data";
import { canEditCharacter } from "@/lib/perms";
import { requireSect } from "@/lib/sects";
import { Grid } from "@/components/Grid";
import { Legend } from "@/components/Legend";
import { MonthPicker } from "@/components/MonthPicker";
import { ParticipationToggle } from "@/components/ParticipationToggle";
import { CharacterName } from "@/components/CharacterName";

export default async function RelationsPage({
  params,
  searchParams,
}: {
  params: Promise<{ sect: string }>;
  searchParams: Promise<{ m?: string }>;
}) {
  const user = await requireUser();
  const sect = await requireSect(user, (await params).sect);
  const base = `/s/${sect.slug}`;
  const monthKey = await resolveMonth(db, (await searchParams).m);
  const current = isCurrentMonth(monthKey);
  const [months, chars, entries, types, mine] = await Promise.all([
    listMonthKeys(),
    getParticipants(monthKey, sect.id),
    getEntries(monthKey, sect.id),
    getRelationTypes(),
    db.character.findMany({
      where: { ownerId: user.id, status: "ACTIVE", OR: [{ sectId: sect.id }, { secondSectId: sect.id }] },
      select: nameSelect,
    }),
  ]);
  const playing = new Set(chars.map((c) => c.id));
  const notJoined = current ? mine.filter((c) => !playing.has(c.id)) : [];
  const labels = Object.fromEntries(months.map((m) => [m, monthLabel(m)]));

  return (
    <main className="wide">
      <div className="row page-head" style={{ marginBottom: ".75rem" }}>
        <h1 style={{ margin: 0 }}>
          {sect.name}<span className="h1-month"> — {monthLabel(monthKey)}</span>
        </h1>
        <MonthPicker months={months} value={monthKey} labels={labels} />
        {!current && <span className="notice small">Past month: read only.</span>}
      </div>

      {notJoined.length > 0 && (
        <div className="notice row" style={{ marginBottom: ".75rem" }}>
          <span>Not playing this month yet:</span>
          {notJoined.map((c) => (
            <span key={c.id} className="row">
              <CharacterName c={c} scale={0.7} maxPx={20} />
              <ParticipationToggle characterId={c.id} sectId={sect.id} monthKey={monthKey} on={false} label="this month" />
            </span>
          ))}
        </div>
      )}

      {/* on phones the legend sits in the table's "Colours & filters" panel instead */}
      <div className="legend-page" style={{ marginBottom: ".75rem" }}>
        <Legend types={types} />
      </div>

      {chars.length === 0 ? (
        <p className="muted">
          Nobody is playing in {sect.name} this month yet. <Link href="/me">Create or add a character</Link>.
        </p>
      ) : (
        <Grid
          kind="character"
          base={base}
          monthKey={monthKey}
          rows={chars.map(toGridRow(user.id))}
          cols={chars.map(toGridRow(user.id)).map((c) => ({ id: c.id, name: c.name, style: c, alias: c.alias, ownerId: c.ownerId }))}
          entries={entries}
          types={types}
          userId={user.id}
          editableIds={chars.filter((c) => canEditCharacter(user, c, sect.id, monthKey)).map((c) => c.id)}
        />
      )}
      <p className="small muted grid-note">
        Each row is that character&apos;s view of the column character; the dashed diagonal is how they see themselves.
      </p>
    </main>
  );
}
