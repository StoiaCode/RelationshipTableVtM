import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { isCurrentMonth, monthLabel, resolveMonth } from "@/lib/months";
import { getFactionEntries, getParticipants, getRelationTypes, listMonthKeys } from "@/lib/data";
import { canEditCharacter } from "@/lib/perms";
import { Grid } from "@/components/Grid";
import { Legend } from "@/components/Legend";
import { MonthPicker } from "@/components/MonthPicker";

export default async function SectsPage({ searchParams }: { searchParams: Promise<{ m?: string }> }) {
  const user = await requireUser();
  const monthKey = await resolveMonth(db, (await searchParams).m);
  const [months, chars, entries, types, factions] = await Promise.all([
    listMonthKeys(),
    getParticipants(monthKey),
    getFactionEntries(monthKey),
    getRelationTypes(),
    db.faction.findMany({ orderBy: [{ sortOrder: "asc" }, { name: "asc" }] }),
  ]);
  const labels = Object.fromEntries(months.map((m) => [m, monthLabel(m)]));

  return (
    <main className="wide">
      <div className="row" style={{ marginBottom: ".75rem" }}>
        <h1 style={{ margin: 0 }}>Sects — {monthLabel(monthKey)}</h1>
        <MonthPicker months={months} value={monthKey} labels={labels} />
        {!isCurrentMonth(monthKey) && <span className="notice small">Past month: read only.</span>}
      </div>
      <div style={{ marginBottom: ".75rem" }}>
        <Legend types={types} />
      </div>
      <Grid
        kind="faction"
        monthKey={monthKey}
        rows={chars}
        cols={factions.map((f) => ({ id: f.id, name: f.name }))}
        entries={entries}
        types={types}
        userId={user.id}
        editableIds={chars.filter((c) => canEditCharacter(user, c, monthKey)).map((c) => c.id)}
      />
    </main>
  );
}
