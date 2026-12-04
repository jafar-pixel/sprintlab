-- PROVEN: muscle-map visuals for each assessment test (Coach Jafar’s own artwork,
-- stored in the app at frontend/public/maps/). One row per battery test; the same
-- map can serve several tests (e.g. the sprint map for start, fly, 5-10-5, accel-decel).
-- Typographic ’ used in text on purpose (the Supabase SQL editor splits on straight quotes).

create table if not exists public.proven_test_maps (
  test_id text primary key,           -- battery test id (cmj, drop12, hops, broad, start10, fly20, agility5105, accelDecel)
  map_key text not null,              -- which artwork
  title text not null,
  image_path text not null,           -- path inside the app, e.g. maps/drop-jump.webp
  phases text[] not null,             -- phase strip, left to right
  focus_phases text[] not null default '{}', -- phases this test is about
  primary_groups text[] not null default '{}',
  secondary_groups text[] not null default '{}',
  stabilizer_groups text[] not null default '{}',
  phase_focus jsonb not null default '[]'::jsonb, -- [{label, value 0..1}] as on the artwork
  updated_at timestamptz not null default now()
);

alter table public.proven_test_maps enable row level security;
drop policy if exists test_maps_read on public.proven_test_maps;
create policy test_maps_read on public.proven_test_maps for select to authenticated using (true);
drop policy if exists test_maps_write on public.proven_test_maps;
create policy test_maps_write on public.proven_test_maps for all to authenticated using (private.is_staff()) with check (private.is_staff());

insert into public.proven_test_maps (test_id, map_key, title, image_path, phases, focus_phases, primary_groups, secondary_groups, stabilizer_groups, phase_focus) values
('cmj', 'countermovement-jump', 'Countermovement vertical jump', 'maps/countermovement-jump.webp',
  array['Setup','Countermovement (eccentric)','Transition (amortization)','Takeoff (concentric)','Peak (vertical height)','Landing (deceleration)'],
  array['Countermovement (eccentric)','Transition (amortization)','Takeoff (concentric)'],
  array['Glutes','Quadriceps','Hamstrings','Calves (gastrocnemius / soleus)'], array['Core (bracing / control)'], array['Upper body (control / alignment)'],
  '[{"label":"Power production","value":0.85},{"label":"Vertical force","value":0.77},{"label":"Stretch-shortening cycle","value":1.0}]'),
('drop12', 'drop-jump', 'Drop jump (RSI)', 'maps/drop-jump.webp',
  array['Setup','Drop (descent)','Landing (eccentric)','Transition (amortization)','Takeoff (concentric)'],
  array['Landing (eccentric)','Transition (amortization)','Takeoff (concentric)'],
  array['Glutes','Quadriceps','Hamstrings','Calves'], array['Core'], array['Upper body (stability / alignment)'],
  '[{"label":"Eccentric (landing)","value":0.73},{"label":"Amortization","value":0.73},{"label":"Concentric (takeoff)","value":1.0}]'),
('hops', 'drop-jump', 'Repeated hops (RSI)', 'maps/drop-jump.webp',
  array['Setup','Drop (descent)','Landing (eccentric)','Transition (amortization)','Takeoff (concentric)'],
  array['Landing (eccentric)','Transition (amortization)','Takeoff (concentric)'],
  array['Calves','Glutes','Quadriceps','Hamstrings'], array['Core'], array['Upper body (stability / alignment)'],
  '[{"label":"Eccentric (landing)","value":0.73},{"label":"Amortization","value":0.73},{"label":"Concentric (takeoff)","value":1.0}]'),
('broad', 'broad-jump', 'Broad jump', 'maps/broad-jump.webp',
  array['Setup','Takeoff','Flight','Landing','Recovery'],
  array['Takeoff','Flight','Landing'],
  array['Glutes','Quadriceps','Hamstrings'], array['Core'], array['Upper body (arm swing / alignment)'],
  '[]'),
('start10', 'sprint-40yd', '40-yard sprint', 'maps/sprint-40yd.webp',
  array['Setup (start stance)','Acceleration (0–10 yd)','Transition (10–20 yd)','Max velocity (20–30 yd)','Speed maintenance (30–40 yd)'],
  array['Acceleration (0–10 yd)','Transition (10–20 yd)','Max velocity (20–30 yd)','Speed maintenance (30–40 yd)'],
  array['Glutes','Quadriceps','Hamstrings','Adductors','Calves'], array['Core'], array[]::text[],
  '[{"label":"Acceleration (0–10 yd)","value":0.95},{"label":"Transition (10–20 yd)","value":0.75},{"label":"Max velocity (20–30 yd)","value":1.0},{"label":"Speed maintenance (30–40 yd)","value":0.75}]'),
('fly20', 'sprint-40yd', '30 m fly (max velocity)', 'maps/sprint-40yd.webp',
  array['Setup (start stance)','Acceleration (0–10 yd)','Transition (10–20 yd)','Max velocity (20–30 yd)','Speed maintenance (30–40 yd)'],
  array['Max velocity (20–30 yd)','Speed maintenance (30–40 yd)'],
  array['Hamstrings','Glutes','Calves','Adductors','Quadriceps'], array['Core'], array[]::text[],
  '[{"label":"Acceleration (0–10 yd)","value":0.95},{"label":"Transition (10–20 yd)","value":0.75},{"label":"Max velocity (20–30 yd)","value":1.0},{"label":"Speed maintenance (30–40 yd)","value":0.75}]'),
('accelDecel', 'sprint-accel-decel', '10 yd accel to decel', 'maps/sprint-accel-decel.webp',
  array['Start','Acceleration','Max velocity','Braking','Deceleration'],
  array['Start','Acceleration','Braking','Deceleration'],
  array['Glutes','Quadriceps','Hamstrings','Calves','Core'], array['Hip flexors / adductors'], array['Upper body (arm drive / alignment)'],
  '[{"label":"Acceleration","value":0.75},{"label":"Max velocity","value":0.52},{"label":"Braking","value":0.67},{"label":"Deceleration","value":0.8}]'),
('agility5105', 'sprint-accel-decel', '5-10-5 agility', 'maps/sprint-accel-decel.webp',
  array['Start','Acceleration','Max velocity','Braking','Deceleration'],
  array['Start','Acceleration','Braking','Deceleration'],
  array['Glutes','Quadriceps','Hamstrings','Calves','Core'], array['Hip flexors / adductors'], array['Upper body (arm drive / alignment)'],
  '[{"label":"Acceleration","value":0.75},{"label":"Max velocity","value":0.52},{"label":"Braking","value":0.67},{"label":"Deceleration","value":0.8}]')
on conflict (test_id) do update set
  map_key = excluded.map_key, title = excluded.title, image_path = excluded.image_path, phases = excluded.phases,
  focus_phases = excluded.focus_phases, primary_groups = excluded.primary_groups, secondary_groups = excluded.secondary_groups,
  stabilizer_groups = excluded.stabilizer_groups, phase_focus = excluded.phase_focus, updated_at = now();
