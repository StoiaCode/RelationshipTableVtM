#!/bin/sh
# Daily database backup for the relations site. Run on the Docker host, e.g. from cron:
#   17 3 * * * root /usr/local/bin/ivory-backup.sh >> /var/log/ivory-backup.log 2>&1
#
# Writes BACKUP_DIR/ivory-YYYY-MM-DD_HHMM.dump (pg_dump custom format), checks that it can be read,
# and only then deletes backups older than KEEP_DAYS. A failed backup never deletes old ones.
# Restore: see "Backups" in the README.
set -eu

BACKUP_DIR="${BACKUP_DIR:-/backup/ivory-relations}"
KEEP_DAYS="${KEEP_DAYS:-14}"
CONTAINER="${CONTAINER:-ivory-relations-db}"

umask 077 # the dump holds every account and session: readable by root only
mkdir -p "$BACKUP_DIR"

stamp=$(date +%Y-%m-%d_%H%M)
out="$BACKUP_DIR/ivory-$stamp.dump"
tmp="$BACKUP_DIR/.ivory-$stamp.dump.partial"
trap 'rm -f "$tmp"' EXIT

docker exec "$CONTAINER" pg_dump -U ivory -Fc ivory > "$tmp"

# A usable dump lists the data of every table; an empty or broken file lists none.
tables=$(docker exec -i "$CONTAINER" pg_restore --list < "$tmp" | grep -c "TABLE DATA" || true)
if [ "$tables" -lt 1 ]; then
  echo "$(date '+%F %T') backup FAILED: $out could not be read back" >&2
  exit 1
fi
mv "$tmp" "$out"

# Keep KEEP_DAYS days: with one backup a day that is the newest KEEP_DAYS files.
find "$BACKUP_DIR" -maxdepth 1 -type f -name 'ivory-*.dump' -mtime +"$((KEEP_DAYS - 1))" -delete

echo "$(date '+%F %T') backup ok: $out ($(du -h "$out" | cut -f1), $tables tables), $(ls "$BACKUP_DIR"/ivory-*.dump | wc -l) kept"
