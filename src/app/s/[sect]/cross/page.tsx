import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { isCurrentMonth, monthLabel, resolveMonth } from "@/lib/months";
import { getRelationTypes, listMonthKeys, type EntryLite } from "@/lib/data";
import { crossGridRow, crossLite, crossMonth, involvesSect, sectLabel, seesCross } from "@/lib/cross";
import { isAdminOfCharacter, isCurrentIn } from "@/lib/perms";
import { allSects, requireSect } from "@/lib/sects";
import { Grid } from "@/components/Grid";
import { Legend } from "@/components/Legend";
import { MonthPicker } from "@/components/MonthPicker";
import { ViewTabs } from "@/components/ViewTabs";
import { FoldNotes } from "@/components/ListSearch";

/**
 * Opinions between this sect's characters and characters of other sects: only those written by or about
 * a character of this sect, and only for players who take part (see lib/cross).
 */
export default async function CrossPage({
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

  if (!(await seesCross(user, sect.id)))
    return (
      <main>
        <h1>{sect.name} and the other sects</h1>
        <p>
          Cross-sect opinions are opt-in. Turn them on for one of your characters in {sect.name} on{" "}
          <Link href="/me">My characters</Link> or on the character&apos;s page to see this table.
        </p>
        <p className="muted small">
          Characters that take part can write about characters of other sects that take part too, never about their own sect. A
          character shows up in the table once they have written something themself. Each sect only sees the opinions by or about its
          own characters, and an opinion stays hidden (others only see that there is one) until the player of the character it is
          about reveals it.
        </p>
      </main>
    );

  const [months, x, types, sects] = await Promise.all([listMonthKeys(), crossMonth(monthKey), getRelationTypes(), allSects()]);
  const sectName = new Map(sects.map((s) => [s.id, s.name]));
  const labels = Object.fromEntries(months.map((m) => [m, monthLabel(m)]));

  const ours = (id: string) => isCurrentIn(x.byId.get(id)!, sect.id);
  const shown = x.shown.filter((e) => involvesSect(e, sect.id, x.byId));
  // this sect's characters in the tables, and the characters of other sects they have an opinion with
  const us = x.open.filter((c) => x.active.has(c.id) && isCurrentIn(c, sect.id));
  const themIds = new Set(shown.flatMap((e) => [e.fromId, e.toId]).filter((id) => !ours(id)));
  const them = x.open.filter((c) => themIds.has(c.id));

  const entries: Record<string, EntryLite> = {};
  for (const e of shown) entries[`${e.fromId}|${e.toId}`] = crossLite(user, e, x.byId);
  const editableIds = us
    .filter((c) => isAdminOfCharacter(user, c) || (c.ownerId === user.id && current))
    .map((c) => c.id);
  const usRows = us.map((c) => crossGridRow(user, c));
  const themRows = them.map((c) => ({ ...crossGridRow(user, c), sub: sectLabel(c, sectName) }));
  const hidden = Object.values(entries).filter((e) => e.hidden).length;
  const byUs = shown.filter((e) => ours(e.fromId)).length;

  return (
    <main className="wide">
      <div className="row page-head" style={{ marginBottom: ".75rem" }}>
        <h1 style={{ margin: 0 }}>
          {sect.name} and the other sects<span className="h1-month"> — {monthLabel(monthKey)}</span>
        </h1>
        <MonthPicker months={months} value={monthKey} labels={labels} />
        {!current && <span className="notice small">Past month: read only.</span>}
      </div>
      <FoldNotes storageKey="cross-notes" title="How this page works">
        <p className="small muted">
          Only opinions by or about characters of {sect.name}. A crossed-out cell holds an opinion that only its two players can read,
          until the player of the character it is about reveals it on their character page
          {hidden > 0 ? ` (${hidden} not revealed)` : ""}. Write your own on your character&apos;s page, under &ldquo;What they think of
          others&rdquo;.
        </p>
        <p className="notice warn small">
          Reveal only what is safe to know out of character. Everyone here and in the writer&apos;s sect can read a revealed opinion, so
          reveal nothing that could be metagamed.
        </p>
      </FoldNotes>
      {/* on phones the legend sits in the table's "Colours & filters" panel instead */}
      <div className="legend-page" style={{ marginBottom: ".75rem" }}>
        <Legend types={types} />
      </div>

      {us.length === 0 || them.length === 0 ? (
        <p className="muted">
          No cross-sect opinions for {sect.name} in {monthLabel(monthKey)} yet. They show up once characters on both sides have opted
          in and written something.
        </p>
      ) : (
        <ViewTabs
          storageKey="cross-direction"
          tabs={[
            { label: `What ${sect.name} think of the other sects`, count: byUs },
            { label: `What the other sects think of ${sect.name}`, count: shown.length - byUs },
          ]}
        >
          <Grid
            kind="cross"
            base={base}
            monthKey={monthKey}
            rows={usRows}
            cols={themRows.map((c) => ({ id: c.id, name: c.name, style: c, sub: c.sub, alias: c.alias, ownerId: c.ownerId }))}
            entries={entries}
            types={types}
            userId={user.id}
            editableIds={editableIds}
          />
          <Grid
            kind="cross"
            base={base}
            monthKey={monthKey}
            rows={themRows}
            cols={usRows.map((c) => ({ id: c.id, name: c.name, style: c, alias: c.alias, ownerId: c.ownerId }))}
            entries={entries}
            types={types}
            userId={user.id}
            editableIds={editableIds}
            linkIds={[]}
          />
        </ViewTabs>
      )}
    </main>
  );
}
