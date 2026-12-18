#!/bin/bash
# Requires a vetted, empty PostgreSQL 17 template with matching Supabase roles and extensions.
# The database never receives network access, keys, plaintext host mounts or worker credentials.
set -euo pipefail
umask 077
cd "${1:?encrypted backup directory required}"
: "${PROVEN_RESTORE_IMAGE:?set an audited digest-pinned compatible image}"
[[ $PROVEN_RESTORE_IMAGE =~ @sha256:[a-f0-9]{64}$ ]]
test "$(sha256sum archive.dump.gpg)" = "$(cat SHA256SUMS)"
db=$(docker run --pull never --rm -d --network none --tmpfs /var/lib/postgresql/data:mode=0700 \
     -e POSTGRES_HOST_AUTH_METHOD=trust -e POSTGRES_DB=proven_rehearsal "$PROVEN_RESTORE_IMAGE")
trap 'docker stop "$db" >/dev/null' EXIT
for i in {1..90}; do
  docker exec "$db" pg_isready -h 127.0.0.1 -U postgres >/dev/null && break
  sleep 1
done
gpg --decrypt archive.dump.gpg | docker exec -i "$db" pg_restore -U postgres --exit-on-error \
   --single-transaction -d proven_rehearsal 2>restore-private.log
docker exec -i "$db" psql -Xq -U postgres -d proven_rehearsal -v ON_ERROR_STOP=1 <<'SQL'
do $$ begin
 if (select count(*) from proven_intelligence.framework_rules)<>160
 or (select count(*) from proven_intelligence.performance_requirements)<>1080
 or (select count(*) from proven_intelligence.capabilities)<>40
 or (select count(*) from pg_tables where schemaname='proven_athlete_v2' and rowsecurity)<>33
 or not exists(select from public.athletes)
 then raise exception 'restore preflight mismatch'; end if;
end $$;
SQL
echo 'Archive replay passed. Source manifest, media and migration checks still required.'
