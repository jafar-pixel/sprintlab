#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
revision=005388c7705f78ef0bc6b875e193c3b3461af31e
db=$(docker run --rm -d --network none --tmpfs /var/lib/postgresql/data -e POSTGRES_HOST_AUTH_METHOD=trust -e POSTGRES_DB=proven_rehearsal postgres:17-alpine)
export GNUPGHOME
GNUPGHOME=$(mktemp -d /dev/shm/proven-test.XXXXXXXX)
trap 'docker stop "$db" >/dev/null; gpgconf --kill gpg-agent; python3 -c "import os,shutil; shutil.rmtree(os.environ[\"GNUPGHOME\"])"' EXIT
for i in {1..60}; do
  docker exec "$db" pg_isready -h 127.0.0.1 -U postgres >/dev/null && break
  sleep 1
done
sql() { docker exec -i "$db" psql -Xq -v ON_ERROR_STOP=1 -U postgres -d "${1:-proven_rehearsal}"; }
sql <<'SQL'
create role anon;
create role authenticated;
create schema auth;
create table auth.users(id uuid primary key);
create schema proven_intelligence;
create table proven_intelligence.capabilities(id text primary key);
insert into proven_intelligence.capabilities select 'C'||lpad(n::text,2,'0') from generate_series(1,40) n;
create table proven_intelligence.indicators(id text primary key);
create table proven_intelligence.strength_types(id text primary key);
create table public.athletes(id int primary key, first_name text,last_name text,date_of_birth date);
insert into public.athletes values(1,'Synthetic','A',null),(2,'Synthetic','B',null);
create table public.proven_measurements(id int,athlete_id int,measured_at timestamptz,value numeric,unit text);
insert into public.proven_measurements values(1,1,now(),1.23456,'s');
create table public.proven_results(like public.proven_measurements);
insert into public.proven_results values(1,2,now(),0,'m');
alter table public.proven_measurements add column attempt_id int, add column session_id int;
create table public.proven_assessment_sessions(id int,athlete_id int,created_at timestamptz);
create table public.proven_assessment_attempts(id int,athlete_id int,created_at timestamptz,session_id int);
insert into public.proven_assessment_sessions values(10,1,now());
insert into public.proven_assessment_attempts values(20,1,now(),10);
update public.proven_measurements set session_id=10,attempt_id=20;
create table public.proven_training_reps(id int,athlete_id int,recorded_at timestamptz);
do $$ declare src text; begin
  foreach src in array array['proven_sensor_sessions','proven_jump_tests','proven_sprint_tests',
    'proven_video_analyses','proven_video_findings','pose_metrics','movement_metrics']
  loop
    execute format('create table public.%I(like public.proven_assessment_sessions)',src);
  end loop;
end $$;
create table public.videos(id int,athlete_id int,created_at timestamptz,storage_path text);
insert into public.videos values(1,1,now(),'synthetic/original');
SQL
for name in performance-requirements framework-rules development-maturation 09-13-athlete-development 14-15-integration-validation; do
  git -C /opt/proven/jl-pulse show "$revision:docs/proven-intelligence/v1/$name.sql" | sql
done
sql < reconcile.sql
sql < reconcile.sql
sql <<< 'update public.proven_assessment_attempts set athlete_id=2'
if failure=$(sql < reconcile.sql 2>&1) || [[ "$failure" != *"unreconciled attempt or session"* ]]; then
  echo 'unexpected successful mismatch import' >&2
  exit 1
fi
sql <<< 'update public.proven_assessment_attempts set athlete_id=1'
sql <<'SQL'
set search_path=proven_athlete_v2;
insert into auth.users values(gen_random_uuid());
insert into athlete_access(athlete_id,user_id,role,verified_at) select a.id,u.id,'coach',now() from athletes a,auth.users u where legacy_id='1';
do $$ declare uid uuid := (select id from auth.users); aid uuid := (select id from athletes where legacy_id='1');
begin
 assert can_access_athlete(uid,aid,'coach');
 assert not can_access_athlete(uid,(select id from athletes where legacy_id='2'),'coach');
 assert not can_access_athlete(uid,aid,'guardian');
 update athlete_access set revoked_at=now();
 assert not can_access_athlete(uid,aid,'coach');
 assert not has_schema_privilege('anon','proven_athlete_v2','usage');
 assert not has_schema_privilege('authenticated','proven_athlete_v2','usage');
end $$;
SQL
docker exec "$db" createdb -U postgres restored
openssl rand -hex 32 > "$GNUPGHOME/test-key"
gpg_args=(--batch --pinentry-mode loopback --no-symkey-cache --passphrase-file "$GNUPGHOME/test-key")
docker exec "$db" pg_dump -U postgres -Fc proven_rehearsal |
  gpg "${gpg_args[@]}" --symmetric --cipher-algo AES256 --output "$GNUPGHOME/test.gpg"
gpg "${gpg_args[@]}" --decrypt "$GNUPGHOME/test.gpg" |
  docker exec -i "$db" pg_restore -U postgres -e --single-transaction -d restored
echo 'Encrypted synthetic dump replayed'
sql restored <<'SQL'
set search_path=proven_athlete_v2;
do $$ begin
 assert (select count(*) from athletes)=2;
 assert (select count(*) from evidence_sources)=5;
 assert (select count(*) from pg_tables where schemaname='proven_athlete_v2' and rowsecurity)=33;
 assert (select count(*) from proven_intelligence.framework_rules)=160;
 assert (select count(*) from proven_intelligence.performance_requirements)=1080;
 assert (select count(*) from release_gates where status='pending')=10;
 assert (select metadata->>'value' from evidence_sources where source_locator='proven_measurements/1')='1.23456';
 assert (select metadata->>'storage_path' from evidence_sources where source_locator='videos/1')='synthetic/original';
end $$;
SQL
echo "Synthetic restore and authorization checks passed"
# Exercise the candidate's real psycopg adapter on loopback in the offline DB namespace.
sql <<'SQL'
set search_path=proven_athlete_v2;
update athlete_access set revoked_at=null;
create role preview_reader login;
grant usage on schema proven_athlete_v2 to preview_reader;
grant execute on function can_access_athlete(uuid,uuid,text) to preview_reader;
do $$ declare t text; begin
 foreach t in array array['athlete_access','athletes','athlete_goals','performance_profiles',
                          'readiness_records','limiter_findings','strength_findings','evidence_sources']
 loop
   execute format('grant select on %I to preview_reader',t);
   execute format('create policy rehearsal_server_read on %I for select to preview_reader using (true)',t);
 end loop;
end $$;
insert into athlete_goals(athlete_id,goal,status) select athlete_id,'Synthetic','approved' from athlete_access;
insert into performance_profiles(athlete_id,identity_id,context_id,summary)
select athlete_id,'SPR','start','synthetic' from athlete_access;
insert into readiness_records(athlete_id,observed_at,readiness,reviewed_by)
select athlete_id,now(),'ready',user_id from athlete_access;
SQL
docker run --rm -i --network "container:$db" -e PROVEN_READ_DSN=postgresql://postgres@127.0.0.1/proven_rehearsal aiq-proven-review:candidate python - <<'PY'
import os, psycopg
from intelligence.api import preview, HTTPException
with psycopg.connect(os.environ['PROVEN_READ_DSN'],autocommit=True) as db:
    db.execute('set search_path=proven_athlete_v2')
    user, athlete = db.execute('select user_id,athlete_id from athlete_access').fetchone()
    goal = db.execute('select id from athlete_goals').fetchone()[0]
    other = db.execute("select id from athletes where legacy_id='2'").fetchone()[0]
    os.environ['PROVEN_READ_DSN']='postgresql://preview_reader@127.0.0.1/proven_rehearsal'
    assert preview(user,athlete,goal,'SPR/start')['action']=='assess'
    from fastapi import FastAPI
    from fastapi.testclient import TestClient
    from intelligence.api import router
    import httpx, secrets
    from unittest.mock import patch
    app=FastAPI()
    app.include_router(router)
    client=TestClient(app)
    os.environ['PROVEN_PUBLIC_KEY']='fixture'
    session='Bearer '+secrets.token_urlsafe()
    def identity(url, headers, timeout):
        assert url.endswith('/auth/v1/user')
        valid=headers['Authorization']==session
        return httpx.Response(200 if valid else 401,request=httpx.Request('GET',url),
                              json={'id':str(user)} if valid else {})
    def request(target, token):
        with patch('intelligence.api.httpx.get',side_effect=identity):
            return client.get(f'/api/proven/v1/athletes/{target}/goals/{goal}/preview?context=SPR/start',
                              headers={'Authorization':token})
    assert request(athlete,session).json()['action']=='assess'
    assert request(athlete,'Bearer expired').status_code==401
    with psycopg.connect(os.environ['PROVEN_READ_DSN']) as restricted:
        assert not restricted.execute("select has_table_privilege(current_user,'proven_athlete_v2.athletes','update')").fetchone()[0]
        assert not restricted.execute("select has_table_privilege(current_user,'proven_athlete_v2.exercise_versions','select')").fetchone()[0]
    for sql,target in [('select 1',other),("update athlete_access set role='guardian'",athlete),
                       ("update athlete_access set role='coach',verified_at=null",athlete),
                       ('update athlete_access set verified_at=now(),revoked_at=now()',athlete)]:
        db.execute(sql)
        assert request(target, session).status_code==403
        try:
            preview(user,target,goal,'SPR/start')
        except HTTPException as exc:
            assert exc.status_code==403
        else:
            raise AssertionError('access allowed')
print('Database adapter authorization passed')
PY
sql <<'SQL'
create table public.exercise_library(id int,name text,category text,instructions text,equipment text,cues text[]);
insert into public.exercise_library values(1,'Single-Leg Pogo','plyometric','synthetic','none','{demo}'),(2,'Unmapped','strength',null,null,null);
alter table public.exercise_library add column cue text;
create table public.proven_protocols(test_key text,version text,name text,setup text,best_metric text[]);
insert into public.proven_protocols values('cmj','1.0','CMJ','demo','{heightCm}'),('intake','1.0','Intake',null,null);
update proven_athlete_v2.athlete_access set revoked_at=null;
SQL
docker run --rm -i --network "container:$db" -v "$PWD/library.py:/app/scripts/intelligence/library.py:ro" -v "$(realpath ../..)/backend/intelligence/catalog.json:/app/backend/intelligence/catalog.json:ro" aiq-proven-review:candidate python - <<'PY'
import sys, psycopg
sys.path.insert(0,'/app/scripts/intelligence')
from library import import_drafts,review
with psycopg.connect('postgresql://postgres@127.0.0.1/proven_rehearsal',autocommit=True) as db:
    db.execute('set search_path=proven_athlete_v2')
    for _ in range(2):
        assert import_drafts(db)==dict(exercises=2,proposed=0,protocols=1,unresolved=1)
    assert db.execute('select count(*) from exercise_versions').fetchone()[0]==2
    actor,athlete=db.execute('select user_id,athlete_id from athlete_access').fetchone()
    card=db.execute("select id from exercise_versions where exercise_key='legacy/1'").fetchone()[0]
    try:
        review(db,actor,athlete,card,True,'demo')
    except ValueError:
        pass
    else:
        raise AssertionError('incomplete card approved')
    review(db,actor,athlete,card,False,'missing evidence')
    assert db.execute('select review_status from exercise_versions where id=%s',(card,)).fetchone()[0]=='rejected'
    # Exercise the positive path with synthetic content only.
    card=db.execute("select id from exercise_versions where exercise_key='legacy/2'").fetchone()[0]
    db.execute('''update exercise_versions set instructions='fixture', prerequisites='fixture',
                  parameters='{"equipment":"fixture","safety":"fixture","cues":["fixture"],
                  "original_reference":"fixture","cues_reviewed":true,"source_verified":true}'
                  where id=%s''',(card,))
    db.execute("insert into exercise_capability_links values(%s,'C01','fixture','primary')",(card,))
    review(db,actor,athlete,card,True,'synthetic approval test')
    assert db.execute("select review_status from exercise_versions where id=%s",(card,)).fetchone()[0]=='approved'
    try:
        review(db,actor,athlete,card,False,'replay')
    except PermissionError:
        pass
    else:
        raise AssertionError('previous approval edited')
print('Draft import, incomplete denial, synthetic approval and replay denial passed')
PY
