-- PROVEN: phone pose data + AI coach conversations
-- 1. Phone pose analysis: the person who uploaded a clip (or the coach who owns it)
--    can save the phone's pose result as a DRAFT; the coach verifies it later.
-- 2. Anyone who can see a video can see its analyses (so PROVEN Public clips show pose too).
-- 3. AI coach conversations, readable by the same people who can see the athlete
--    (the athlete, their coach, linked coaches, admins).
-- 4. Athlete journey events the AI learns from (what was tried → what changed).

-- 1 + 2 ─────────────────────────────────────────────────────────────────────
alter table public.proven_video_analyses
  add column if not exists pose jsonb,
  add column if not exists source text;

alter table public.proven_video_analyses drop constraint if exists proven_video_analyses_source_check;
alter table public.proven_video_analyses add constraint proven_video_analyses_source_check
  check (source is null or source in ('phone', 'aiq', 'coach'));

drop policy if exists pva_insert_device on public.proven_video_analyses;
create policy pva_insert_device on public.proven_video_analyses for insert to authenticated with check (
  created_by = private.current_profile_id()
  and status = 'draft'
  and source = 'phone'
  and exists (
    select 1 from public.videos v
    where v.id = proven_video_analyses.video_id
      and v.athlete_id is not distinct from proven_video_analyses.athlete_id
      and (v.uploaded_by = private.current_profile_id()
           or v.coach_id = private.current_profile_id()
           or private.current_profile_role() = 'admin')
  )
);

drop policy if exists pva_read_visible_video on public.proven_video_analyses;
create policy pva_read_visible_video on public.proven_video_analyses for select to authenticated using (
  exists (select 1 from public.videos v where v.id = proven_video_analyses.video_id)
);

-- 3 ─────────────────────────────────────────────────────────────────────────
create table if not exists public.proven_coach_messages (
  id uuid primary key default gen_random_uuid(),
  athlete_id uuid not null references public.athletes(id) on delete cascade,
  author_profile_id uuid references public.profiles(id) on delete set null,
  role text not null check (role in ('user', 'model')),
  mode text check (mode is null or length(mode) <= 30),
  content text not null check (length(content) <= 20000),
  sources jsonb,
  created_at timestamptz not null default now()
);
create index if not exists proven_coach_messages_athlete_idx on public.proven_coach_messages (athlete_id, created_at desc);
alter table public.proven_coach_messages enable row level security;

drop policy if exists coach_msgs_read on public.proven_coach_messages;
create policy coach_msgs_read on public.proven_coach_messages for select to authenticated using (
  private.current_profile_role() = 'admin'
  or athlete_id in (select a.id from public.athletes a where private.can_access_athlete_row(a.coach_id, a.profile_id))
);

drop policy if exists coach_msgs_insert on public.proven_coach_messages;
create policy coach_msgs_insert on public.proven_coach_messages for insert to authenticated with check (
  author_profile_id = private.current_profile_id()
  and athlete_id in (select a.id from public.athletes a where private.can_access_athlete_row(a.coach_id, a.profile_id))
);

-- 4 ─────────────────────────────────────────────────────────────────────────
-- One row per thing that happened on the journey (a drill done, a clip measured,
-- a limiter that moved, an AI suggestion the coach accepted or rejected).
-- This is the memory the AI reasons over and learns from across athletes.
create table if not exists public.proven_journey_events (
  id uuid primary key default gen_random_uuid(),
  athlete_id uuid not null references public.athletes(id) on delete cascade,
  kind text not null check (kind in ('assessment', 'limiter', 'drill', 'workout', 'clip', 'ai_suggestion', 'coach_decision', 'note')),
  ref_id uuid,
  summary text not null check (length(summary) <= 2000),
  data jsonb,
  author_profile_id uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists proven_journey_events_athlete_idx on public.proven_journey_events (athlete_id, created_at desc);
alter table public.proven_journey_events enable row level security;

drop policy if exists journey_read on public.proven_journey_events;
create policy journey_read on public.proven_journey_events for select to authenticated using (
  private.current_profile_role() = 'admin'
  or athlete_id in (select a.id from public.athletes a where private.can_access_athlete_row(a.coach_id, a.profile_id))
);

drop policy if exists journey_insert on public.proven_journey_events;
create policy journey_insert on public.proven_journey_events for insert to authenticated with check (
  author_profile_id = private.current_profile_id()
  and athlete_id in (select a.id from public.athletes a where private.can_access_athlete_row(a.coach_id, a.profile_id))
  -- only coaches/admins record decisions
  and (kind <> 'coach_decision' or private.current_profile_role() in ('coach', 'admin'))
);
