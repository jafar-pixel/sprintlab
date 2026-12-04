-- PROVEN: coaches (and admins) have full access to every athlete and every video,
-- and can clean up: add/edit/archive/delete athlete profiles, merge duplicates,
-- move videos between athletes and libraries, delete videos.
-- Athletes and parents keep their existing, narrower access.
-- Typographic ’ used in text on purpose (the Supabase SQL editor splits on straight quotes).

-- 1) Who is staff
create or replace function private.is_staff()
returns boolean language sql stable security definer set search_path to 'public'
as $fn$ select coalesce(private.current_profile_role() in ('coach', 'admin'), false) $fn$;

-- 2) Staff can see/act on every athlete. Every policy built on this check opens up for staff
--    (athletes, programs, logs, cards, Ask history, sensors, analyses, body data …).
create or replace function private.can_access_athlete_row(row_coach_id uuid, row_profile_id uuid)
returns boolean language sql stable security definer set search_path to 'public'
as $fn$
  select coalesce(
    private.is_staff()
    or row_coach_id = private.current_profile_id()
    or row_profile_id = private.current_profile_id()
    or exists (select 1 from public.coach_athlete_relationships car
               where car.status = 'active' and car.coach_profile_id = private.current_profile_id() and car.athlete_profile_id = row_profile_id)
    or exists (select 1 from public.coach_athlete_relationships car
               where car.status = 'active' and car.athlete_profile_id = private.current_profile_id() and car.coach_profile_id = row_coach_id),
    false);
$fn$;

-- 3) Athlete profiles: staff add / edit / delete any
drop policy if exists athletes_insert_own_coach on public.athletes;
create policy athletes_insert_own_coach on public.athletes for insert to authenticated with check (private.is_staff());
drop policy if exists athletes_update_own_coach on public.athletes;
create policy athletes_update_own_coach on public.athletes for update to authenticated using (private.is_staff());
drop policy if exists athletes_delete_own_coach on public.athletes;
create policy athletes_delete_own_coach on public.athletes for delete to authenticated using (private.is_staff());

-- 4) Videos: staff see, move and delete any
drop policy if exists videos_select_staff on public.videos;
create policy videos_select_staff on public.videos for select to authenticated using (private.is_staff());
drop policy if exists videos_update_own_coach on public.videos;
create policy videos_update_own_coach on public.videos for update to authenticated using (private.is_staff());
drop policy if exists videos_delete_own_coach on public.videos;
create policy videos_delete_own_coach on public.videos for delete to authenticated using (private.is_staff());

-- 5) Video files: staff can delete/replace any file in the videos bucket
drop policy if exists videos_delete_own_coach on storage.objects;
create policy videos_delete_own_coach on storage.objects for delete to authenticated using (
  bucket_id = 'videos' and (private.is_staff() or (storage.foldername(name))[1] = (auth.uid())::text)
);
drop policy if exists videos_update_own_coach on storage.objects;
create policy videos_update_own_coach on storage.objects for update to authenticated using (
  bucket_id = 'videos' and (private.is_staff() or (storage.foldername(name))[1] = (auth.uid())::text)
);

-- 6) Phone pose analysis: staff can save it on any clip
drop policy if exists pva_insert_device on public.proven_video_analyses;
create policy pva_insert_device on public.proven_video_analyses for insert to authenticated with check (
  created_by = private.current_profile_id() and status = 'draft' and source = 'phone'
  and exists (select 1 from public.videos v where v.id = video_id and not (v.athlete_id is distinct from athlete_id)
              and (private.is_staff() or v.uploaded_by = private.current_profile_id()))
);

-- 7) Studio notes and AI reports: staff can tidy any
do $do$ begin
  if to_regclass('public.proven_video_notes') is not null then
    execute 'drop policy if exists pvn_delete on public.proven_video_notes';
    execute 'create policy pvn_delete on public.proven_video_notes for delete to authenticated using (author_profile_id = private.current_profile_id() or private.is_staff())';
  end if;
  if to_regclass('public.proven_video_reports') is not null then
    execute 'drop policy if exists pvr_delete on public.proven_video_reports';
    execute 'create policy pvr_delete on public.proven_video_reports for delete to authenticated using (author_profile_id = private.current_profile_id() or private.is_staff())';
  end if;
end $do$;

-- 8) Merge a duplicate athlete profile into the one to keep. Moves every linked row
--    (videos, assessments, programs, logs, Ask history, cards …), fills blank fields,
--    then removes the duplicate. Where the kept profile already has the same unique
--    record (e.g. body data), the kept one wins.
create or replace function public.proven_merge_athletes(keep_id uuid, dup_id uuid)
returns jsonb language plpgsql security definer set search_path to 'public'
as $fn$
declare
  r record;
  n integer;
  moved jsonb := '{}'::jsonb;
  dup_profile uuid;
begin
  if not private.is_staff() then raise exception 'Only coaches can merge profiles'; end if;
  if keep_id = dup_id then raise exception 'Pick two different profiles'; end if;
  if not exists (select 1 from public.athletes where id = keep_id) or not exists (select 1 from public.athletes where id = dup_id) then
    raise exception 'Profile not found';
  end if;
  for r in
    select c.conrelid::regclass as tbl, a.attname as col
    from pg_constraint c
    join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
    where c.confrelid = 'public.athletes'::regclass and c.contype = 'f' and array_length(c.conkey, 1) = 1
  loop
    begin
      execute format('update %s set %I = $1 where %I = $2', r.tbl, r.col, r.col) using keep_id, dup_id;
      get diagnostics n = row_count;
      if n > 0 then moved := moved || jsonb_build_object(r.tbl::text, n); end if;
    exception when unique_violation then
      moved := moved || jsonb_build_object(r.tbl::text, 'kept existing');
    end;
  end loop;
  select profile_id into dup_profile from public.athletes where id = dup_id;
  update public.athletes set profile_id = null where id = dup_id;
  update public.athletes k set
    profile_id = coalesce(k.profile_id, dup_profile),
    sport = coalesce(k.sport, d.sport), position = coalesce(k.position, d.position), school = coalesce(k.school, d.school),
    date_of_birth = coalesce(k.date_of_birth, d.date_of_birth), age = coalesce(k.age, d.age), level = coalesce(k.level, d.level),
    guardian_name = coalesce(k.guardian_name, d.guardian_name), guardian_contact = coalesce(k.guardian_contact, d.guardian_contact),
    coach_id = coalesce(k.coach_id, d.coach_id)
  from public.athletes d where k.id = keep_id and d.id = dup_id;
  delete from public.athletes where id = dup_id;
  return moved;
end;
$fn$;
revoke all on function public.proven_merge_athletes(uuid, uuid) from public, anon;
grant execute on function public.proven_merge_athletes(uuid, uuid) to authenticated;
