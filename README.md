# The Ivory Tower of Philadelphia — Relations

Replaces the relationship spreadsheet. Players log in with Discord, write what their characters
think of everyone else, and every month is kept as its own snapshot.

- **Discord login**, limited to members of the server set in `DISCORD_GUILD_ID`. Admins of everything can let
  individual Discord accounts in without the server on the Admin page (*Login without the Discord server*); removing
  one logs it out at once.
- **You edit only your own characters.** Admins (storytellers) can edit everything, in any month.
- **Joining a month** puts a character on both axes of that month's grid automatically.
- **Monthly tracking.** On the first visit of a new month it is created from the previous one:
  active characters who are still in the sect keep playing and their entries carry over. Past months are read-only for players.
  Retired and dead characters aren't carried over; players set that status themselves on *My characters* (admins on the
  Admin page). A character who left a month stays out of later ones until they join again.
- **Several relationship types per entry** (Romantic *and* Rival), each with its colour. Admins manage the list.
- **Paired types:** types that mean the same from the other side (Sire of / Childe of, Domitor of / Ghoul of) can be
  paired on the Admin page. Family types read "I am ___ them", and the editor says so above the types. When the other
  character picked one side, the player is offered the other; picking the same side both ways gets a warning. *Mixed-up
  type pairs* (Admin page, admins of everything) lists those cases per month.
- **Name styling:** any Google Font, size, bold/italic, text and background colour. In the tables a name that doesn't fit
  its cell is shown smaller, so no word is split and it takes at most three lines.
- **Sects.** Every character is in one sect (Camarilla, Anarchs, Sabbat, Independents / Autarks; admins can edit the
  list). Each sect has its own relations table, sect page (views on the sects), history, spreadsheet, flavour title
  and accent colour, at `/s/<sect>`.
- **You only see sects you have an active character in.** Retired and dead characters give no access, and don't count
  for the pairs below. Some sects can't be combined by one player (Anarchs + Camarilla by
  default; admins set the pairs). Admins of everything are exempt from the pairs.
- **Changing sect:** the character joins the new sect. The old sect keeps them in its table, frozen, until the month ends, and isn't told;
  they aren't in its later months. Past months stay complete. They also stay on the sect's list on the Admin page;
  its admins can take them off the list. Players move their own characters on *My characters*, admins any
  character of their sects on the Admin page.
- **Admins** of everything, or of single sects (appointed by admins of everything).
- **Kindred, ghouls and mortals.** Players set each character's kind on *My characters*; ghouls and mortals get a small
  marker next to their name. Ghouls and mortals can be around two sects at once, with their own entries in each table,
  and don't count for the sect pairs one player can't combine.
- **History page** for any pair of characters, month by month.
- **Stats page** per sect and month: positive vs negative feelings in the table, most loved / most hated / most loving /
  biggest hater, who got each relationship type most often, and which sect the members like and hate most (from the
  sect views). Admins set each relationship type's tone (positive, neutral, negative) on the Admin page.
- **All sects in numbers** (`/admin/stats`, admins of everything only): every sect's stats side by side, how the sects see
  each other (from the sect views), cross-sect opinions by sect pair (hidden ones included), each sect's mood over the last
  12 months, and each sect's full top lists.
- **Cross-sect opinions** (opt-in per character): a character that takes part can write about characters of other
  sects that take part too, never about their own sect. They show up in the *Cross-sect* tables once they have written
  something themself. Each sect only sees the opinions by or about its own characters, and only the two players (and
  admins of the writer) can read an opinion; everyone else sees a crossed-out cell until the player of the character
  it is about reveals it. Opting out or sharing a sect later hides the opinions without deleting them. They carry
  over month by month and don't count for the Stats page.
- **Updates tab** with a counter in the top bar: when another player's character adds, changes or removes their entry
  about one of your characters (in a sect table you can see, or a cross-sect opinion once your character is in those
  tables), with before and after. Several saves in a row are one change; month carry-over and imports don't count.
  Opening the tab marks everything read; notices are kept for 60 days.
- **"What?" on entries about your characters:** under another player's entry (or cross-sect opinion) about one of your
  characters you can ask its writer's player "Wrong character?", "We haven't met" or "Not sure what this refers to", and for an entry with a paired type
  (Sire of / Childe of) "Wrong way around?".
  Only they see it, on their Updates tab and next to the entry, with your character's name (not yours). It is answered
  when they change the entry or click *Fine as it is*, and closes with the month. Characters nobody plays yet can't be
  asked.
- **Duplicate characters** (Admin page, admins of everything): lists characters whose names match once case, accents and
  look-alike letters are ignored, where one name is part of the other, or that are a typo or two apart. A merge moves
  everything of one character to the other; where both have an entry in the same place, the one edited last stays,
  and entries between the two are dropped. The admin picks the current sect; the other sects count as left. A
  preview shows every collision first. Pairs marked *Not the same* aren't suggested again.
- **Start page** (`/`): the question of the month, the newest updates (only what they say now), and a rose window for each
  of your active characters: one pane per character in the table, the outer ring for what they think of yours, the inner
  ring for what yours thinks of them, in the relationship colours.
- **Question of the month:** out-of-character fun. Each account (not each character) picks one character from the sects it
  has an active character in (admins too) and can change that until the month ends. Votes show once you have answered, and only for those characters; who voted is never shown. Admins of everything write the
  questions on the Admin page; each is asked once, in order, and a month without one left has no question.
- **Link previews (Discord etc.):** a link to the site shows the question of the month and its top three answers over all
  sects. If others tie with third place, it says how many. Per sect, admins of everything can turn on *opinion in link previews*: a link to `/s/<sect>` then shows one opinion
  from its table, a new one each day, without writer or target and with character names and words like "sire" or "prince"
  blacked out (nicknames aren't recognised; names that are everyday words, like "Way", only with a capital letter or beside the rest of the name). Cross-sect opinions are never used. Previews are readable without a login.
  The image's alt text says the same as the image, with blacked-out words as "[redacted]".
- **Monthly titles:** when a month ends, each sect's table hands out titles such as "Biggest Bully of December '26":
  most positive or negative feelings got or given, or a relation type got or given most often. A title needs a
  count of at least 3; two characters on the same count share it, three or more get nothing. Cross-sect opinions
  don't count. Admins of everything set the default names on the Admin page, sect admins can rename or switch them
  off for their sect. Titles show on the character page (the owner can hide each one) and on the Updates tab.

Stack: Next.js 15, PostgreSQL 17 and Prisma, all in Docker Compose.

## 1. Create the Discord application

1. Go to <https://discord.com/developers/applications>, choose **New Application**.
2. Under **OAuth2**, copy the **Client ID** and **Client Secret**.
3. Under **OAuth2 → Redirects**, add `https://YOUR-DOMAIN/api/auth/callback`
   (for a local test: `http://localhost:3000/api/auth/callback`).

No bot is needed; the site asks the user's own Discord account whether they're in the server.

## 2. Configure

All settings are environment variables; `docker-compose.yml` substitutes them (there is no `env_file`).

| Variable | |
|---|---|
| `POSTGRES_PASSWORD` | required; letters and digits only (it goes into a URL) |
| `APP_URL` | required; public URL without trailing slash, e.g. `https://relations.example.com` |
| `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET` | required; from the Discord application |
| `ADMIN_DISCORD_IDS` | comma-separated Discord user IDs that are always admins (Discord → Settings → Advanced → Developer Mode, then right-click your name → Copy User ID) |
| `DISCORD_GUILD_ID` | default `1488218992421371976` |
| `MONTH_TIMEZONE` | default `America/New_York`; decides when a new month starts |

**Portainer:** Stacks → Add stack → Repository, compose path `docker-compose.yml`, and enter the variables under
*Environment variables*. **Locally:** `cp .env.example .env` and fill it in; docker compose reads it for substitution.

## 3. Run

```sh
docker compose up -d --build
```

The app joins the external Docker network **`pangolin`** (it must exist: `docker network create pangolin`); the
database stays on a private stack network. In Pangolin, point the resource at `http://ivory-relations:3000`.
No host port is published. Database migrations run automatically on start. With an `https://` `APP_URL` the
session cookie is marked secure.

## 4. Import the spreadsheet

Every sect has its own spreadsheet. On the **Admin** page, under *Import a sect's spreadsheet*: download the sheet as
.xlsx (Google Sheets: File → Download → Microsoft Excel), upload it, pick the sect and the month and click **Preview**. Nothing changes until you click **Import**.
You can do this as often as you like while people still work in the sheet:

- New characters, new cells and new sects are added. Nothing is ever deleted.
- Cells that are identical on the site and in the sheet are skipped, so importing the same file twice does nothing.
- Cells that differ (someone edited one side) are listed in the preview. By default the site's version is kept; you can
  choose to use the sheet's version instead.
- Existing characters keep the name style set on the site; only new characters take the font and colours from the sheet.

Only visible sheets are read: the relations grid (the last visible sheet that isn't Sects / Who plays Who / Quick
Reference; you can pick another in the preview), **Sects** and **Who plays Who**. Hidden sheets are ignored.
Cell colours that match a relationship type become that type; other colours are kept as an "old sheet colour" until the
player picks a type. Imported characters have no owner yet: either an admin assigns them, or they're linked
automatically when someone logs in whose Discord name matches the "Who plays Who" sheet.

The same import works from the command line:

```sh
docker cp "The Ivory Tower of Philadelphia.xlsx" ivory-relations:/tmp/sheet.xlsx
docker exec ivory-relations npm run import -- /tmp/sheet.xlsx --sect=camarilla --dry-run
```

Options: `--sect=<camarilla|anarchs|sabbat|independents|…>` (required), `--month=2026-12`, `--sheet=December`, `--mode=sheet` (sheet wins where cells differ), `--dry-run`
(only report), `--wipe` (delete everything first).

## Backups

Everything the site stores is in the database. Besides it, keep a copy of the environment variables (they are not in
the database). One backup by hand:

```sh
docker exec ivory-relations-db pg_dump -U ivory -Fc ivory > ivory-$(date +%F).dump
```

**Daily, keeping 14 days:** copy `scripts/backup-db.sh` to the Docker host as `/usr/local/bin/ivory-backup.sh`,
`chmod 700` it, and add a cron job:

```sh
echo '17 3 * * * root /usr/local/bin/ivory-backup.sh >> /var/log/ivory-backup.log 2>&1' > /etc/cron.d/ivory-backup
```

It writes `/backup/ivory-relations/ivory-YYYY-MM-DD_HHMM.dump`, checks that the file can be read back, and only then
deletes backups older than 14 days (`BACKUP_DIR` and `KEEP_DAYS` change the folder and the number of days).

**Restore** (replaces everything in the database with the backup):

```sh
docker stop ivory-relations
docker exec -i ivory-relations-db pg_restore -U ivory -d ivory --clean --if-exists --no-owner < ivory-2026-12-03_0317.dump
docker start ivory-relations
```

## Local development

```sh
npm install
docker run -d --name ivory-devdb -e POSTGRES_USER=ivory -e POSTGRES_PASSWORD=devpass -e POSTGRES_DB=ivory -p 5433:5432 postgres:17-alpine
# .env: DATABASE_URL=postgresql://ivory:devpass@localhost:5433/ivory and DEV_LOGIN=true
npx prisma migrate deploy
npm run dev
```

With `DEV_LOGIN=true` (never in production) the login page offers a fake login so you can test without Discord.
