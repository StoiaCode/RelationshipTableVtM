import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { CharacterName } from "@/components/CharacterName";
import { ImportPanel } from "@/components/ImportPanel";
import { listMonthKeys } from "@/lib/data";
import { currentMonthKey, ensureMonth, monthLabel } from "@/lib/months";
import {
  adminCreateCharacter,
  adminDeleteCharacter,
  adminDeleteFaction,
  adminDeleteRelationType,
  adminSaveFaction,
  adminSaveRelationType,
  adminSetUserAdmin,
  adminUpdateCharacter,
} from "@/app/actions";

// Each edit form has a key built from its saved values: React resets a form after its action runs,
// and the new key makes it re-mount with the values just saved instead of the old ones.
export default async function AdminPage() {
  const me = await requireAdmin();
  const current = currentMonthKey();
  await ensureMonth(db, current);
  const [users, chars, types, factions] = await Promise.all([
    db.user.findMany({ orderBy: { displayName: "asc" } }),
    db.character.findMany({ orderBy: [{ sortOrder: "asc" }, { name: "asc" }], include: { owner: true } }),
    db.relationType.findMany({ orderBy: [{ sortOrder: "asc" }, { name: "asc" }] }),
    db.faction.findMany({ orderBy: [{ sortOrder: "asc" }, { name: "asc" }] }),
  ]);
  const months = (await listMonthKeys()).map((key) => ({ key, label: monthLabel(key) }));
  const unowned = chars.filter((c) => !c.ownerId).length;

  return (
    <main>
      <h1>Admin</h1>
      <p className="muted">
        Admins can edit every character in every month, including past ones. {unowned > 0 && `${unowned} characters aren't linked to a player yet.`}
      </p>

      <h2>Import from the spreadsheet</h2>
      <ImportPanel months={months} defaultMonth={current} />

      <h2>Characters</h2>
      <p className="small muted">
        Players appear in the owner list after they log in once. Characters whose &quot;Who plays Who&quot; name matches a Discord username are
        linked automatically on login.
      </p>
      <table className="plain">
        <thead>
          <tr>
            <th>Character</th>
            <th>Spreadsheet hint</th>
            <th>Owner / status</th>
            <th>Delete</th>
          </tr>
        </thead>
        <tbody>
          {chars.map((c) => (
            <tr key={c.id}>
              <td>
                <Link href={`/c/${c.id}`}>
                  <CharacterName c={c} scale={0.7} maxPx={20} />
                </Link>
              </td>
              <td className="small muted">{c.playerHint ?? ""}</td>
              <td>
                <form key={`${c.ownerId}|${c.status}`} action={adminUpdateCharacter} className="row">
                  <input type="hidden" name="id" value={c.id} />
                  <select name="ownerId" defaultValue={c.ownerId ?? ""}>
                    <option value="">(nobody)</option>
                    {users.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.displayName} (@{u.username})
                      </option>
                    ))}
                  </select>
                  <select name="status" defaultValue={c.status}>
                    <option value="ACTIVE">Active</option>
                    <option value="RETIRED">Retired</option>
                    <option value="DEAD">Dead</option>
                  </select>
                  <button type="submit">Save</button>
                </form>
              </td>
              <td>
                <form action={adminDeleteCharacter} className="row">
                  <input type="hidden" name="id" value={c.id} />
                  <input name="confirm" placeholder="type DELETE" size={10} />
                  <button className="danger" type="submit">
                    Delete
                  </button>
                </form>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="small muted">Retired and dead characters aren&apos;t carried into the next month. Deleting removes all their entries in every month.</p>
      <form action={adminCreateCharacter} className="row card">
        <strong>Add character</strong>
        <input name="name" placeholder="Name" required />
        <select name="ownerId" defaultValue="">
          <option value="">(nobody)</option>
          {users.map((u) => (
            <option key={u.id} value={u.id}>
              {u.displayName}
            </option>
          ))}
        </select>
        <button className="primary" type="submit">
          Add to this month
        </button>
      </form>

      <h2>Relationship types</h2>
      <p className="small muted">Deleting a type that is in use archives it instead, so old months keep their colours.</p>
      <table className="plain">
        <thead>
          <tr>
            <th>Type</th>
            <th>Edit</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {types.map((t) => (
            <tr key={t.id} style={{ opacity: t.archived ? 0.5 : 1 }}>
              <td>
                <span className="chip static" style={{ background: t.color, color: t.textColor }}>
                  {t.name}
                </span>
              </td>
              <td>
                <form key={`${t.name}|${t.color}|${t.textColor}|${t.sortOrder}|${t.archived}`} action={adminSaveRelationType} className="row">
                  <input type="hidden" name="id" value={t.id} />
                  <input name="name" defaultValue={t.name} size={14} required />
                  <input type="color" name="color" defaultValue={t.color} title="Colour" />
                  <input type="color" name="textColor" defaultValue={t.textColor} title="Text colour" />
                  <label className="inline small">
                    <input type="checkbox" name="autoText" /> auto text colour
                  </label>
                  <input type="number" name="sortOrder" defaultValue={t.sortOrder} style={{ width: "4rem" }} title="Order" />
                  <label className="inline small">
                    <input type="checkbox" name="archived" defaultChecked={t.archived} /> archived
                  </label>
                  <button type="submit">Save</button>
                </form>
              </td>
              <td>
                <form action={adminDeleteRelationType}>
                  <input type="hidden" name="id" value={t.id} />
                  <button className="danger" type="submit">
                    Delete
                  </button>
                </form>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <form action={adminSaveRelationType} className="row card">
        <strong>New type</strong>
        <input name="name" placeholder="e.g. Suspicion" required />
        <input type="color" name="color" defaultValue="#00ffff" />
        <input type="hidden" name="autoText" value="on" />
        <input type="number" name="sortOrder" defaultValue={types.length} style={{ width: "4rem" }} />
        <button className="primary" type="submit">
          Add
        </button>
      </form>

      <h2>Sects</h2>
      <table className="plain">
        <tbody>
          {factions.map((f) => (
            <tr key={f.id}>
              <td>
                <form key={`${f.name}|${f.sortOrder}`} action={adminSaveFaction} className="row">
                  <input type="hidden" name="id" value={f.id} />
                  <input name="name" defaultValue={f.name} required />
                  <input type="number" name="sortOrder" defaultValue={f.sortOrder} style={{ width: "4rem" }} />
                  <button type="submit">Save</button>
                </form>
              </td>
              <td>
                <form action={adminDeleteFaction} className="row">
                  <input type="hidden" name="id" value={f.id} />
                  <input name="confirm" placeholder="type DELETE" size={10} />
                  <button className="danger" type="submit">
                    Delete
                  </button>
                </form>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <form action={adminSaveFaction} className="row card">
        <strong>New sect</strong>
        <input name="name" placeholder="Name" required />
        <input type="number" name="sortOrder" defaultValue={factions.length} style={{ width: "4rem" }} />
        <button className="primary" type="submit">
          Add
        </button>
      </form>

      <h2>Players</h2>
      <table className="plain">
        <thead>
          <tr>
            <th>Player</th>
            <th>Characters</th>
            <th>Admin</th>
          </tr>
        </thead>
        <tbody>
          {users.map((u) => (
            <tr key={u.id}>
              <td>
                {u.displayName} <span className="muted small">@{u.username}</span>
              </td>
              <td className="small">
                {chars
                  .filter((c) => c.ownerId === u.id)
                  .map((c) => c.name)
                  .join(", ")}
              </td>
              <td>
                {u.id === me.id ? (
                  <span className="muted small">you</span>
                ) : (
                  <form key={String(u.isAdmin)} action={adminSetUserAdmin} className="row">
                    <input type="hidden" name="id" value={u.id} />
                    <label className="inline">
                      <input type="checkbox" name="isAdmin" defaultChecked={u.isAdmin} /> admin
                    </label>
                    <button type="submit">Save</button>
                  </form>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </main>
  );
}
