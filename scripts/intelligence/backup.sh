#!/bin/bash
# Run from an interactive root terminal. Only the encrypted archive persists.
set -euo pipefail
set +x
umask 077
root=/etc/proven-backup
target=/var/backups/proven
image=postgres@sha256:18cfe3ef5e6815560c98237d6216d1e5119702fb0f3894c8785dd58b8bbe5d73
for dir in "$root" "$root/gnupg" "$target"; do
  [[ ! -L $dir && -d $dir && $(stat -c '%u:%a' "$dir") == 0:700 ]] || exit 1
done
[[ -f $root/root.crt && ! -L $root/root.crt && $(stat -c '%u:%a' "$root/root.crt") == 0:600 ]]
openssl x509 -in "$root/root.crt" -checkend 86400 -noout
[[ $(openssl x509 -in "$root/root.crt" -fingerprint -sha256 -noout | cut -d= -f2 | tr -d :) == 807025AD50D4ED219D2C9C7D299C004F824EB00CF7F65AFEF607D07B72E6CAFA ]]
docker image inspect "$image" >/dev/null
[[ $(stat -f -c %T /dev/shm) == tmpfs ]]
if [[ ${1:-} == --preflight ]]; then
  echo 'Host prerequisites passed. No login attempted.'
  exit
fi
[[ -t 0 ]] || { echo 'Use a private interactive terminal.' >&2; exit 1; }
host="aws-1-us-west-1.pooler.supabase.com"
[[ $host =~ ^aws-[0-9]+-us-west-1\.pooler\.supabase\.com$ ]] || { echo 'Unexpected pooler hostname' >&2; exit 1; }
timeout 12 openssl s_client -starttls postgres -connect "$host:5432" -servername "$host" \
  -verify_hostname "$host" -verify_return_error -CAfile "$root/root.crt" </dev/null >/dev/null
export GNUPGHOME="$root/gnupg"
export GPG_TTY
GPG_TTY=$(tty)
secret=$(mktemp /dev/shm/proven-pgpass.XXXXXXXX)
trap 'unlink "$secret"' EXIT
user=postgres.utocnrcyjyxugsszsyal
IFS= read -rs -p 'Database password (hidden): ' password </dev/tty || { echo 'Password input failed.' >&2; exit 1; }
echo
[[ -n $password && $password != *$'\r'* ]]
password=${password//\\/\\\\}
printf '%s:5432:postgres:%s:%s\n' "$host" "$user" "${password//:/\\:}" > "$secret"
unset password
client=(docker run --pull never --rm --user 0:0 --read-only --cap-drop ALL --security-opt no-new-privileges
  -v "$secret:/run/pgpass:ro" -v "$root/root.crt:/run/root.crt:ro"
  -e PGHOST="$host" -e PGPORT=5432 -e PGUSER="$user" -e PGDATABASE=postgres
  -e PGSSLMODE=verify-full -e PGSSLROOTCERT=/run/root.crt -e PGPASSFILE=/run/pgpass
  -e PGCONNECT_TIMEOUT=10 "$image")
# Explicit read-only probe: poolers can ignore startup PGOPTIONS.
# pg_dump 15–18 starts its own REPEATABLE READ, READ ONLY transaction.
version=$(docker run --pull never --rm --network none "$image" pg_dump --version)
case "$version" in 'pg_dump (PostgreSQL) 15.'*|'pg_dump (PostgreSQL) 16.'*|'pg_dump (PostgreSQL) 17.'*|'pg_dump (PostgreSQL) 18.'*) ;; *) echo 'Unreviewed pg_dump version' >&2; exit 1;; esac
echo "$version"
test "$("${client[@]}" psql -XqAtw -v ON_ERROR_STOP=1 -c "BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY; select current_setting('transaction_read_only')='on' and (select count(*) from proven_intelligence.framework_rules)=160; ROLLBACK;")" = t || { echo 'Read-only probe or rule count failed.' >&2; exit 1; }
echo 'Explicit read-only probe passed (160 rules). pg_dump uses its own read-only snapshot.'
work=$(mktemp -d "$target/run-XXXXXXXX")
echo 'Use a unique backup passphrase saved in your password manager. GPG may ask again to verify.'
"${client[@]}" pg_dump --no-password --format=custom --lock-wait-timeout=5s 2>"$work/dump-private.log" |
  gpg --no-symkey-cache --symmetric --cipher-algo AES256 --output "$work/archive.partial"
gpg --no-symkey-cache --decrypt "$work/archive.partial" |
  docker run --rm -i --network none "$image" pg_restore --list >/dev/null
mv "$work/archive.partial" "$work/archive.dump.gpg"
(cd "$work" && sha256sum archive.dump.gpg > SHA256SUMS)
echo "Verified encrypted archive directory in $work. Full restore and Storage checks pending."
