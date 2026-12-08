-- PROVEN reference grids: the field grid images for each Test Setup (PROVEN Measurement Rules v1),
-- shown in Studio next to the live grid overlay. Read by any signed-in user; written by staff only.
create table if not exists public.proven_test_grids (
  id text primary key,                    -- e.g. 'yd40_4cam'
  setup_id text not null,                 -- the app's Test Setup id (yd40, accel30m, fly30 …)
  title text not null,
  description text,
  image_webp text not null,               -- WebP, base64 (35–120 KB each)
  width int, height int,
  sort int not null default 0,
  created_by uuid default private.current_profile_id(),
  created_at timestamptz not null default now()
);
create index if not exists proven_test_grids_setup on public.proven_test_grids (setup_id, sort);
alter table public.proven_test_grids enable row level security;
create policy proven_test_grids_read on public.proven_test_grids for select to authenticated using (true);
create policy proven_test_grids_write on public.proven_test_grids for all to authenticated
  using (private.is_staff()) with check (private.is_staff());

-- Stations: a coach can save and read their own lane calibrations made outside an assessment session.
create policy proven_camera_calibrations_own_station on public.proven_camera_calibrations for all to authenticated
  using (session_id is null and created_by = private.current_profile_id())
  with check (session_id is null and created_by = private.current_profile_id());
