-- PROVEN video libraries
--   Private: coach's own, or the athlete's own (athlete, parents later, their coach, linked coaches)
--   PROVEN Public: any signed-in PROVEN user can watch; coaches AND athletes can publish
--   Share with coach: an athlete can send a clip to their own coach or an actively linked coach
-- Safety: a video showing an athlete can only go public when the athlete is 18+ (DOB on file)
-- or has a consent record with allow_public_examples (not revoked, not expired).

alter table public.videos
  add column if not exists library text not null default 'private',
  add column if not exists shared_with_coach_id uuid references public.profiles(id) on delete set null,
  add column if not exists shared_at timestamptz,
  add column if not exists published_at timestamptz;

alter table public.videos drop constraint if exists videos_library_check;
alter table public.videos add constraint videos_library_check check (library in ('private', 'public'));

alter table public.videos drop constraint if exists videos_category_check;
alter table public.videos add constraint videos_category_check
  check (category = any (array['assessment', 'jl_vision', 'speed_tracker', 'training']));

create index if not exists videos_public_idx on public.videos (created_at desc) where library = 'public';
create index if not exists videos_shared_idx on public.videos (shared_with_coach_id) where shared_with_coach_id is not null;
create index if not exists videos_uploaded_by_idx on public.videos (uploaded_by);

-- ── helpers ────────────────────────────────────────────────────────────────
create or replace function private.my_athlete_ids()
returns setof uuid language sql stable security definer set search_path to 'public' as $$
  select a.id from public.athletes a where a.profile_id = private.current_profile_id()
$$;

create or replace function private.public_video_allowed(target_athlete_id uuid)
returns boolean language sql stable security definer set search_path to 'public' as $$
  select target_athlete_id is null
    or exists (select 1 from public.athletes a
               where a.id = target_athlete_id
                 and a.date_of_birth is not null
                 and a.date_of_birth <= (current_date - interval '18 years'))
    or exists (select 1 from public.video_consents c
               where c.athlete_id = target_athlete_id
                 and c.allow_public_examples
                 and c.revoked_at is null
                 and (c.expires_at is null or c.expires_at > now()))
$$;

create or replace function private.athlete_can_share_with(target_athlete_id uuid, coach_profile uuid)
returns boolean language sql stable security definer set search_path to 'public' as $$
  select exists (
    select 1 from public.athletes a
    where a.id = target_athlete_id
      and (a.coach_id = coach_profile
           or exists (select 1 from public.coach_athlete_relationships car
                      where car.status = 'active'
                        and car.athlete_profile_id = a.profile_id
                        and car.coach_profile_id = coach_profile)))
$$;

create or replace function private.videos_guard()
returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if new.library = 'public'
     and (tg_op = 'INSERT' or old.library is distinct from 'public' or old.athlete_id is distinct from new.athlete_id) then
    if not private.public_video_allowed(new.athlete_id) then
      raise exception 'PROVEN Public needs public-use consent for this athlete (or the athlete must be 18+ with a date of birth on file).'
        using errcode = 'check_violation';
    end if;
    new.published_at := now();
  elsif new.library = 'private' then
    new.published_at := null;
  end if;

  if new.shared_with_coach_id is null then
    new.shared_at := null;
  elsif tg_op = 'INSERT' or old.shared_with_coach_id is distinct from new.shared_with_coach_id then
    if not private.athlete_can_share_with(new.athlete_id, new.shared_with_coach_id) then
      raise exception 'You can only share with your own coach or a linked coach.' using errcode = 'check_violation';
    end if;
    new.shared_at := now();
  end if;
  return new;
end $$;

drop trigger if exists videos_guard on public.videos;
create trigger videos_guard before insert or update on public.videos
  for each row execute function private.videos_guard();

-- ── videos table policies ──────────────────────────────────────────────────
-- Replaces the old read rule, which let every signed-in user see videos that had no athlete
-- and no session (can_access_athlete_id(null) is true). Those are now the coach's private library.
drop policy if exists videos_select_accessible on public.videos;
create policy videos_select_accessible on public.videos for select to authenticated using (
  private.current_profile_role() = 'admin'
  or coach_id = private.current_profile_id()
  or uploaded_by = private.current_profile_id()
  or (athlete_id is not null and private.can_access_athlete_id(athlete_id))
  or (session_id is not null and exists (
        select 1 from public.sessions s
        where s.id = videos.session_id and private.can_access_session_row(s.coach_id, s.athlete_id)))
  or library = 'public'
  or shared_with_coach_id = private.current_profile_id()
);

drop policy if exists videos_insert_own_athlete on public.videos;
create policy videos_insert_own_athlete on public.videos for insert to authenticated with check (
  private.current_profile_role() = 'athlete'
  and uploaded_by = private.current_profile_id()
  and self_recorded
  and coach_id is null
  and athlete_id in (select private.my_athlete_ids())
  and split_part(storage_path, '/', 1) = (select auth.uid())::text
);

drop policy if exists videos_update_own_athlete on public.videos;
create policy videos_update_own_athlete on public.videos for update to authenticated
  using (private.current_profile_role() = 'athlete' and uploaded_by = private.current_profile_id())
  with check (
    private.current_profile_role() = 'athlete'
    and uploaded_by = private.current_profile_id()
    and self_recorded
    and coach_id is null
    and athlete_id in (select private.my_athlete_ids())
    and split_part(storage_path, '/', 1) = (select auth.uid())::text
  );

drop policy if exists videos_delete_own_athlete on public.videos;
create policy videos_delete_own_athlete on public.videos for delete to authenticated
  using (private.current_profile_role() = 'athlete' and uploaded_by = private.current_profile_id());

-- ── storage: 'videos' bucket ───────────────────────────────────────────────
-- Upload into your own folder (coaches and now athletes). Reading a file follows the videos
-- table rules above (the subquery runs with the reader's own permissions).
drop policy if exists videos_insert_own_coach on storage.objects;
drop policy if exists videos_insert_own_folder on storage.objects;
create policy videos_insert_own_folder on storage.objects for insert to authenticated with check (
  bucket_id = 'videos'
  and (private.current_profile_role() = 'admin'
       or (private.current_profile_role() in ('coach', 'athlete')
           and (storage.foldername(name))[1] = (select auth.uid())::text))
);

drop policy if exists videos_select_accessible on storage.objects;
create policy videos_select_accessible on storage.objects for select to authenticated using (
  bucket_id = 'videos'
  and exists (select 1 from public.videos v where v.storage_path = objects.name)
);
