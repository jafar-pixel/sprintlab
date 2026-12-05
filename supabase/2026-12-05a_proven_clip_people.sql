-- PROVEN · everyone in a clip, numbered, named by face or by the coach.
-- Approved by Jafar 2026-12-05.
--
-- proven_clip_people : one row per person found in a training clip (#1, #2 …), with their
--                      tracked pose, who they are (athlete) and whether the coach reviews them.
-- proven_face_consent: per-athlete Face ID consent (parents' media release + biometric line).
--                      Faces are only ever matched for athletes with consent = true.
-- proven_face_refs   : reference face data per athlete (staff only). Matching runs on the
--                      PROVEN server (AiQ); nothing is sent to outside AI services.

create table if not exists public.proven_clip_people (
  video_id     uuid not null references public.videos(id) on delete cascade,
  person_no    int  not null check (person_no > 0),
  athlete_id   uuid references public.athletes(id) on delete set null,
  named_by     text check (named_by in ('face', 'coach')),
  face_score   numeric,
  review       boolean not null default true,     -- coach's pick for the second pass
  hidden       boolean not null default false,    -- turned off on the video
  color        text,
  first_t      numeric,
  last_t       numeric,
  coverage     numeric,                            -- share of frames this person is tracked
  engine       text,                               -- 'phone' (MediaPipe) | 'server'
  track        jsonb,                              -- {fps, w, h, frames:[{t,k}]} for this person
  updated_by   uuid references public.profiles(id) default private.current_profile_id(),
  updated_at   timestamptz not null default now(),
  primary key (video_id, person_no)
);
create index if not exists proven_clip_people_athlete on public.proven_clip_people(athlete_id);
alter table public.proven_clip_people enable row level security;

drop policy if exists cpp_read on public.proven_clip_people;
create policy cpp_read on public.proven_clip_people for select to authenticated
  using (exists (select 1 from public.videos v where v.id = video_id));            -- whoever can see the video
drop policy if exists cpp_write on public.proven_clip_people;
create policy cpp_write on public.proven_clip_people for all to authenticated
  using (private.is_staff() or exists (select 1 from public.videos v where v.id = video_id and v.uploaded_by = private.current_profile_id()))
  with check (private.is_staff() or exists (select 1 from public.videos v where v.id = video_id and v.uploaded_by = private.current_profile_id()));

create table if not exists public.proven_face_consent (
  athlete_id   uuid primary key references public.athletes(id) on delete cascade,
  consent      boolean not null default false,
  source       text,                 -- e.g. 'Youth Sports Media Release (signed)'
  recorded_by  uuid references public.profiles(id) default private.current_profile_id(),
  recorded_at  timestamptz not null default now()
);
alter table public.proven_face_consent enable row level security;
drop policy if exists pfc_read on public.proven_face_consent;
create policy pfc_read on public.proven_face_consent for select to authenticated
  using (private.is_staff() or private.can_access_athlete_id(athlete_id));
drop policy if exists pfc_write on public.proven_face_consent;
create policy pfc_write on public.proven_face_consent for all to authenticated
  using (private.is_staff()) with check (private.is_staff());

create table if not exists public.proven_face_refs (
  id           uuid primary key default gen_random_uuid(),
  athlete_id   uuid not null references public.athletes(id) on delete cascade,
  embedding    float8[] not null,    -- face descriptor from the PROVEN server
  model        text not null,
  source_video uuid references public.videos(id) on delete set null,
  created_by   uuid references public.profiles(id) default private.current_profile_id(),
  created_at   timestamptz not null default now()
);
create index if not exists proven_face_refs_athlete on public.proven_face_refs(athlete_id);
alter table public.proven_face_refs enable row level security;
drop policy if exists pfr_staff on public.proven_face_refs;
create policy pfr_staff on public.proven_face_refs for all to authenticated
  using (private.is_staff()) with check (private.is_staff());

-- Withdrawing consent deletes that athlete's face data.
create or replace function private.proven_face_consent_withdrawn() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.consent = false then
    delete from public.proven_face_refs where athlete_id = new.athlete_id;
    update public.proven_clip_people set athlete_id = null, named_by = null, face_score = null
      where athlete_id = new.athlete_id and named_by = 'face';
  end if;
  return new;
end $$;
drop trigger if exists proven_face_consent_withdrawn on public.proven_face_consent;
create trigger proven_face_consent_withdrawn after insert or update on public.proven_face_consent
  for each row execute function private.proven_face_consent_withdrawn();

-- 2026-12-05b · server queue: every short clip gets the everyone pass automatically (old clips too).
alter table public.videos add column if not exists people_status text
  check (people_status in ('queued', 'processing', 'done', 'skipped', 'failed'));
alter table public.videos add column if not exists people_error text;
alter table public.proven_clip_people add column if not exists face_learned boolean not null default false;
create index if not exists videos_people_queue on public.videos(created_at desc) where people_status is null or people_status = 'queued';
