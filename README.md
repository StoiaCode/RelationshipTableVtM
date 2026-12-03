# The Ivory Tower of Philadelphia — Relations

Replaces the relationship spreadsheet. Players log in with Discord, write what their characters
think of everyone else, and every month is kept as its own snapshot.

- **Discord login**, limited to members of the server set in `DISCORD_GUILD_ID`.
- **You edit only your own characters.** Admins (storytellers) can edit everything, in any month.
- **Joining a month** puts a character on both axes of that month's grid automatically.
- **Monthly tracking.** On the first visit of a new month it is created from the previous one:
  active characters keep playing and their entries carry over. Past months are read-only for players.
  Retired and dead characters aren't carried over.
- **Several relationship types per entry** (Romantic *and* Rival), each with its colour. Admins manage the list.
- **Name styling:** any Google Font, size, bold/italic, text and background colour.
- **Sects page** for views on the Anarchs, Camarilla, Sabbat and Independents (admins can edit the list).
- **History page** for any pair of characters, month by month.

Stack: Next.js 15, PostgreSQL 17 and Prisma, all in Docker Compose.

## 1. Create the Discord application

1. Go to <https://discord.com/developers/applications>, choose **New Application**.
2. Under **OAuth2**, copy the **Client ID** and **Client Secret**.
3. Under **OAuth2 → Redirects**, add `https://YOUR-DOMAIN/api/auth/callback`
   (for a local test: `http://localhost:3000/api/auth/callback`).

No bot is needed; the site asks the user's own Discord account whether they're in the server.

## 2. Configure

```sh
cp .env.example .env
```

Fill in `APP_URL`, `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET`, a strong `POSTGRES_PASSWORD`, and your own
Discord user ID in `ADMIN_DISCORD_IDS` (Discord → Settings → Advanced → Developer Mode, then right-click your
name → Copy User ID). Keep `DEV_LOGIN=false` on a real server.

## 3. Run

```sh
docker compose up -d --build
```

The site listens on port 3000 (`APP_PORT` changes it). Database migrations run automatically on start.
Put it behind a reverse proxy with HTTPS (Caddy, Traefik, nginx); with an `https://` `APP_URL` the session
cookie is marked secure.

## 4. Import the spreadsheet

On the **Admin** page, under *Import from the spreadsheet*: download the sheet as .xlsx (Google Sheets: File →
Download → Microsoft Excel), upload it, pick the month and click **Preview**. Nothing changes until you click **Import**.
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

The same import works from the command line (put the file into `./import/` first):

```sh
docker compose exec app npm run import -- "/import/The Ivory Tower of Philadelphia.xlsx" --dry-run
```

Options: `--month=2026-12`, `--sheet=December`, `--mode=sheet` (sheet wins where cells differ), `--dry-run`
(only report), `--wipe` (delete everything first).

## Backups

```sh
docker compose exec db pg_dump -U ivory ivory > backup.sql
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
