import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { isCurrentMonth, monthLabel, resolveMonth } from "@/lib/months";
import { getFactionEntries, getParticipants, getRelationTypes, listMonthKeys, toGridRow } from "@/lib/data";
import { canEditCharacter } from "@/lib/perms";
import { allSects, requireSect } from "@/lib/sects";
import { Grid } from "@/components/Grid";
import { Legend } from "@/components/Legend";
import { MonthPicker } from "@/components/MonthPicker";

/** This sect's own page: what its members think of each sect. */
export default async function SectViewsPage({
  params,
  searchParams,
}: {
  params: Promise<{ sect: string }>;
  searchParams: Promise<{ m?: string }>;
}) {
  const user = await requireUser();
  const sect = await requireSect(user, (await params).sect);
  const monthKey = await resolveMonth(db, (await searchParams).m);
  const [months, chars, entries, types, sects] = await Promise.all([
    listMonthKeys(),
    getParticipants(monthKey, sect.id),
    getFactionEntries(monthKey, sect.id),
    getRelationTypes(),
    allSects(),
  ]);
  const labels = Object.fromEntries(months.map((m) => [m, monthLabel(m)]));

  return (
    <main className="wide">
      <div className="row page-head" style={{ marginBottom: ".75rem" }}>
        <h1 style={{ margin: 0 }}>
          {sect.name} on the sects<span className="h1-month"> — {monthLabel(monthKey)}</span>
        </h1>
        <MonthPicker months={months} value={monthKey} labels={labels} />
        {!isCurrentMonth(monthKey) && <span className="notice small">Past month: read only.</span>}
      </div>
      {/* on phones the legend sits in the table's "Colours & filters" panel instead */}
      <div className="legend-page" style={{ marginBottom: ".75rem" }}>
        <Legend types={types} />
      </div>
      <Grid
        kind="faction"
        base={`/s/${sect.slug}`}
        monthKey={monthKey}
        rows={chars.map(toGridRow(user.id))}
        cols={sects.map((f) => ({ id: f.id, name: f.name }))}
        entries={entries}
        types={types}
        userId={user.id}
        editableIds={chars.filter((c) => canEditCharacter(user, c, sect.id, monthKey)).map((c) => c.id)}
      />
    </main>
  );
}
