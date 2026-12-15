#!/bin/bash
# Stream a read-only custom archive directly to GPG. No plaintext dump on disk.
set -euo pipefail
umask 077
root=/etc/proven-backup
host=db.utocnrcyjyxugsszsyal.supabase.co
for file in pgpass root.crt recipient; do
  test -f "$root/$file" && test ! -L "$root/$file" && [[ $(stat -c '%u:%a' "$root/$file") == 0:600 ]] ||
    { echo "Missing root-owned mode 0600 $root/$file" >&2; exit 1; }
done
recipient=$(cat "$root/recipient")
[[ $recipient =~ ^[A-Fa-f0-9]{40}$ ]] || exit 1
gpg --batch --list-keys "$recipient" >/dev/null
target=/var/backups/proven
install -d -m 700 "$target"
work=$(mktemp -d "$target/run-XXXXXXXX")
client=(docker run --rm --user 0:0 --read-only --cap-drop ALL --security-opt no-new-privileges
  -v "$root/pgpass:/run/pgpass:ro" -v "$root/root.crt:/run/root.crt:ro"
  -e PGHOST="$host" -e PGPORT=5432 -e PGUSER=postgres -e PGDATABASE=postgres
  -e PGSSLMODE=verify-full -e PGSSLROOTCERT=/run/root.crt -e PGPASSFILE=/run/pgpass
  -e PGCONNECT_TIMEOUT=10 -e PGOPTIONS=-cdefault_transaction_read_only=on postgres:17-alpine)
test "$("${client[@]}" psql -XAtw -v ON_ERROR_STOP=1 -c "select current_setting('transaction_read_only')='on' and (select count(*) from proven_intelligence.framework_rules)=160")" = t
"${client[@]}" pg_dump --no-password --format=custom --lock-wait-timeout=5s |
  gpg --batch --trust-model always --encrypt --recipient "$recipient" --output "$work/archive.partial"
mv "$work/archive.partial" "$work/archive.dump.gpg"
(cd "$work" && sha256sum archive.dump.gpg > SHA256SUMS)
echo "Encrypted database archive in $work. Restore and Storage verification outstanding."
