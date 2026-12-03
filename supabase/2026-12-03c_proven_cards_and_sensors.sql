-- PROVEN: AI cards + sensor sessions
-- Who can see them: the athlete, their coach, linked coaches, admins (same as assessments).

-- AI cards (Workout cards and Training guides: WHY / WHAT / HOW + muscle map)
create table if not exists public.proven_cards (
  id uuid primary key default gen_random_uuid(),
  athlete_id uuid not null references public.athletes(id) on delete cascade,
  key text not null check (length(key) <= 120),           -- e.g. w3:T0:1 (week 3, Saturday, drill 2) or guide:long_contact
  kind text not null check (kind in ('workout', 'guide')),
  card jsonb not null,
  author_profile_id uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (athlete_id, key)
);
alter table public.proven_cards enable row level security;

drop policy if exists cards_read on public.proven_cards;
create policy cards_read on public.proven_cards for select to authenticated using (
  private.current_profile_role() = 'admin'
  or athlete_id in (select a.id from public.athletes a where private.can_access_athlete_row(a.coach_id, a.profile_id))
);
drop policy if exists cards_write on public.proven_cards;
create policy cards_write on public.proven_cards for insert to authenticated with check (
  author_profile_id = private.current_profile_id()
  and athlete_id in (select a.id from public.athletes a where private.can_access_athlete_row(a.coach_id, a.profile_id))
);
drop policy if exists cards_rewrite on public.proven_cards;
create policy cards_rewrite on public.proven_cards for update to authenticated
  using (athlete_id in (select a.id from public.athletes a where private.can_access_athlete_row(a.coach_id, a.profile_id)))
  with check (
    author_profile_id = private.current_profile_id()
    and athlete_id in (select a.id from public.athletes a where private.can_access_athlete_row(a.coach_id, a.profile_id))
  );
drop policy if exists cards_delete_coach on public.proven_cards;
create policy cards_delete_coach on public.proven_cards for delete to authenticated using (
  private.current_profile_role() in ('coach', 'admin')
  and athlete_id in (select a.id from public.athletes a where private.can_access_athlete_row(a.coach_id, a.profile_id))
);

-- Sensor sessions (heart rate from straps/watches, motion from Holyiot or the phone)
create table if not exists public.proven_sensor_sessions (
  id uuid primary key default gen_random_uuid(),
  athlete_id uuid not null references public.athletes(id) on delete cascade,
  program_id uuid references public.proven_programs(id) on delete set null,
  week integer,
  session_key text,
  video_id uuid references public.videos(id) on delete set null,
  devices text[] not null default '{}',
  hr jsonb,              -- avg, max, min, zones_s[5], recovery_60s, duration_s, hrMax
  motion jsonb,          -- steps, cadence_spm, peak_g
  hr_samples jsonb,      -- [[seconds, bpm], ...] once per second
  recorded_by uuid references public.profiles(id) on delete set null default private.current_profile_id(),
  created_at timestamptz not null default now()
);
create index if not exists proven_sensor_sessions_athlete_idx on public.proven_sensor_sessions (athlete_id, created_at desc);
alter table public.proven_sensor_sessions enable row level security;

drop policy if exists sensors_read on public.proven_sensor_sessions;
create policy sensors_read on public.proven_sensor_sessions for select to authenticated using (
  private.current_profile_role() = 'admin'
  or athlete_id in (select a.id from public.athletes a where private.can_access_athlete_row(a.coach_id, a.profile_id))
);
drop policy if exists sensors_insert on public.proven_sensor_sessions;
create policy sensors_insert on public.proven_sensor_sessions for insert to authenticated with check (
  recorded_by = private.current_profile_id()
  and athlete_id in (select a.id from public.athletes a where private.can_access_athlete_row(a.coach_id, a.profile_id))
);
