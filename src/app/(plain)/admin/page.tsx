import Link from "next/link";
import { requireAnyAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { CharacterName } from "@/components/CharacterName";
import { ImportPanel } from "@/components/ImportPanel";
import { RelationTypesEditor } from "@/components/RelationTypesEditor";
import { TitleRulesEditor } from "@/components/TitleRulesEditor";
import { CollapsibleSect, SearchScope } from "@/components/ListSearch";
import { searchText } from "@/lib/search";
import { ActionForm } from "@/components/ActionForm";
import { listMonthKeys } from "@/lib/data";
import { currentMonthKey, ensureMonth, monthLabel } from "@/lib/months";
import { currentSectIds, isCurrentIn } from "@/lib/perms";
import { MAX_QUESTION_LENGTH, monthQuestion, questionQueue } from "@/lib/questions";
import { plainName } from "@/lib/lookalikes";
import {
  adminAllowLogin,
  adminAskQuestion,
  adminDeleteQuestion,
  adminSaveQuestion,
  adminCreateCharacter,
  adminDisallowLogin,
  adminDeleteCharacter,
  adminDeleteFaction,
  adminRemoveFromSect,
  changeSect,
  adminSaveExclusions,
  adminSaveFaction,
  adminCreateRelationType,
  adminPairTypes,
  adminUnpairType,
  adminSetUserAdmin,
  adminUpdateCharacter,
} from "@/app/actions";

type Char = Awaited<ReturnType<typeof loadChars>>[number];
const loadChars = () =>
  db.character.findMany({
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    include: { owner: true, memberships: { select: { sectId: true } } },
  });

// Each edit form has a key built from its saved values, so after a save it re-mounts showing them.
export default async function AdminPage() {
  const me = await requireAnyAdmin();
  const current = currentMonthKey();
  await ensureMonth(db, current);
  const [userRows, chars, types, sects, exclusions, sectAdmins, titleRules, allowed] = await Promise.all([
    db.user.findMany(),
    loadChars(),
    db.relationType.findMany({ orderBy: [{ sortOrder: "asc" }, { name: "asc" }] }),
    db.faction.findMany({ orderBy: [{ sortOrder: "asc" }, { name: "asc" }] }),
    db.sectExclusion.findMany(),
    db.sectAdmin.findMany(),
    db.titleRule.findMany(),
    me.isAdmin ? db.allowedLogin.findMany({ orderBy: { createdAt: "asc" } }) : Promise.resolve([]),
  ]);
  const question = me.isAdmin ? await monthQuestion(current) : null;
  const questions = me.isAdmin ? await questionQueue() : [];
  const mySects = me.isAdmin ? sects : sects.filter((s) => me.adminSectIds.includes(s.id));
  const months = (await listMonthKeys()).map((key) => ({ key, label: monthLabel(key) }));
  const sectName = new Map(sects.map((s) => [s.id, s.name]));
  const excluded = new Set(exclusions.flatMap((x) => [`${x.aId}|${x.bId}`, `${x.bId}|${x.aId}`]));
  const adminOf = new Map<string, Set<string>>();
  for (const a of sectAdmins) adminOf.set(a.userId, (adminOf.get(a.userId) ?? new Set()).add(a.sectId));
  const noSect = me.isAdmin ? chars.filter((c) => !c.sectId) : [];
  const sectNames = (c: Char) => currentSectIds(c).map((id) => sectName.get(id)).join(" and ");
  // what a character can be found by: their name, the spreadsheet's player name, and their player's names
  const charSearch = (c: Char) => searchText(c.name, c.playerHint, c.owner?.displayName, c.owner?.username);
  const sectLists = mySects.map((s) => ({
    sect: s,
    members: chars.filter((c) => isCurrentIn(c, s.id)),
    formerly: chars.filter((c) => !isCurrentIn(c, s.id) && c.memberships.some((m) => m.sectId === s.id)),
  }));
  // a display name in look-alike letters ("Ꮩᥲᥣꫀᥒtเᥒᥲ") also gets its Latin reading, shown first and used for sorting,
  // so it sits next to the other Valentinas and reads even where the browser has no font for those letters
  const users = userRows
    .map((u) => {
      const plain = plainName(u.displayName);
      return { ...u, plain, label: plain ? `${plain} · ${u.displayName}` : u.displayName };
    })
    .sort((a, b) => (a.plain ?? a.displayName).localeCompare(b.plain ?? b.displayName, "en", { sensitivity: "base" }));
  const userSearch = (u: (typeof users)[number]) =>
    searchText(u.displayName, u.username, ...chars.filter((c) => c.ownerId === u.id).map((c) => c.name));

  const ownerForm = (c: Char) => (
    <ActionForm key={`${c.ownerId}|${c.status}|${c.kind}`} action={adminUpdateCharacter} className="row one-line">
      <input type="hidden" name="id" value={c.id} />
      <select name="ownerId" defaultValue={c.ownerId ?? ""}>
        <option value="">(nobody)</option>
        {users.map((u) => (
          <option key={u.id} value={u.id}>
            {u.label} (@{u.username})
          </option>
        ))}
      </select>
      <select name="kind" defaultValue={c.kind} aria-label="Kindred, ghoul or mortal">
        <option value="KINDRED">Kindred</option>
        <option value="GHOUL">Ghoul</option>
        <option value="MORTAL">Mortal</option>
      </select>
      <select name="status" defaultValue={c.status}>
        <option value="ACTIVE">Active</option>
        <option value="RETIRED">Retired</option>
        <option value="DEAD">Dead</option>
      </select>
      <button type="submit">Save</button>
    </ActionForm>
  );
  // `from`: the sect whose list this is, so a ghoul or mortal around two leaves that one
  const moveForm = (c: Char, from?: string) => (
    <ActionForm action={changeSect} resetOnSuccess className="row one-line move-sect">
      <input type="hidden" name="id" value={c.id} />
      {from && <input type="hidden" name="fromSectId" value={from} />}
      <select name="sectId" defaultValue="" aria-label={`Move ${c.name} to another sect`} required>
        <option value="" disabled>
          move to…
        </option>
        {sects
          .filter((s) => !isCurrentIn(c, s.id))
          .map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
      </select>
      <button type="submit">Move</button>
    </ActionForm>
  );
  const deleteForm = (c: Char) => (
    <ActionForm action={adminDeleteCharacter} resetOnSuccess className="row one-line">
      <input type="hidden" name="id" value={c.id} />
      <input name="confirm" placeholder="type DELETE" size={10} />
      <button className="danger" type="submit">
        Delete
      </button>
    </ActionForm>
  );

  return (
    <main>
      <h1>Admin</h1>
      <p className="muted">
        {me.isAdmin
          ? "You administer everything: every sect, in every month."
          : `You administer ${mySects.map((s) => s.name).join(", ")}: every character there, in every month.`}
        {me.isAdmin && (
          <>
            {" "}
            <Link href="/admin/stats">All sects in numbers →</Link>{" "}
            · <Link href="/admin/duplicates">Duplicate characters →</Link>{" "}
            · <Link href="/admin/pairs">Mixed-up type pairs →</Link>
          </>
        )}
      </p>

      <h2>Import a sect&apos;s spreadsheet</h2>
      <ImportPanel sects={mySects.map((s) => ({ id: s.id, name: s.name }))} months={months} defaultMonth={current} />

      <h2>Characters</h2>
      <p className="small muted">
        Players appear in the owner list after they log in once. Characters whose &quot;Who plays Who&quot; name matches a Discord username are
        linked automatically on login. Moving an active character puts them in the new sect&apos;s table this month. Characters who left a sect stay in its table until the month ends (its players
        aren&apos;t told) and aren&apos;t in later months. They stay on this list; removing them also deletes their entries in past months. Delete removes a character everywhere. Ghouls and mortals can be around two sects at once and are listed under both;
        the sect pairs one player can&apos;t combine only count active Kindred. Retired and dead characters don&apos;t let their player see the sect.
      </p>
      <SearchScope
        placeholder="Search by character, player or Discord name"
        texts={[...sectLists.flatMap((l) => [...l.members, ...l.formerly]), ...noSect].map(charSearch)}
      >
        {sectLists.map(({ sect: s, members, formerly }) => {
          return (
            <CollapsibleSect
              key={s.id}
              storageKey={`admin-chars-${s.id}`}
              texts={[...members, ...formerly].map(charSearch)}
              title={
                <>
                  <span className="swatch" style={{ background: s.accent }} /> {s.name}
                  <span className="muted small">
                    {members.length} characters{formerly.length > 0 && `, ${formerly.length} who left`}
                  </span>
                </>
              }
            >
              {members.length + formerly.length === 0 ? (
                <p className="muted small">Nobody yet.</p>
              ) : (
                <div className="table-scroll">
                <table className="plain admin-chars">
                  <colgroup>
                    <col className="c-name" />
                    <col className="c-hint" />
                    <col className="c-owner" />
                    <col className="c-delete" />
                  </colgroup>
                  <thead>
                    <tr>
                      <th>Character</th>
                      <th>Spreadsheet hint</th>
                      <th>Owner / status</th>
                      <th></th>
                    </tr>
                  </thead>
                  <tbody>
                    {members.map((c) => (
                      <tr key={c.id} data-search={charSearch(c)}>
                        <td>
                          <Link prefetch={false} href={`/s/${s.slug}/c/${c.id}`}>
                            <CharacterName c={c} scale={0.7} maxPx={20} />
                          </Link>
                        </td>
                        <td className="small muted">
                          {c.playerHint ?? ""}
                          {c.hidePlayer && <span className="kind-tag" title="The player asked not to be shown as playing this character">player hidden</span>}
                        </td>
                        <td>
                          {ownerForm(c)}
                          {moveForm(c, s.id)}
                        </td>
                        <td>{deleteForm(c)}</td>
                      </tr>
                    ))}
                    {formerly.map((c) => (
                      <tr key={c.id} style={{ opacity: 0.7 }} data-search={charSearch(c)}>
                        <td>
                          <Link prefetch={false} href={`/s/${s.slug}/c/${c.id}`}>
                            <CharacterName c={c} scale={0.7} maxPx={20} />
                          </Link>
                        </td>
                        <td className="small muted">left for {sectNames(c) || "no sect"}</td>
                        <td className="small muted">{c.owner ? c.owner.displayName : "nobody"} · frozen here</td>
                        <td>
                          <ActionForm action={adminRemoveFromSect}>
                            <input type="hidden" name="id" value={c.id} />
                            <input type="hidden" name="sectId" value={s.id} />
                            <button className="danger" type="submit" title={`Take them off ${s.name}'s list with all their entries there, in every month`}>
                              Remove from list
                            </button>
                          </ActionForm>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                </div>
              )}
            </CollapsibleSect>
          );
        })}
        {noSect.length > 0 && (
          <CollapsibleSect storageKey="admin-chars-none" texts={noSect.map(charSearch)} title={<>Without a sect</>}>
            <div className="table-scroll">
            <table className="plain admin-chars">
              <colgroup>
                <col className="c-name" />
                <col className="c-hint" />
                <col className="c-owner" />
                <col className="c-delete" />
              </colgroup>
              <tbody>
                {noSect.map((c) => (
                  <tr key={c.id} data-search={charSearch(c)}>
                    <td>
                      <CharacterName c={c} scale={0.7} maxPx={20} />
                    </td>
                    <td className="small muted">{c.playerHint ?? ""}</td>
                    <td>
                      {ownerForm(c)}
                      {moveForm(c)}
                    </td>
                    <td>{deleteForm(c)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          </CollapsibleSect>
        )}
      </SearchScope>
      <ActionForm action={adminCreateCharacter} resetOnSuccess className="row card">
        <strong>Add character</strong>
        <input name="name" placeholder="Name" required />
        <select name="sectId" required defaultValue={mySects.length === 1 ? mySects[0].id : ""}>
          {mySects.length !== 1 && (
            <option value="" disabled>
              sect…
            </option>
          )}
          {mySects.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
        <select name="kind" defaultValue="KINDRED" aria-label="Kindred, ghoul or mortal">
          <option value="KINDRED">Kindred</option>
          <option value="GHOUL">Ghoul</option>
          <option value="MORTAL">Mortal</option>
        </select>
        <select name="ownerId" defaultValue="">
          <option value="">(nobody)</option>
          {users.map((u) => (
            <option key={u.id} value={u.id}>
              {u.label} (@{u.username})
            </option>
          ))}
        </select>
        <button className="primary" type="submit">
          Add to this month
        </button>
      </ActionForm>

      <h2>Monthly titles</h2>
      <p className="small muted">
        When a month ends, its titles go to the characters with the highest counts, and show on their character pages as &ldquo;Most
        Hated of December &rsquo;26&rdquo;. Changes here count from the next month change on; titles already given keep their name.
      </p>
      <details className="card">
        <summary>Title names</summary>
        <TitleRulesEditor
          canEditDefaults={me.isAdmin}
          sects={mySects.map((s) => ({ id: s.id, name: s.name }))}
          types={types.map((t) => ({ id: t.id, name: t.name, archived: t.archived }))}
          rules={titleRules}
        />
      </details>

      {me.isAdmin && (
        <>
          <h2>Sects</h2>
          <p className="small muted">
            The title is the flavour name shown top left inside the sect (&quot;… of …&quot; is shown in two tones). The colour is the
            sect&apos;s accent. Deleting a sect deletes its whole table, sect page and history. With link previews on, a link to the
            sect&apos;s table on Discord shows one opinion from it, a new one each day, without writer or target and with names
            blacked out. Anyone can see that picture without logging in.
          </p>
          <table className="plain">
            <thead>
              <tr>
                <th>Name / title / accent / order</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {sects.map((f) => (
                <tr key={f.id}>
                  <td>
                    <ActionForm key={`${f.name}|${f.title}|${f.accent}|${f.sortOrder}|${f.embedOpinion}`} action={adminSaveFaction} className="row">
                      <input type="hidden" name="id" value={f.id} />
                      <input name="name" defaultValue={f.name} required size={18} />
                      <input name="title" defaultValue={f.title} placeholder="Title" size={30} />
                      <input type="color" name="accent" defaultValue={f.accent} title="Accent colour" />
                      <input type="number" name="sortOrder" defaultValue={f.sortOrder} style={{ width: "4rem" }} />
                      <label className="inline small">
                        <input type="checkbox" name="embedOpinion" defaultChecked={f.embedOpinion} /> opinion in link previews
                      </label>
                      <button type="submit">Save</button>
                      <Link className="small" href={`/s/${f.slug}`}>
                        /s/{f.slug}
                      </Link>
                    </ActionForm>
                  </td>
                  <td>
                    <ActionForm action={adminDeleteFaction} resetOnSuccess className="row">
                      <input type="hidden" name="id" value={f.id} />
                      <input name="confirm" placeholder="type DELETE" size={10} />
                      <button className="danger" type="submit">
                        Delete
                      </button>
                    </ActionForm>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <ActionForm action={adminSaveFaction} resetOnSuccess className="row card">
            <strong>New sect</strong>
            <input name="name" placeholder="Name" required />
            <input name="title" placeholder="Title, e.g. The Free State of Philadelphia" size={34} />
            <input type="color" name="accent" defaultValue="#a3243b" />
            <input type="number" name="sortOrder" defaultValue={sects.length} style={{ width: "4rem" }} />
            <button className="primary" type="submit">
              Add
            </button>
          </ActionForm>

          <h3>Sects one player can&apos;t combine</h3>
          <p className="small muted">A ticked pair means one player may not have active Kindred in both sects at the same time. Admins of everything are exempt.</p>
          <ActionForm key={[...excluded].sort().join()} action={adminSaveExclusions} className="stack">
            <div className="chips">
              {sects.flatMap((a, i) =>
                sects.slice(i + 1).map((b) => (
                  <label key={`${a.id}|${b.id}`} className="inline card small" style={{ padding: ".3rem .6rem" }}>
                    <input type="checkbox" name="pair" value={`${a.id}|${b.id}`} defaultChecked={excluded.has(`${a.id}|${b.id}`)} />
                    {a.name} + {b.name}
                  </label>
                )),
              )}
            </div>
            <div>
              <button type="submit">Save</button>
            </div>
          </ActionForm>

          <h2>Relationship types</h2>
          <p className="small muted">
            Shared by all sects. Deleting a type that is in use archives it instead, so old months keep their colours. The tone
            decides whether a type counts as a positive or a negative feeling on the Stats pages.
          </p>
          <RelationTypesEditor
            types={types.map((t) => ({ id: t.id, name: t.name, color: t.color, textColor: t.textColor, tone: t.tone, archived: t.archived }))}
          />
          <ActionForm action={adminCreateRelationType} resetOnSuccess className="row card">
            <strong>New type</strong>
            <input name="name" placeholder="e.g. Suspicion" required />
            <input type="color" name="color" defaultValue="#00ffff" />
            <select name="tone" defaultValue={"NEUTRAL"} title="Counts as positive or negative on the Stats page">
              <option value="POSITIVE">positive</option>
              <option value="NEUTRAL">neutral</option>
              <option value="NEGATIVE">negative</option>
            </select>
            <button className="primary" type="submit">
              Add
            </button>
          </ActionForm>

          <h3>Pairs</h3>
          <p className="small muted">
            Two types that mean the same from the other side, like Sire of and Childe of. When one character picks one of them, the
            other character&apos;s player is offered its other side, and picking the same one both ways gets a warning.{" "}
            <Link href="/admin/pairs">Mixed-up pairs in the tables →</Link>
          </p>
          {types.some((t) => t.oppositeId && t.id < t.oppositeId) && (
            <ul className="pair-list">
              {types
                .filter((t) => t.oppositeId && t.id < t.oppositeId)
                .map((t) => {
                  const o = types.find((x) => x.id === t.oppositeId)!;
                  return (
                    <li key={t.id} className="row">
                      <span className="chip static" style={{ background: t.color, color: t.textColor }}>
                        {t.name}
                      </span>
                      ⇄
                      <span className="chip static" style={{ background: o.color, color: o.textColor }}>
                        {o.name}
                      </span>
                      <ActionForm action={adminUnpairType}>
                        <input type="hidden" name="id" value={t.id} />
                        <button type="submit" className="small-btn">
                          Remove pair
                        </button>
                      </ActionForm>
                    </li>
                  );
                })}
            </ul>
          )}
          <ActionForm action={adminPairTypes} resetOnSuccess className="row card">
            <strong>New pair</strong>
            <select name="a" required defaultValue="">
              <option value="" disabled>
                type…
              </option>
              {types.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
            ⇄
            <select name="b" required defaultValue="">
              <option value="" disabled>
                its other side…
              </option>
              {types.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
            <button type="submit">Pair</button>
          </ActionForm>

          <h2 id="questions">Question of the month</h2>
          <p className="small muted">
            Each month asks the next one on this list that hasn&apos;t been asked, on the start page. None left means no question that
            month. To ask one again, use &ldquo;Ask this month&rdquo;. The answer is always a character, picked by the player out of
            character, so leave out anything that could give away in-game secrets.
          </p>
          <p>
            {monthLabel(current)}: {question ? <strong>{question}</strong> : "no question, there is none left to ask."}
          </p>
          <ul className="question-list">
            {questions.map((q) => (
              <li key={`${q.id}|${q.text}`} className="row">
                <ActionForm action={adminSaveQuestion} className="row one-line">
                  <input type="hidden" name="id" value={q.id} />
                  <input name="text" defaultValue={q.text} required maxLength={MAX_QUESTION_LENGTH} aria-label="Question" />
                  <button type="submit">Save</button>
                </ActionForm>
                <span className="small muted">{q.lastAsked ? `asked in ${monthLabel(q.lastAsked)}` : "not asked yet"}</span>
                <ActionForm action={adminAskQuestion}>
                  <input type="hidden" name="id" value={q.id} />
                  <button type="submit" title="Works until someone has answered this month's question">
                    Ask this month
                  </button>
                </ActionForm>
                <ActionForm action={adminDeleteQuestion}>
                  <input type="hidden" name="id" value={q.id} />
                  <button type="submit" className="danger">
                    Delete
                  </button>
                </ActionForm>
              </li>
            ))}
          </ul>
          <ActionForm action={adminSaveQuestion} resetOnSuccess className="row card">
            <strong>New question</strong>
            <input name="text" placeholder="Who would…?" required maxLength={MAX_QUESTION_LENGTH} size={50} />
            <button className="primary" type="submit">
              Add
            </button>
          </ActionForm>

          <h2>Login without the Discord server</h2>
          <p className="small muted">
            Discord accounts on this list can log in even if they aren&apos;t (or are no longer) on the Discord server; they still log in
            with Discord. The ID is a number: in Discord, turn on Settings → Advanced → Developer Mode, then right-click their name →
            Copy User ID. Removing someone logs them out at once.
          </p>
          {allowed.length > 0 && (
            <table className="plain">
              <thead>
                <tr>
                  <th>Discord ID</th>
                  <th>Player</th>
                  <th>Note</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {allowed.map((a) => {
                  const u = users.find((x) => x.discordId === a.discordId);
                  return (
                    <tr key={a.discordId}>
                      <td className="small">{a.discordId}</td>
                      <td>{u ? <>{u.label} <span className="muted small">@{u.username}</span></> : <span className="muted small">hasn&apos;t logged in yet</span>}</td>
                      <td className="small">{a.note}</td>
                      <td>
                        <ActionForm action={adminDisallowLogin} className="row">
                          <input type="hidden" name="discordId" value={a.discordId} />
                          <button className="danger" type="submit">
                            Remove
                          </button>
                        </ActionForm>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
          <ActionForm action={adminAllowLogin} resetOnSuccess className="row card">
            <strong>Allow</strong>
            <input name="discordId" placeholder="Discord user ID" required inputMode="numeric" pattern={"\\d{17,20}"} size={22} />
            <input name="note" placeholder="Note, e.g. left the server, still plays Isolde" size={40} maxLength={200} />
            <button className="primary" type="submit">
              Add
            </button>
          </ActionForm>

          <h2>Players and admins</h2>
          <p className="small muted">
            &quot;Everything&quot; makes someone admin of every sect and of this page. Sect admins edit only their sects&apos; characters,
            tables and imports.
          </p>
          <SearchScope placeholder="Search by player, Discord or character name" texts={users.map(userSearch)}>
            <table className="plain">
              <thead>
                <tr>
                  <th>Player</th>
                  <th>Characters</th>
                  <th>Admin of</th>
                </tr>
              </thead>
              <tbody>
                {users.map((u) => {
                  const theirs = adminOf.get(u.id) ?? new Set<string>();
                  return (
                    <tr key={u.id} data-search={userSearch(u)}>
                      <td>
                        {u.plain && <>{u.plain} · </>}
                        {u.displayName} <span className="muted small">@{u.username}</span>
                      </td>
                      <td className="small">
                        {chars
                          .filter((c) => c.ownerId === u.id)
                          .map((c) => `${c.name}${c.sectId ? ` (${sectNames(c)})` : ""}`)
                          .join(", ")}
                      </td>
                      <td>
                        {u.id === me.id ? (
                          <span className="muted small">you (everything)</span>
                        ) : (
                          <ActionForm key={`${u.isAdmin}|${[...theirs].sort().join()}`} action={adminSetUserAdmin} className="row">
                            <input type="hidden" name="id" value={u.id} />
                            <label className="inline small">
                              <input type="checkbox" name="isAdmin" defaultChecked={u.isAdmin} /> everything
                            </label>
                            {sects.map((s) => (
                              <label key={s.id} className="inline small">
                                <input type="checkbox" name="sectAdmin" value={s.id} defaultChecked={theirs.has(s.id)} /> {s.name}
                              </label>
                            ))}
                            <button type="submit">Save</button>
                          </ActionForm>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </SearchScope>
        </>
      )}
    </main>
  );
}
