-- PROVEN Drill Pack 2026-12 + AI knowledge base
-- 1. Tables: proven_drill_guides (how/why/dose/evidence per drill) and proven_knowledge
--    (research, YouTube, web trends, Instagram links and coach notes the AI learns from).
-- 2. New drills added to exercise_library (skipped if the name already exists), with muscles.
-- 3. Coaching guides with evidence for the new drills and for 7 drills already in the library.
-- Everything new is marked draft / not coach-verified until Coach Jafar approves it.

create table if not exists public.proven_drill_guides (
  exercise_library_id uuid primary key references public.exercise_library(id) on delete cascade,
  fault_keys text[] not null default '{}',
  methods text[] not null default '{}',
  doses jsonb,            -- {S1, S2, S3, S4}: youth/new → advanced
  mistakes text[] not null default '{}',
  progression text,
  regression text,
  safety text,
  evidence jsonb,         -- [{finding, source, url}]
  status text not null default 'draft' check (status in ('draft', 'coach_approved', 'retired')),
  approved_by uuid references public.profiles(id) on delete set null,
  approved_at timestamptz,
  source text,
  updated_at timestamptz not null default now()
);
create index if not exists proven_drill_guides_faults_idx on public.proven_drill_guides using gin (fault_keys);
alter table public.proven_drill_guides enable row level security;
drop policy if exists drill_guides_read on public.proven_drill_guides;
create policy drill_guides_read on public.proven_drill_guides for select to authenticated using (true);
drop policy if exists drill_guides_write on public.proven_drill_guides;
create policy drill_guides_write on public.proven_drill_guides for all to authenticated
  using (private.current_profile_role() in ('coach', 'admin'))
  with check (private.current_profile_role() in ('coach', 'admin'));

create table if not exists public.proven_knowledge (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('research', 'youtube', 'web', 'instagram', 'coach_note')),
  title text not null check (length(title) <= 400),
  url text,
  source text,                 -- journal / channel / site / account
  published_at date,
  summary text,                -- what it says, in plain words
  takeaway text,               -- what PROVEN coaches should do with it
  method_tags text[] not null default '{}',
  fault_keys text[] not null default '{}',
  evidence_level text check (evidence_level is null or evidence_level in ('meta_analysis', 'rct', 'study', 'expert', 'practice', 'social')),
  youth_safe boolean,
  metrics jsonb,               -- e.g. YouTube views/likes, citations
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  coach_note text,
  added_by uuid references public.profiles(id) on delete set null default private.current_profile_id(),
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  unique (url)
);
create index if not exists proven_knowledge_status_idx on public.proven_knowledge (status, created_at desc);
create index if not exists proven_knowledge_faults_idx on public.proven_knowledge using gin (fault_keys);
alter table public.proven_knowledge enable row level security;
-- Everyone signed in can read APPROVED knowledge (the AI uses it for every athlete);
-- coaches/admins see everything and decide.
drop policy if exists knowledge_read on public.proven_knowledge;
create policy knowledge_read on public.proven_knowledge for select to authenticated using (
  status = 'approved' or private.current_profile_role() in ('coach', 'admin')
);
drop policy if exists knowledge_write on public.proven_knowledge;
create policy knowledge_write on public.proven_knowledge for all to authenticated
  using (private.current_profile_role() in ('coach', 'admin'))
  with check (private.current_profile_role() in ('coach', 'admin'));


-- Heavy Sled Sprint (≈50% speed loss)
with ex as (
  insert into public.exercise_library (name, category, big5_quality, body_region, equipment, cue, cues, instructions, metrics, quality, videos)
  select 'Heavy Sled Sprint (≈50% speed loss)', 'acceleration_drill', 'acceleration', 'full lower body', array['sled','harness','plates']::text[], 'Lean, push the ground back, stay low', array['Shin angles match','Push back, not up','Long pushes']::text[], 'Load the sled so the athlete runs about half as fast as a free sprint over 10–20 m. Harness at the hips. Stay in the acceleration lean for the whole rep; full walk-back rest.', array['split_time','velocity_loss_pct']::text[], 'draft', '[]'::jsonb
  where not exists (select 1 from public.exercise_library where name = 'Heavy Sled Sprint (≈50% speed loss)')
  returning id
), mus as (
  insert into public.proven_exercise_muscles (exercise_library_id, muscle_key, role, coach_verified, source)
  select ex.id, mk, r, false, 'proven_drillpack_2026_12' from ex,
    (values ('gluteus_maximus', 'primary'), ('vastus_lateralis', 'primary'), ('vastus_medialis', 'primary'), ('gastrocnemius', 'secondary'), ('soleus', 'secondary'), ('biceps_femoris', 'secondary'), ('rectus_abdominis', 'stabilizer'), ('external_obliques', 'stabilizer')) as v(mk, r)
  returning 1
)
insert into public.proven_drill_guides (exercise_library_id, fault_keys, methods, doses, mistakes, progression, regression, safety, evidence, source)
select ex.id, array['popping_up']::text[], array['resisted sprint','horizontal force']::text[], '{"S1": "Not yet — use partner-resisted marches", "S2": "3×10 m, light-moderate, full rest", "S3": "4×15 m @ ~40–50% speed loss, 2–3 min rest", "S4": "5×20 m @ ~50% speed loss, 3 min rest"}'::jsonb, array['Standing up tall after 3 steps','Short choppy steps','Load so heavy the athlete walks']::text[], 'More distance at the same load, then load', 'Partner-resisted march → release sprint', 'Coach sets the load. Stop if the back rounds or form breaks.', '[{"finding": "In strength-trained and team-sport athletes, heavier sled loads produced trivial to very large gains in acceleration.", "source": "Petrakos et al. 2016, Sports Medicine — resisted sled sprint training meta-analysis", "url": "https://link.springer.com/article/10.1007/s40279-015-0422-8"}, {"finding": "Heavy resistance keeps the athlete in the forward acceleration lean longer.", "source": "Ken Clark interview — vertical force, heavy sleds, assisted sprinting", "url": "https://simplifaster.com/articles/sprint-kinetics-kinematics-ken-clark/"}, {"finding": "Resisted sprinting is not better than normal sprinting overall: it adds to free sprints, it does not replace them.", "source": "Uphill–downhill vs resisted sprinting meta-analysis, Sports Medicine 2023", "url": "https://link.springer.com/content/pdf/10.1007/s40279-023-01916-y.pdf"}]'::jsonb, 'proven_drillpack_2026_12'
from ex;

-- Light Sled Sprint (≤10% speed loss)
with ex as (
  insert into public.exercise_library (name, category, big5_quality, body_region, equipment, cue, cues, instructions, metrics, quality, videos)
  select 'Light Sled Sprint (≤10% speed loss)', 'sprint_drill', 'max_speed', 'full lower body', array['sled','harness']::text[], 'Run fast and tall with a little drag', array['Same rhythm as free','Tall hips','Quick feet']::text[], 'Very light load: the athlete should be no more than ~10% slower than free sprinting. 20–30 m, then a free sprint on the next rep to feel the contrast.', array['split_time']::text[], 'draft', '[]'::jsonb
  where not exists (select 1 from public.exercise_library where name = 'Light Sled Sprint (≤10% speed loss)')
  returning id
), mus as (
  insert into public.proven_exercise_muscles (exercise_library_id, muscle_key, role, coach_verified, source)
  select ex.id, mk, r, false, 'proven_drillpack_2026_12' from ex,
    (values ('gluteus_maximus', 'primary'), ('biceps_femoris', 'primary'), ('rectus_femoris', 'primary'), ('gastrocnemius', 'secondary'), ('soleus', 'secondary'), ('semitendinosus', 'secondary'), ('rectus_abdominis', 'stabilizer')) as v(mk, r)
  returning 1
)
insert into public.proven_drill_guides (exercise_library_id, fault_keys, methods, doses, mistakes, progression, regression, safety, evidence, source)
select ex.id, array['popping_up','low_knee_drive']::text[], array['resisted sprint','contrast']::text[], '{"S1": "2×20 m + 2 free sprints", "S2": "3×20 m + 3 free", "S3": "3×30 m + 3 free", "S4": "4×30 m + 4 free"}'::jsonb, array['Load too heavy (rhythm changes)','Leaning back against the sled']::text[], 'Pair each light sled with a timed free sprint', 'Free build-ups', 'Light means light: if technique changes, take weight off.', '[{"finding": "Light loads (<10% body mass or speed loss) gave moderate gains in maximal sprint velocity in sprint-trained athletes.", "source": "Petrakos et al. 2016, Sports Medicine — resisted sled sprint training meta-analysis", "url": "https://link.springer.com/article/10.1007/s40279-015-0422-8"}]'::jsonb, 'proven_drillpack_2026_12'
from ex;

-- Weighted-Vest Sprint
with ex as (
  insert into public.exercise_library (name, category, big5_quality, body_region, equipment, cue, cues, instructions, metrics, quality, videos)
  select 'Weighted-Vest Sprint', 'acceleration_drill', 'acceleration', 'full lower body', array['weighted vest (5–10% body weight)']::text[], 'Sprint like normal, vest stays quiet', array['Same form as free','Arms drive','Push the ground']::text[], 'Vest at about 5–10% of body weight. 10–20 m sprints from a 2-point start. Keep running form identical to free sprinting.', array['split_time']::text[], 'draft', '[]'::jsonb
  where not exists (select 1 from public.exercise_library where name = 'Weighted-Vest Sprint')
  returning id
), mus as (
  insert into public.proven_exercise_muscles (exercise_library_id, muscle_key, role, coach_verified, source)
  select ex.id, mk, r, false, 'proven_drillpack_2026_12' from ex,
    (values ('gluteus_maximus', 'primary'), ('vastus_lateralis', 'primary'), ('gastrocnemius', 'primary'), ('soleus', 'secondary'), ('biceps_femoris', 'secondary'), ('rectus_abdominis', 'stabilizer'), ('external_obliques', 'stabilizer')) as v(mk, r)
  returning 1
)
insert into public.proven_drill_guides (exercise_library_id, fault_keys, methods, doses, mistakes, progression, regression, safety, evidence, source)
select ex.id, array['popping_up','long_contact']::text[], array['resisted sprint']::text[], '{"S1": "Bodyweight sprints only", "S2": "3×10 m, 5% vest", "S3": "4×15 m, 5–8% vest", "S4": "5×20 m, up to 10% vest"}'::jsonb, array['Vest too heavy','Bouncing vest (straps loose)']::text[], 'Longer distance', 'Free sprints', 'Youth: light vests only and only after free-sprint technique is solid.', '[{"finding": "In young soccer players, resisted sprinting reduced acceleration time, with vests showing a bigger effect than sleds.", "source": "Fernández-Galván et al. 2022, JSCR — vest and sled resisted sprinting in young soccer players", "url": "https://pubmed.ncbi.nlm.nih.gov/35510888/"}]'::jsonb, 'proven_drillpack_2026_12'
from ex;

-- Short Hill Sprint (10–20 m)
with ex as (
  insert into public.exercise_library (name, category, big5_quality, body_region, equipment, cue, cues, instructions, metrics, quality, videos)
  select 'Short Hill Sprint (10–20 m)', 'acceleration_drill', 'acceleration', 'full lower body', array['hill 3–8° incline']::text[], 'Drive knees, punch the hill', array['Lean into the hill','Big arms','Full foot push']::text[], 'Short, steep-ish hill. Sprint 10–20 m all-out, walk back down for full rest.', array['reps','rpe']::text[], 'draft', '[]'::jsonb
  where not exists (select 1 from public.exercise_library where name = 'Short Hill Sprint (10–20 m)')
  returning id
), mus as (
  insert into public.proven_exercise_muscles (exercise_library_id, muscle_key, role, coach_verified, source)
  select ex.id, mk, r, false, 'proven_drillpack_2026_12' from ex,
    (values ('gluteus_maximus', 'primary'), ('vastus_lateralis', 'primary'), ('gastrocnemius', 'primary'), ('soleus', 'secondary'), ('rectus_femoris', 'secondary'), ('biceps_femoris', 'secondary'), ('rectus_abdominis', 'stabilizer')) as v(mk, r)
  returning 1
)
insert into public.proven_drill_guides (exercise_library_id, fault_keys, methods, doses, mistakes, progression, regression, safety, evidence, source)
select ex.id, array['popping_up','low_knee_drive']::text[], array['resisted sprint','hill']::text[], '{"S1": "4×10 m", "S2": "5×15 m", "S3": "6×15–20 m", "S4": "6–8×20 m"}'::jsonb, array['Hill too long (turns into conditioning)','Short rest']::text[], 'Steeper or longer hill', 'Flat 10 m sprints', 'Full rest between reps — this is speed, not conditioning.', '[{"finding": "Uphill and resisted methods improve sprinting about as much as normal sprinting: use them for variety and acceleration position.", "source": "Uphill–downhill vs resisted sprinting meta-analysis, Sports Medicine 2023", "url": "https://link.springer.com/content/pdf/10.1007/s40279-023-01916-y.pdf"}]'::jsonb, 'proven_drillpack_2026_12'
from ex;

-- Backward Sled Drag
with ex as (
  insert into public.exercise_library (name, category, big5_quality, body_region, equipment, cue, cues, instructions, metrics, quality, videos)
  select 'Backward Sled Drag', 'strength', 'acceleration', 'quads / knees', array['sled','straps']::text[], 'Short fast steps backward, knees out front', array['Stay low','Push through the forefoot','Quiet upper body']::text[], 'Face the sled, walk/run backward 15–20 m with arms extended or harness at the waist.', array['distance','load']::text[], 'draft', '[]'::jsonb
  where not exists (select 1 from public.exercise_library where name = 'Backward Sled Drag')
  returning id
), mus as (
  insert into public.proven_exercise_muscles (exercise_library_id, muscle_key, role, coach_verified, source)
  select ex.id, mk, r, false, 'proven_drillpack_2026_12' from ex,
    (values ('vastus_lateralis', 'primary'), ('vastus_medialis', 'primary'), ('rectus_femoris', 'primary'), ('gastrocnemius', 'secondary'), ('soleus', 'secondary'), ('gluteus_medius', 'stabilizer')) as v(mk, r)
  returning 1
)
insert into public.proven_drill_guides (exercise_library_id, fault_keys, methods, doses, mistakes, progression, regression, safety, evidence, source)
select ex.id, array['popping_up']::text[], array['backward running','knee strength']::text[], '{"S1": "3×15 m light", "S2": "3×20 m", "S3": "4×20 m moderate", "S4": "4×25 m moderate-heavy"}'::jsonb, array['Leaning way back','Long slow steps']::text[], 'Heavier, then faster', 'Backward running without a sled', 'Low injury risk; good knee-friendly strength for young athletes.', '[{"finding": "Backward-running training improved speed and power in adolescent male athletes more than natural growth alone.", "source": "Uthoff et al. 2020, JSCR — backward vs forward running training in adolescents", "url": "https://pubmed.ncbi.nlm.nih.gov/30358697/"}]'::jsonb, 'proven_drillpack_2026_12'
from ex;

-- Partner-Resisted March → Release Sprint
with ex as (
  insert into public.exercise_library (name, category, big5_quality, body_region, equipment, cue, cues, instructions, metrics, quality, videos)
  select 'Partner-Resisted March → Release Sprint', 'acceleration_drill', 'first_step', 'full lower body', array['partner','band or towel']::text[], 'Push, push, push… go!', array['Lean against the band','Piston legs','Explode on release']::text[], 'Partner holds a band around the athlete’s hips. Athlete marches in an acceleration lean for 5–6 steps, partner releases, athlete sprints 10 m.', array['split_time']::text[], 'draft', '[]'::jsonb
  where not exists (select 1 from public.exercise_library where name = 'Partner-Resisted March → Release Sprint')
  returning id
), mus as (
  insert into public.proven_exercise_muscles (exercise_library_id, muscle_key, role, coach_verified, source)
  select ex.id, mk, r, false, 'proven_drillpack_2026_12' from ex,
    (values ('gluteus_maximus', 'primary'), ('rectus_femoris', 'primary'), ('vastus_lateralis', 'primary'), ('gastrocnemius', 'secondary'), ('soleus', 'secondary'), ('rectus_abdominis', 'stabilizer'), ('external_obliques', 'stabilizer')) as v(mk, r)
  returning 1
)
insert into public.proven_drill_guides (exercise_library_id, fault_keys, methods, doses, mistakes, progression, regression, safety, evidence, source)
select ex.id, array['popping_up']::text[], array['contrast','acceleration position']::text[], '{"S1": "4×(6 marches + 5 m)", "S2": "5×(6 + 10 m)", "S3": "6×(4 fast marches + 10 m)", "S4": "6×(4 + 15 m)"}'::jsonb, array['Partner pulls too hard','Athlete stands up on release']::text[], 'Fast-march, then resisted run before release', 'Wall drive marches', 'Teach the partner to release smoothly.', '[{"finding": "Resistance helps hold the forward lean of acceleration.", "source": "Ken Clark interview — vertical force, heavy sleds, assisted sprinting", "url": "https://simplifaster.com/articles/sprint-kinetics-kinematics-ken-clark/"}]'::jsonb, 'proven_drillpack_2026_12'
from ex;

-- Med-Ball Scoop Toss → 10 m Sprint
with ex as (
  insert into public.exercise_library (name, category, big5_quality, body_region, equipment, cue, cues, instructions, metrics, quality, videos)
  select 'Med-Ball Scoop Toss → 10 m Sprint', 'plyometric', 'power', 'full body / posterior chain', array['medicine ball 2–4 kg']::text[], 'Throw it far, chase it fast', array['Hips snap','Fall into the sprint','First step back under you']::text[], 'Scoop the ball forward and up from a hinge, release, then immediately sprint 10 m past it.', array['split_time']::text[], 'draft', '[]'::jsonb
  where not exists (select 1 from public.exercise_library where name = 'Med-Ball Scoop Toss → 10 m Sprint')
  returning id
), mus as (
  insert into public.proven_exercise_muscles (exercise_library_id, muscle_key, role, coach_verified, source)
  select ex.id, mk, r, false, 'proven_drillpack_2026_12' from ex,
    (values ('gluteus_maximus', 'primary'), ('biceps_femoris', 'primary'), ('vastus_lateralis', 'primary'), ('deltoids', 'secondary'), ('latissimus_dorsi', 'secondary'), ('gastrocnemius', 'secondary'), ('rectus_abdominis', 'stabilizer'), ('thoracolumbar_fascia', 'stabilizer')) as v(mk, r)
  returning 1
)
insert into public.proven_drill_guides (exercise_library_id, fault_keys, methods, doses, mistakes, progression, regression, safety, evidence, source)
select ex.id, array['popping_up']::text[], array['contrast','power']::text[], '{"S1": "3×(toss + 5 m)", "S2": "4×(toss + 10 m)", "S3": "5×(toss + 10 m)", "S4": "6×(toss + 10 m)"}'::jsonb, array['Rounded back on the scoop','Pausing before the sprint']::text[], 'Heavier ball, then 15 m', 'Toss only', 'Light balls for youth; open space.', '[{"finding": "Power and plyometric work transfers to speed in youth, alongside sprint-specific work.", "source": "Speed development in young athletes — sprint-specific training has the greatest potential", "url": "https://pure.cardiffmet.ac.uk/en/publications/speed-development-in-young-athletes/"}]'::jsonb, 'proven_drillpack_2026_12'
from ex;

-- Race Starts (head-to-head)
with ex as (
  insert into public.exercise_library (name, category, big5_quality, body_region, equipment, cue, cues, instructions, metrics, quality, videos)
  select 'Race Starts (head-to-head)', 'acceleration_drill', 'first_step', 'full body', array['cones']::text[], 'Win the first 10', array['React, don’t think','Low and long','Race through the line']::text[], 'Two athletes, matched by speed, race 10–20 m from different starts (2-point, push-up, falling, partner cue). Record winners.', array['wins','split_time']::text[], 'draft', '[]'::jsonb
  where not exists (select 1 from public.exercise_library where name = 'Race Starts (head-to-head)')
  returning id
), mus as (
  insert into public.proven_exercise_muscles (exercise_library_id, muscle_key, role, coach_verified, source)
  select ex.id, mk, r, false, 'proven_drillpack_2026_12' from ex,
    (values ('gluteus_maximus', 'primary'), ('vastus_lateralis', 'primary'), ('gastrocnemius', 'primary'), ('rectus_femoris', 'secondary'), ('soleus', 'secondary'), ('biceps_femoris', 'secondary'), ('rectus_abdominis', 'stabilizer')) as v(mk, r)
  returning 1
)
insert into public.proven_drill_guides (exercise_library_id, fault_keys, methods, doses, mistakes, progression, regression, safety, evidence, source)
select ex.id, array['popping_up']::text[], array['competition','acceleration']::text[], '{"S1": "4×10 m", "S2": "5×10–15 m", "S3": "6×15 m", "S4": "6×20 m"}'::jsonb, array['Uneven pairs (one always wins)','Too many reps']::text[], 'Reaction cues, different starts', 'Solo timed starts', 'Full rest — racing tired builds slow habits.', '[{"finding": "Sprint-specific work (actually sprinting fast) is the strongest speed builder for young athletes.", "source": "Speed development in young athletes — sprint-specific training has the greatest potential", "url": "https://pure.cardiffmet.ac.uk/en/publications/speed-development-in-young-athletes/"}]'::jsonb, 'proven_drillpack_2026_12'
from ex;

-- Assisted Sprint (slight downhill 1–3°)
with ex as (
  insert into public.exercise_library (name, category, big5_quality, body_region, equipment, cue, cues, instructions, metrics, quality, videos)
  select 'Assisted Sprint (slight downhill 1–3°)', 'sprint_drill', 'max_speed', 'full lower body', array['gentle slope or band tow']::text[], 'Relaxed and fast — let it come', array['Tall','Feet under hips','Quick quiet contacts']::text[], '20 m build-up on flat, 10–20 m on a very gentle downhill (1–3°), then 10 m flat. Only with good technique and full recovery.', array['fly_time']::text[], 'draft', '[]'::jsonb
  where not exists (select 1 from public.exercise_library where name = 'Assisted Sprint (slight downhill 1–3°)')
  returning id
), mus as (
  insert into public.proven_exercise_muscles (exercise_library_id, muscle_key, role, coach_verified, source)
  select ex.id, mk, r, false, 'proven_drillpack_2026_12' from ex,
    (values ('biceps_femoris', 'primary'), ('semitendinosus', 'primary'), ('gluteus_maximus', 'primary'), ('rectus_femoris', 'secondary'), ('gastrocnemius', 'secondary'), ('rectus_abdominis', 'stabilizer')) as v(mk, r)
  returning 1
)
insert into public.proven_drill_guides (exercise_library_id, fault_keys, methods, doses, mistakes, progression, regression, safety, evidence, source)
select ex.id, array['rhythm_break','low_knee_drive']::text[], array['assisted sprint','overspeed']::text[], '{"S1": "Not for beginners", "S2": "Not yet", "S3": "3–4 reps, full rest", "S4": "4–5 reps, full rest"}'::jsonb, array['Slope too steep (braking, overstriding)','Doing it tired']::text[], '—', 'Flying 10–20 on flat', 'Advanced only. Steep slopes cause overstriding and braking — keep it barely downhill. Stop if hamstrings feel tight.', '[{"finding": "Assisted sprinting may help top speed by shortening contact time, but long-term effects are not well studied.", "source": "Ken Clark interview — vertical force, heavy sleds, assisted sprinting", "url": "https://simplifaster.com/articles/sprint-kinetics-kinematics-ken-clark/"}]'::jsonb, 'proven_drillpack_2026_12'
from ex;

-- Fly 10 Record-Rank
with ex as (
  insert into public.exercise_library (name, category, big5_quality, body_region, equipment, cue, cues, instructions, metrics, quality, videos)
  select 'Fly 10 Record-Rank', 'sprint_drill', 'max_speed', 'full lower body', array['timing gates or laser','cones']::text[], 'Hit top speed in the zone', array['Tall hips','Front-side','Stiff ankle']::text[], '20–30 m build-in, then a timed 10 m fly zone. Record every rep, rank the group, publish the board.', array['fly_time','speed_ms']::text[], 'draft', '[]'::jsonb
  where not exists (select 1 from public.exercise_library where name = 'Fly 10 Record-Rank')
  returning id
), mus as (
  insert into public.proven_exercise_muscles (exercise_library_id, muscle_key, role, coach_verified, source)
  select ex.id, mk, r, false, 'proven_drillpack_2026_12' from ex,
    (values ('gluteus_maximus', 'primary'), ('biceps_femoris', 'primary'), ('gastrocnemius', 'primary'), ('rectus_femoris', 'secondary'), ('soleus', 'secondary'), ('semitendinosus', 'secondary'), ('rectus_abdominis', 'stabilizer')) as v(mk, r)
  returning 1
)
insert into public.proven_drill_guides (exercise_library_id, fault_keys, methods, doses, mistakes, progression, regression, safety, evidence, source)
select ex.id, array['long_contact','low_knee_drive','overstride']::text[], array['max velocity','timed sprinting']::text[], '{"S1": "3 reps", "S2": "3–4 reps", "S3": "4 reps", "S4": "4–5 reps"}'::jsonb, array['Too many reps (speed drops)','Short rest']::text[], 'Longer build-in', 'Build-ups', 'Stop the set when a rep is clearly slower than the best. Keep total weekly max-speed reps sensible.', '[{"finding": "Regular, progressive high-speed sprint exposure helps protect hamstrings.", "source": "High-speed sprint exposure and hamstring injury prevention review, Applied Sciences 2025", "url": "https://iris.unimore.it//retrieve/handle/11380/1387580/927419/applsci-15-09003.pdf"}, {"finding": "Too many near-max efforts in one week (7–8 at >90%) lowered eccentric hamstring strength — dose it.", "source": "Weekly sprint volume at >90% max velocity and eccentric hamstring strength (Stirling 2022)", "url": "https://www.storre.stir.ac.uk/bitstream/1893/34103/1/MPhil%20Thesis%20Final.pdf"}]'::jsonb, 'proven_drillpack_2026_12'
from ex;

-- Banded Hip-Flexor March
with ex as (
  insert into public.exercise_library (name, category, big5_quality, body_region, equipment, cue, cues, instructions, metrics, quality, videos)
  select 'Banded Hip-Flexor March', 'mechanics_frontside', 'max_speed', 'hip flexors', array['mini-band around feet']::text[], 'Thigh up fast, toe up', array['Knee to hip height','Toe up','Tall']::text[], 'Band around both feet. March in place or moving: drive one knee up against the band, hold 1 s, switch.', array['reps']::text[], 'draft', '[]'::jsonb
  where not exists (select 1 from public.exercise_library where name = 'Banded Hip-Flexor March')
  returning id
), mus as (
  insert into public.proven_exercise_muscles (exercise_library_id, muscle_key, role, coach_verified, source)
  select ex.id, mk, r, false, 'proven_drillpack_2026_12' from ex,
    (values ('rectus_femoris', 'primary'), ('sartorius', 'primary'), ('tensor_fasciae_latae', 'primary'), ('adductor_longus_pectineus', 'secondary'), ('rectus_abdominis', 'secondary'), ('gluteus_medius', 'stabilizer')) as v(mk, r)
  returning 1
)
insert into public.proven_drill_guides (exercise_library_id, fault_keys, methods, doses, mistakes, progression, regression, safety, evidence, source)
select ex.id, array['low_knee_drive','backside_recovery']::text[], array['frontside mechanics','hip flexor strength']::text[], '{"S1": "2×8 each", "S2": "3×8 each", "S3": "3×10 each, faster", "S4": "3×10 each + 1 s hold"}'::jsonb, array['Leaning back','Toe pointing down']::text[], 'Heavier band, then fast switches', 'Wall march', 'Low risk.', '[{"finding": "Faster thigh swing is strongly related to running speed and ground force.", "source": "Thigh angular velocity relates to running speed and vertical force", "url": "https://pmc.ncbi.nlm.nih.gov/articles/PMC7595692"}]'::jsonb, 'proven_drillpack_2026_12'
from ex;

-- Knee-Drive Isometric Hold (wall)
with ex as (
  insert into public.exercise_library (name, category, big5_quality, body_region, equipment, cue, cues, instructions, metrics, quality, videos)
  select 'Knee-Drive Isometric Hold (wall)', 'mechanics_frontside', 'acceleration', 'hip flexors/quads', array['wall']::text[], 'Lock the position, push the wall', array['Straight line','Knee up, toe up','Squeeze the down-leg glute']::text[], 'Wall drive position, one knee at hip height. Hold 10–20 s pressing hard into the wall. Switch.', array['hold_seconds']::text[], 'draft', '[]'::jsonb
  where not exists (select 1 from public.exercise_library where name = 'Knee-Drive Isometric Hold (wall)')
  returning id
), mus as (
  insert into public.proven_exercise_muscles (exercise_library_id, muscle_key, role, coach_verified, source)
  select ex.id, mk, r, false, 'proven_drillpack_2026_12' from ex,
    (values ('rectus_femoris', 'primary'), ('gluteus_maximus', 'primary'), ('gastrocnemius', 'primary'), ('sartorius', 'secondary'), ('soleus', 'secondary'), ('rectus_abdominis', 'stabilizer'), ('external_obliques', 'stabilizer')) as v(mk, r)
  returning 1
)
insert into public.proven_drill_guides (exercise_library_id, fault_keys, methods, doses, mistakes, progression, regression, safety, evidence, source)
select ex.id, array['popping_up','trunk_control','low_knee_drive']::text[], array['isometric','acceleration position']::text[], '{"S1": "2×10 s each", "S2": "3×15 s each", "S3": "3×20 s each", "S4": "4×20 s each, max push"}'::jsonb, array['Hips sag','Heel crashes down']::text[], 'Push harder, then add single exchanges', 'Wall march', 'Low risk.', '[{"finding": "In male sprinters, isometric strength was linked to 0–5 m acceleration.", "source": "Brady et al. — isometric strength and 0–5 m acceleration in sprinters", "url": "https://pure.ul.ie/en/publications/the-relationship-between-isometric-strength-and-sprint-accelerati/"}]'::jsonb, 'proven_drillpack_2026_12'
from ex;

-- High-Velocity Band Hamstring Curl
with ex as (
  insert into public.exercise_library (name, category, big5_quality, body_region, equipment, cue, cues, instructions, metrics, quality, videos)
  select 'High-Velocity Band Hamstring Curl', 'strength', 'max_speed', 'hamstrings', array['long band','anchor']::text[], 'Fast heel to butt, slow back', array['Snap the heel','Hips still','Control out']::text[], 'Lying face-down, band from anchor to ankle. Curl fast, return slowly. Or standing with the band low.', array['reps']::text[], 'draft', '[]'::jsonb
  where not exists (select 1 from public.exercise_library where name = 'High-Velocity Band Hamstring Curl')
  returning id
), mus as (
  insert into public.proven_exercise_muscles (exercise_library_id, muscle_key, role, coach_verified, source)
  select ex.id, mk, r, false, 'proven_drillpack_2026_12' from ex,
    (values ('biceps_femoris', 'primary'), ('semitendinosus', 'primary'), ('gastrocnemius', 'secondary'), ('gluteus_maximus', 'stabilizer')) as v(mk, r)
  returning 1
)
insert into public.proven_drill_guides (exercise_library_id, fault_keys, methods, doses, mistakes, progression, regression, safety, evidence, source)
select ex.id, array['backside_recovery','overstride']::text[], array['high-velocity strength','hamstring']::text[], '{"S1": "2×10 each", "S2": "3×12 each", "S3": "3×15 each", "S4": "4×15 each"}'::jsonb, array['Hips lifting','Slow concentric']::text[], 'Heavier band', 'Slider curls', 'Low risk.', '[{"finding": "High-velocity band hamstring training beat heavy slow training for fast knee-flexor strength and sprinting.", "source": "High-velocity elastic band vs heavy hamstring training and sprinting", "url": "https://pmc.ncbi.nlm.nih.gov/articles/PMC5465986"}]'::jsonb, 'proven_drillpack_2026_12'
from ex;

-- Single-Leg Pogo
with ex as (
  insert into public.exercise_library (name, category, big5_quality, body_region, equipment, cue, cues, instructions, metrics, quality, videos)
  select 'Single-Leg Pogo', 'plyometric', 'max_speed', 'ankles/calves', '{}'::text[], 'Bounce off a hot stove', array['Stiff ankle','Quiet contacts','Tall']::text[], 'Hop in place on one leg with a stiff ankle, minimal knee bend, fast contacts. 10–20 contacts each side.', array['contacts','contact_ms']::text[], 'draft', '[]'::jsonb
  where not exists (select 1 from public.exercise_library where name = 'Single-Leg Pogo')
  returning id
), mus as (
  insert into public.proven_exercise_muscles (exercise_library_id, muscle_key, role, coach_verified, source)
  select ex.id, mk, r, false, 'proven_drillpack_2026_12' from ex,
    (values ('gastrocnemius', 'primary'), ('soleus', 'primary'), ('extensor_digitorum_longus', 'secondary'), ('gluteus_medius', 'stabilizer'), ('tensor_fasciae_latae', 'stabilizer')) as v(mk, r)
  returning 1
)
insert into public.proven_drill_guides (exercise_library_id, fault_keys, methods, doses, mistakes, progression, regression, safety, evidence, source)
select ex.id, array['long_contact','left_right']::text[], array['plyometric','ankle stiffness']::text[], '{"S1": "Two-leg pogos first: 2×15", "S2": "2×10 each", "S3": "3×15 each", "S4": "4×20 each"}'::jsonb, array['Heel crashing down','Big knee bend']::text[], 'Forward, then lateral single-leg pogos', 'Two-leg pogos', 'Stop if shins/achilles hurt. Soft surface for youth.', '[{"finding": "Plyometrics improve reactive strength (RSI); best results with >7 weeks and about 3 sessions a week.", "source": "Plyometric jump training and reactive strength index meta-analysis, Sports Medicine 2023", "url": "https://link.springer.com/article/10.1007/s40279-023-01825-0"}, {"finding": "Fast sprinters hit the ground with a stiff ankle, short contact, big force.", "source": "Clark & Weyand — elite sprinters strike the ground with a stiff ankle, large vertical forces", "url": "https://phys.org/news/2014-08-world-class-sprinters-ground-maximize-impact.pdf"}]'::jsonb, 'proven_drillpack_2026_12'
from ex;

-- Lateral Pogo (side-to-side)
with ex as (
  insert into public.exercise_library (name, category, big5_quality, body_region, equipment, cue, cues, instructions, metrics, quality, videos)
  select 'Lateral Pogo (side-to-side)', 'plyometric', 'first_step', 'ankles/coordination', array['line']::text[], 'Quick feet over the line', array['Stiff ankles','Hips square','Light']::text[], 'Two-leg pogos side to side over a line for 10–15 s.', array['contacts']::text[], 'draft', '[]'::jsonb
  where not exists (select 1 from public.exercise_library where name = 'Lateral Pogo (side-to-side)')
  returning id
), mus as (
  insert into public.proven_exercise_muscles (exercise_library_id, muscle_key, role, coach_verified, source)
  select ex.id, mk, r, false, 'proven_drillpack_2026_12' from ex,
    (values ('gastrocnemius', 'primary'), ('soleus', 'primary'), ('gluteus_medius', 'secondary'), ('adductor_longus_pectineus', 'secondary'), ('external_obliques', 'stabilizer')) as v(mk, r)
  returning 1
)
insert into public.proven_drill_guides (exercise_library_id, fault_keys, methods, doses, mistakes, progression, regression, safety, evidence, source)
select ex.id, array['long_contact','left_right']::text[], array['plyometric']::text[], '{"S1": "2×10 s", "S2": "3×10 s", "S3": "3×15 s", "S4": "4×15 s"}'::jsonb, array['Landing flat-footed']::text[], 'Single-leg', 'Line hops forward/back', 'Low risk.', '[{"finding": "Plyometric training improves reactive strength across ages.", "source": "Plyometric jump training and reactive strength index meta-analysis, Sports Medicine 2023", "url": "https://link.springer.com/article/10.1007/s40279-023-01825-0"}]'::jsonb, 'proven_drillpack_2026_12'
from ex;

-- Calf Isometric → Pogo Contrast
with ex as (
  insert into public.exercise_library (name, category, big5_quality, body_region, equipment, cue, cues, instructions, metrics, quality, videos)
  select 'Calf Isometric → Pogo Contrast', 'plyometric', 'max_speed', 'calves / ankles', array['wall or rack']::text[], 'Push hard… then bounce fast', array['Up on the toes','Max push','Then quick bounces']::text[], 'Hold a high-toe calf isometric pushing into a wall or rack for 15–20 s, then immediately 10 fast pogo hops.', array['hold_seconds','contacts']::text[], 'draft', '[]'::jsonb
  where not exists (select 1 from public.exercise_library where name = 'Calf Isometric → Pogo Contrast')
  returning id
), mus as (
  insert into public.proven_exercise_muscles (exercise_library_id, muscle_key, role, coach_verified, source)
  select ex.id, mk, r, false, 'proven_drillpack_2026_12' from ex,
    (values ('gastrocnemius', 'primary'), ('soleus', 'primary'), ('extensor_digitorum_longus', 'secondary'), ('gluteus_maximus', 'stabilizer')) as v(mk, r)
  returning 1
)
insert into public.proven_drill_guides (exercise_library_id, fault_keys, methods, doses, mistakes, progression, regression, safety, evidence, source)
select ex.id, array['long_contact']::text[], array['isometric','plyometric','contrast']::text[], '{"S1": "2×(10 s + 8)", "S2": "3×(15 s + 10)", "S3": "3×(20 s + 12)", "S4": "4×(20 s + 15)"}'::jsonb, array['Bent knees in the hold','Slow pogos']::text[], 'Single-leg hold → single-leg pogos', 'Hold only', 'Low risk.', '[{"finding": "Isometric calf work combined with plyometrics increased ankle stiffness.", "source": "McPartlan et al. 2021 — isometrics + plyometrics increase ankle stiffness", "url": "https://repository.essex.ac.uk/39323/1/McPartlan-et-al.-2021.pdf"}]'::jsonb, 'proven_drillpack_2026_12'
from ex;

-- RSI Drop Jump (12 in box, recorded)
with ex as (
  insert into public.exercise_library (name, category, big5_quality, body_region, equipment, cue, cues, instructions, metrics, quality, videos)
  select 'RSI Drop Jump (12 in box, recorded)', 'plyometric', 'power', 'ankles/calves', array['12 in box','phone video or jump mat']::text[], 'Touch and go', array['Step off, don’t jump off','Minimal ground time','Up fast']::text[], 'Step off a 12 in box, land on both feet and rebound as fast and high as possible. Film side-on; PROVEN measures contact and RSI.', array['contact_ms','rsi','height_cm']::text[], 'draft', '[]'::jsonb
  where not exists (select 1 from public.exercise_library where name = 'RSI Drop Jump (12 in box, recorded)')
  returning id
), mus as (
  insert into public.proven_exercise_muscles (exercise_library_id, muscle_key, role, coach_verified, source)
  select ex.id, mk, r, false, 'proven_drillpack_2026_12' from ex,
    (values ('gastrocnemius', 'primary'), ('soleus', 'primary'), ('vastus_lateralis', 'primary'), ('gluteus_maximus', 'secondary'), ('vastus_medialis', 'secondary'), ('rectus_abdominis', 'stabilizer')) as v(mk, r)
  returning 1
)
insert into public.proven_drill_guides (exercise_library_id, fault_keys, methods, doses, mistakes, progression, regression, safety, evidence, source)
select ex.id, array['long_contact']::text[], array['plyometric','reactive strength']::text[], '{"S1": "Not yet — pogos and snap-downs", "S2": "3×4", "S3": "4×4", "S4": "4×5"}'::jsonb, array['Long deep landing','Jumping up off the box first']::text[], 'Higher box only if contact stays short', 'Snap-down to stick', 'Quality over quantity. Stop when contact time gets longer.', '[{"finding": "Drop-jump RSI is the most used reactive-strength measure and improves with plyometric training.", "source": "Plyometric jump training and reactive strength index meta-analysis, Sports Medicine 2023", "url": "https://link.springer.com/article/10.1007/s40279-023-01825-0"}]'::jsonb, 'proven_drillpack_2026_12'
from ex;

-- Hurdle Hop → 10 m Sprint
with ex as (
  insert into public.exercise_library (name, category, big5_quality, body_region, equipment, cue, cues, instructions, metrics, quality, videos)
  select 'Hurdle Hop → 10 m Sprint', 'plyometric', 'acceleration', 'full lower body', array['3 mini hurdles']::text[], 'Bounce, bounce, bounce — GO', array['Short contacts','Fall forward','First step under you']::text[], 'Three fast two-leg hops over mini hurdles, then sprint 10 m.', array['split_time']::text[], 'draft', '[]'::jsonb
  where not exists (select 1 from public.exercise_library where name = 'Hurdle Hop → 10 m Sprint')
  returning id
), mus as (
  insert into public.proven_exercise_muscles (exercise_library_id, muscle_key, role, coach_verified, source)
  select ex.id, mk, r, false, 'proven_drillpack_2026_12' from ex,
    (values ('gastrocnemius', 'primary'), ('soleus', 'primary'), ('gluteus_maximus', 'primary'), ('vastus_lateralis', 'secondary'), ('rectus_femoris', 'secondary'), ('rectus_abdominis', 'stabilizer')) as v(mk, r)
  returning 1
)
insert into public.proven_drill_guides (exercise_library_id, fault_keys, methods, doses, mistakes, progression, regression, safety, evidence, source)
select ex.id, array['long_contact','popping_up']::text[], array['plyometric','contrast']::text[], '{"S1": "3 reps, low hurdles", "S2": "4 reps", "S3": "5 reps", "S4": "6 reps"}'::jsonb, array['Pausing between hops','Standing up on the sprint']::text[], 'Taller hurdles, then single-leg', 'Pogos → sprint', 'Soft-ish surface.', '[{"finding": "Plyometric training transfers to reactive strength linked with sprint speed.", "source": "Plyometric jump training and reactive strength index meta-analysis, Sports Medicine 2023", "url": "https://link.springer.com/article/10.1007/s40279-023-01825-0"}]'::jsonb, 'proven_drillpack_2026_12'
from ex;

-- Split-Squat Isometric Hold (yielding)
with ex as (
  insert into public.exercise_library (name, category, big5_quality, body_region, equipment, cue, cues, instructions, metrics, quality, videos)
  select 'Split-Squat Isometric Hold (yielding)', 'strength', 'acceleration', 'quads / glutes', array['bodyweight or dumbbells']::text[], 'Hold the bottom, stay tall', array['Back knee just off the floor','Front shin vertical','Tall torso']::text[], 'Hold the bottom of a split squat for 20–45 s per side.', array['hold_seconds']::text[], 'draft', '[]'::jsonb
  where not exists (select 1 from public.exercise_library where name = 'Split-Squat Isometric Hold (yielding)')
  returning id
), mus as (
  insert into public.proven_exercise_muscles (exercise_library_id, muscle_key, role, coach_verified, source)
  select ex.id, mk, r, false, 'proven_drillpack_2026_12' from ex,
    (values ('vastus_lateralis', 'primary'), ('vastus_medialis', 'primary'), ('gluteus_maximus', 'primary'), ('rectus_femoris', 'secondary'), ('adductor_longus_pectineus', 'secondary'), ('gluteus_medius', 'stabilizer'), ('external_obliques', 'stabilizer')) as v(mk, r)
  returning 1
)
insert into public.proven_drill_guides (exercise_library_id, fault_keys, methods, doses, mistakes, progression, regression, safety, evidence, source)
select ex.id, array['popping_up','left_right']::text[], array['isometric','single-leg strength']::text[], '{"S1": "2×20 s each", "S2": "3×30 s each", "S3": "3×45 s each", "S4": "3×45 s each + load"}'::jsonb, array['Leaning forward','Knee caving in']::text[], 'Add load, then overcoming (push) isometrics', 'Split squat reps', 'Low risk; great knee-friendly option.', '[{"finding": "Isometric strength is linked with early acceleration (0–5 m).", "source": "Brady et al. — isometric strength and 0–5 m acceleration in sprinters", "url": "https://pure.ul.ie/en/publications/the-relationship-between-isometric-strength-and-sprint-accelerati/"}]'::jsonb, 'proven_drillpack_2026_12'
from ex;

-- Overcoming Isometric Squat Push (strap/pins)
with ex as (
  insert into public.exercise_library (name, category, big5_quality, body_region, equipment, cue, cues, instructions, metrics, quality, videos)
  select 'Overcoming Isometric Squat Push (strap/pins)', 'strength', 'first_step', 'full lower body', array['rack with pins or strap']::text[], 'Push the bar through the pins — max effort', array['Brace','Push the floor away','3–5 s all-out']::text[], 'Bar fixed under pins (or a strap under the feet). Push as hard and fast as possible for 3–5 s at a quarter-squat angle.', array['hold_seconds','rpe']::text[], 'draft', '[]'::jsonb
  where not exists (select 1 from public.exercise_library where name = 'Overcoming Isometric Squat Push (strap/pins)')
  returning id
), mus as (
  insert into public.proven_exercise_muscles (exercise_library_id, muscle_key, role, coach_verified, source)
  select ex.id, mk, r, false, 'proven_drillpack_2026_12' from ex,
    (values ('vastus_lateralis', 'primary'), ('vastus_medialis', 'primary'), ('gluteus_maximus', 'primary'), ('gastrocnemius', 'secondary'), ('soleus', 'secondary'), ('thoracolumbar_fascia', 'secondary'), ('rectus_abdominis', 'stabilizer'), ('external_obliques', 'stabilizer')) as v(mk, r)
  returning 1
)
insert into public.proven_drill_guides (exercise_library_id, fault_keys, methods, doses, mistakes, progression, regression, safety, evidence, source)
select ex.id, array['popping_up','long_contact']::text[], array['isometric','rate of force']::text[], '{"S1": "Not yet", "S2": "3×3 s", "S3": "4×4 s", "S4": "5×5 s"}'::jsonb, array['Holding breath too long','Slow build of force']::text[], 'Two angles (quarter + half)', 'Split-squat isometric', 'Supervised. Teach bracing first.', '[{"finding": "Isometric squat and mid-thigh pull force related to 0–5 m sprint time in men.", "source": "Brady et al. — isometric strength and 0–5 m acceleration in sprinters", "url": "https://pure.ul.ie/en/publications/the-relationship-between-isometric-strength-and-sprint-accelerati/"}]'::jsonb, 'proven_drillpack_2026_12'
from ex;

-- Long-Lever Bridge Hold (hamstring)
with ex as (
  insert into public.exercise_library (name, category, big5_quality, body_region, equipment, cue, cues, instructions, metrics, quality, videos)
  select 'Long-Lever Bridge Hold (hamstring)', 'strength', 'max_speed', 'hamstrings/glutes', array['floor or bench']::text[], 'Heels down, hips up, hamstrings on', array['Legs nearly straight','Push heels','Ribs down']::text[], 'Lie on your back, heels on the floor or a bench with legs nearly straight. Lift the hips and hold.', array['hold_seconds']::text[], 'draft', '[]'::jsonb
  where not exists (select 1 from public.exercise_library where name = 'Long-Lever Bridge Hold (hamstring)')
  returning id
), mus as (
  insert into public.proven_exercise_muscles (exercise_library_id, muscle_key, role, coach_verified, source)
  select ex.id, mk, r, false, 'proven_drillpack_2026_12' from ex,
    (values ('biceps_femoris', 'primary'), ('semitendinosus', 'primary'), ('gluteus_maximus', 'primary'), ('gastrocnemius', 'secondary'), ('rectus_abdominis', 'stabilizer'), ('thoracolumbar_fascia', 'stabilizer')) as v(mk, r)
  returning 1
)
insert into public.proven_drill_guides (exercise_library_id, fault_keys, methods, doses, mistakes, progression, regression, safety, evidence, source)
select ex.id, array['overstride','backside_recovery']::text[], array['isometric','hamstring']::text[], '{"S1": "2×15 s", "S2": "3×20 s", "S3": "3×30 s single-leg", "S4": "3×30 s single-leg + load"}'::jsonb, array['Back arching','Cramping (shorten the lever)']::text[], 'Single leg, then from a bench', 'Short-lever glute bridge', 'Low risk.', '[{"finding": "Hamstring strength work improves eccentric strength and helps prevent hamstring injuries.", "source": "Nordic hamstring exercise umbrella review, Healthcare 2024", "url": "https://pubmed.ncbi.nlm.nih.gov/39120165/"}]'::jsonb, 'proven_drillpack_2026_12'
from ex;

-- Slider Hamstring Curl
with ex as (
  insert into public.exercise_library (name, category, big5_quality, body_region, equipment, cue, cues, instructions, metrics, quality, videos)
  select 'Slider Hamstring Curl', 'strength', 'max_speed', 'hamstrings', array['sliders or towel on smooth floor']::text[], 'Hips up, slide out slow', array['Hips high','Slow out (3 s)','Pull back in']::text[], 'Bridge with heels on sliders. Slide heels out slowly, pull back in. Regression for the Nordic.', array['reps']::text[], 'draft', '[]'::jsonb
  where not exists (select 1 from public.exercise_library where name = 'Slider Hamstring Curl')
  returning id
), mus as (
  insert into public.proven_exercise_muscles (exercise_library_id, muscle_key, role, coach_verified, source)
  select ex.id, mk, r, false, 'proven_drillpack_2026_12' from ex,
    (values ('biceps_femoris', 'primary'), ('semitendinosus', 'primary'), ('gluteus_maximus', 'secondary'), ('gastrocnemius', 'secondary'), ('rectus_abdominis', 'stabilizer')) as v(mk, r)
  returning 1
)
insert into public.proven_drill_guides (exercise_library_id, fault_keys, methods, doses, mistakes, progression, regression, safety, evidence, source)
select ex.id, array['overstride','backside_recovery']::text[], array['eccentric','hamstring']::text[], '{"S1": "2×6", "S2": "3×8", "S3": "3×10", "S4": "3×8 single-leg"}'::jsonb, array['Hips dropping']::text[], 'Single-leg → Nordic', 'Bridge hold', 'Expect soreness at first — build slowly.', '[{"finding": "Eccentric hamstring work builds strength and lowers hamstring injury risk.", "source": "Nordic hamstring exercise umbrella review, Healthcare 2024", "url": "https://pubmed.ncbi.nlm.nih.gov/39120165/"}]'::jsonb, 'proven_drillpack_2026_12'
from ex;

-- Copenhagen Plank
with ex as (
  insert into public.exercise_library (name, category, big5_quality, body_region, equipment, cue, cues, instructions, metrics, quality, videos)
  select 'Copenhagen Plank', 'strength', 'first_step', 'glutes / hip abductors', array['bench']::text[], 'Top leg on the bench, hips up', array['Straight line','Squeeze the top leg','Breathe']::text[], 'Side plank with the top leg on a bench (knee for short lever, ankle for long). Hold.', array['hold_seconds']::text[], 'draft', '[]'::jsonb
  where not exists (select 1 from public.exercise_library where name = 'Copenhagen Plank')
  returning id
), mus as (
  insert into public.proven_exercise_muscles (exercise_library_id, muscle_key, role, coach_verified, source)
  select ex.id, mk, r, false, 'proven_drillpack_2026_12' from ex,
    (values ('adductor_longus_pectineus', 'primary'), ('external_obliques', 'primary'), ('gluteus_medius', 'secondary'), ('tensor_fasciae_latae', 'secondary'), ('rectus_abdominis', 'stabilizer')) as v(mk, r)
  returning 1
)
insert into public.proven_drill_guides (exercise_library_id, fault_keys, methods, doses, mistakes, progression, regression, safety, evidence, source)
select ex.id, array['left_right','trunk_control']::text[], array['isometric','adductor']::text[], '{"S1": "2×10 s each, knee", "S2": "3×15 s each, knee", "S3": "3×20 s each, ankle", "S4": "3×30 s each, ankle"}'::jsonb, array['Hips sagging','Rotating']::text[], 'Long lever, then leg lifts', 'Side plank', 'Start short-lever; groin should feel worked, not painful.', '[{"finding": "Strength training supports speed development in young athletes.", "source": "Speed development in young athletes — sprint-specific training has the greatest potential", "url": "https://pure.cardiffmet.ac.uk/en/publications/speed-development-in-young-athletes/"}]'::jsonb, 'proven_drillpack_2026_12'
from ex;

-- Single-Leg Hip Thrust
with ex as (
  insert into public.exercise_library (name, category, big5_quality, body_region, equipment, cue, cues, instructions, metrics, quality, videos)
  select 'Single-Leg Hip Thrust', 'strength', 'acceleration', 'glutes / hips', array['bench']::text[], 'Drive through the heel, finish tall', array['Ribs down','Full hip lock','Pause 1 s']::text[], 'Upper back on a bench, one foot down, other knee up. Drive hips up, pause, lower.', array['reps','load']::text[], 'draft', '[]'::jsonb
  where not exists (select 1 from public.exercise_library where name = 'Single-Leg Hip Thrust')
  returning id
), mus as (
  insert into public.proven_exercise_muscles (exercise_library_id, muscle_key, role, coach_verified, source)
  select ex.id, mk, r, false, 'proven_drillpack_2026_12' from ex,
    (values ('gluteus_maximus', 'primary'), ('biceps_femoris', 'secondary'), ('semitendinosus', 'secondary'), ('gluteus_medius', 'secondary'), ('rectus_abdominis', 'stabilizer'), ('thoracolumbar_fascia', 'stabilizer')) as v(mk, r)
  returning 1
)
insert into public.proven_drill_guides (exercise_library_id, fault_keys, methods, doses, mistakes, progression, regression, safety, evidence, source)
select ex.id, array['popping_up','left_right','overstride']::text[], array['single-leg strength','hip extension']::text[], '{"S1": "2×8 each", "S2": "3×10 each", "S3": "3×10 each + load", "S4": "4×8 each heavy"}'::jsonb, array['Arching the low back','Pushing through toes']::text[], 'Load, then explosive', 'Two-leg hip thrust', 'Low risk.', '[{"finding": "Hip-extension strength underpins horizontal force in acceleration.", "source": "Petrakos et al. 2016, Sports Medicine — resisted sled sprint training meta-analysis", "url": "https://link.springer.com/article/10.1007/s40279-015-0422-8"}]'::jsonb, 'proven_drillpack_2026_12'
from ex;

-- Bent-Knee Soleus Raise
with ex as (
  insert into public.exercise_library (name, category, big5_quality, body_region, equipment, cue, cues, instructions, metrics, quality, videos)
  select 'Bent-Knee Soleus Raise', 'strength', 'max_speed', 'calves / ankles', array['bench or seated calf machine','dumbbell']::text[], 'Knees bent, heels high', array['Slow down (3 s)','Pause at top','Full range']::text[], 'Seated or bent-knee standing calf raise to target the soleus.', array['reps','load']::text[], 'draft', '[]'::jsonb
  where not exists (select 1 from public.exercise_library where name = 'Bent-Knee Soleus Raise')
  returning id
), mus as (
  insert into public.proven_exercise_muscles (exercise_library_id, muscle_key, role, coach_verified, source)
  select ex.id, mk, r, false, 'proven_drillpack_2026_12' from ex,
    (values ('soleus', 'primary'), ('gastrocnemius', 'secondary'), ('extensor_digitorum_longus', 'stabilizer')) as v(mk, r)
  returning 1
)
insert into public.proven_drill_guides (exercise_library_id, fault_keys, methods, doses, mistakes, progression, regression, safety, evidence, source)
select ex.id, array['long_contact']::text[], array['strength','ankle']::text[], '{"S1": "2×12", "S2": "3×15", "S3": "3×12 loaded", "S4": "4×10 heavy"}'::jsonb, array['Bouncing','Half reps']::text[], 'Heavier, single-leg', 'Bodyweight', 'Low risk.', '[{"finding": "Stiff, strong ankles let elite sprinters apply big force in short contacts.", "source": "Clark & Weyand — elite sprinters strike the ground with a stiff ankle, large vertical forces", "url": "https://phys.org/news/2014-08-world-class-sprinters-ground-maximize-impact.pdf"}]'::jsonb, 'proven_drillpack_2026_12'
from ex;

-- Dead Bug (anti-extension)
with ex as (
  insert into public.exercise_library (name, category, big5_quality, body_region, equipment, cue, cues, instructions, metrics, quality, videos)
  select 'Dead Bug (anti-extension)', 'strength', 'max_speed', 'core / anti-rotation', '{}'::text[], 'Low back glued to the floor', array['Ribs down','Slow reach','Exhale']::text[], 'On your back, arms and knees up. Lower opposite arm and leg slowly while keeping the low back flat.', array['reps']::text[], 'draft', '[]'::jsonb
  where not exists (select 1 from public.exercise_library where name = 'Dead Bug (anti-extension)')
  returning id
), mus as (
  insert into public.proven_exercise_muscles (exercise_library_id, muscle_key, role, coach_verified, source)
  select ex.id, mk, r, false, 'proven_drillpack_2026_12' from ex,
    (values ('rectus_abdominis', 'primary'), ('external_obliques', 'primary'), ('rectus_femoris', 'secondary'), ('thoracolumbar_fascia', 'stabilizer')) as v(mk, r)
  returning 1
)
insert into public.proven_drill_guides (exercise_library_id, fault_keys, methods, doses, mistakes, progression, regression, safety, evidence, source)
select ex.id, array['trunk_control','arm_swing']::text[], array['core','posture']::text[], '{"S1": "2×6 each", "S2": "3×8 each", "S3": "3×10 each, band", "S4": "3×10 each, weight"}'::jsonb, array['Back arching','Rushing']::text[], 'Band or weight', 'Heel taps', 'Low risk.', '[{"finding": "Strength and control training supports sprint development.", "source": "Speed development in young athletes — sprint-specific training has the greatest potential", "url": "https://pure.cardiffmet.ac.uk/en/publications/speed-development-in-young-athletes/"}]'::jsonb, 'proven_drillpack_2026_12'
from ex;

-- guide for existing: Nordic / Eccentric Hamstring
insert into public.proven_drill_guides (exercise_library_id, fault_keys, methods, doses, mistakes, progression, regression, safety, evidence, source)
select id, array['overstride','backside_recovery']::text[], array['eccentric','hamstring','injury reduction']::text[], '{"S1": "Slider curls first", "S2": "2×4, partial range", "S3": "3×5", "S4": "3×6 (≈48 reps/week building, then maintain)"}'::jsonb, array['Bending at the hips','Dropping fast']::text[], 'More range, then hold-at-angle', 'Slider hamstring curl', 'Expect soreness for the first weeks. Build slowly and keep it in the program all season.', '[{"finding": "Nordic programs improved sprinting and eccentric strength and cut hamstring injuries by up to about half.", "source": "Nordic hamstring exercise umbrella review, Healthcare 2024", "url": "https://pubmed.ncbi.nlm.nih.gov/39120165/"}, {"finding": "Nordic training improved sprint times slightly (about 0.04 s).", "source": "van Hooren et al. — NHE and sprint performance meta-analysis", "url": "https://cris.maastrichtuniversity.nl/en/publications/the-effects-of-the-nordic-hamstring-exercise-on-sprint-performanc"}, {"finding": "Build a high volume first, then maintain at about 48 reps a week.", "source": "NHE umbrella review — dose (≈48 reps/week maintenance)", "url": "https://pmc.ncbi.nlm.nih.gov/articles/PMC11311354/"}, {"finding": "In adolescents, sprint training improved top speed more than the Nordic: sprint AND Nordic, not instead of sprinting.", "source": "Sprint training vs NHE in adolescent athletes", "url": "https://katalog.lib.cas.cz/KNAV/EdsRecord/cmedm,31332988"}]'::jsonb, 'proven_drillpack_2026_12'
from public.exercise_library where name = 'Nordic / Eccentric Hamstring'
on conflict (exercise_library_id) do nothing;

-- guide for existing: Max-Velocity Wickets
insert into public.proven_drill_guides (exercise_library_id, fault_keys, methods, doses, mistakes, progression, regression, safety, evidence, source)
select id, array['overstride','low_knee_drive','rhythm_break']::text[], array['max velocity','rhythm']::text[], '{"S1": "Low wickets, short spacing, 3 runs", "S2": "4 runs", "S3": "4–5 runs", "S4": "5–6 runs"}'::jsonb, array['Spacing too long (reaching)','Looking down']::text[], 'Wider spacing as speed rises', 'Mini-hurdle march/skip', 'Set wicket spacing using the athlete height and speed.', '[{"finding": "Fast thigh motion and landing under the hip go with higher speed and force.", "source": "Thigh angular velocity relates to running speed and vertical force", "url": "https://pmc.ncbi.nlm.nih.gov/articles/PMC7595692"}]'::jsonb, 'proven_drillpack_2026_12'
from public.exercise_library where name = 'Max-Velocity Wickets'
on conflict (exercise_library_id) do nothing;

-- guide for existing: Pogo Hops
insert into public.proven_drill_guides (exercise_library_id, fault_keys, methods, doses, mistakes, progression, regression, safety, evidence, source)
select id, array['long_contact']::text[], array['plyometric','ankle stiffness']::text[], '{"S1": "2×10", "S2": "3×15", "S3": "3×20", "S4": "4×20"}'::jsonb, array['Heel crashing','Knees bending']::text[], 'Single-leg pogo', 'Ankle dribbles', 'Soft surface for youth.', '[{"finding": "Plyometric training improves reactive strength; 3 sessions/week for 7+ weeks worked best.", "source": "Plyometric jump training and reactive strength index meta-analysis, Sports Medicine 2023", "url": "https://link.springer.com/article/10.1007/s40279-023-01825-0"}]'::jsonb, 'proven_drillpack_2026_12'
from public.exercise_library where name = 'Pogo Hops'
on conflict (exercise_library_id) do nothing;

-- guide for existing: Flying 10
insert into public.proven_drill_guides (exercise_library_id, fault_keys, methods, doses, mistakes, progression, regression, safety, evidence, source)
select id, array['long_contact','low_knee_drive']::text[], array['max velocity']::text[], '{"S1": "3 reps", "S2": "3–4 reps", "S3": "4 reps", "S4": "4–5 reps"}'::jsonb, array['Short build-in','Short rest']::text[], 'Fly 10 Record-Rank', 'Build-ups', 'Stop when speed drops.', '[{"finding": "Progressive high-speed exposure helps protect hamstrings.", "source": "High-speed sprint exposure and hamstring injury prevention review, Applied Sciences 2025", "url": "https://iris.unimore.it//retrieve/handle/11380/1387580/927419/applsci-15-09003.pdf"}]'::jsonb, 'proven_drillpack_2026_12'
from public.exercise_library where name = 'Flying 10'
on conflict (exercise_library_id) do nothing;

-- guide for existing: Resisted Sled Sprint
insert into public.proven_drill_guides (exercise_library_id, fault_keys, methods, doses, mistakes, progression, regression, safety, evidence, source)
select id, array['popping_up']::text[], array['resisted sprint']::text[], '{"S1": "Partner-resisted marches", "S2": "3×10 m light", "S3": "4×15 m", "S4": "5×20 m"}'::jsonb, array['Load too heavy']::text[], 'Heavy Sled Sprint', 'Partner-resisted march', 'Coach sets load.', '[{"finding": "Heavier sleds help acceleration; light sleds help top speed.", "source": "Petrakos et al. 2016, Sports Medicine — resisted sled sprint training meta-analysis", "url": "https://link.springer.com/article/10.1007/s40279-015-0422-8"}]'::jsonb, 'proven_drillpack_2026_12'
from public.exercise_library where name = 'Resisted Sled Sprint'
on conflict (exercise_library_id) do nothing;

-- guide for existing: Depth Jump
insert into public.proven_drill_guides (exercise_library_id, fault_keys, methods, doses, mistakes, progression, regression, safety, evidence, source)
select id, array['long_contact']::text[], array['plyometric','reactive strength']::text[], '{"S1": "Not yet", "S2": "3×4 low box", "S3": "4×4", "S4": "4×5"}'::jsonb, array['Long deep landing']::text[], 'RSI Drop Jump (12 in box, recorded)', 'Snap-down', 'Stop when contacts slow down.', '[{"finding": "Reactive strength improves with plyometric training.", "source": "Plyometric jump training and reactive strength index meta-analysis, Sports Medicine 2023", "url": "https://link.springer.com/article/10.1007/s40279-023-01825-0"}]'::jsonb, 'proven_drillpack_2026_12'
from public.exercise_library where name = 'Depth Jump'
on conflict (exercise_library_id) do nothing;

-- guide for existing: Wall Drill (Knee Drive)
insert into public.proven_drill_guides (exercise_library_id, fault_keys, methods, doses, mistakes, progression, regression, safety, evidence, source)
select id, array['popping_up','low_knee_drive']::text[], array['acceleration position']::text[], '{"S1": "2×6 each", "S2": "3×6 each", "S3": "3×3 triple exchanges", "S4": "4×3 fast"}'::jsonb, array['Hips sag','Toe down']::text[], 'Knee-Drive Isometric Hold, then exchanges', 'Wall march', 'Low risk.', '[{"finding": "Acceleration needs big horizontal pushes from a forward lean.", "source": "Ken Clark interview — vertical force, heavy sleds, assisted sprinting", "url": "https://simplifaster.com/articles/sprint-kinetics-kinematics-ken-clark/"}]'::jsonb, 'proven_drillpack_2026_12'
from public.exercise_library where name = 'Wall Drill (Knee Drive)'
on conflict (exercise_library_id) do nothing;
