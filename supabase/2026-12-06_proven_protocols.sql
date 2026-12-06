-- PROVEN protocol library (approved in the intake/assessment workbook, 2026-12-06).
-- One row per test protocol, versioned. v1.0 is the editable draft until validated.
-- Sessions pin the version they ran in proven_assessment_sessions.protocol.

create table if not exists public.proven_protocols (
  id uuid primary key default gen_random_uuid(),
  test_key text not null,                 -- battery id (cmj, start10, …) or screen id
  version text not null default '1.0',
  status text not null default 'draft' check (status in ('draft','published','retired')),
  stage text not null check (stage in ('intake','body','screen','performance')),
  sort int not null,
  name text not null,
  setup text,
  attempts int not null default 1,
  sets int not null default 1,
  rest_s int not null default 0,
  best_rule text,                         -- how the best valid attempt is picked, in words
  best_metric text[],                     -- measurement keys, first present wins
  best_direction text check (best_direction in ('max','min')),
  joint_focus text,
  validity text,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  unique (test_key, version)
);

create table if not exists public.proven_protocol_steps (
  id uuid primary key default gen_random_uuid(),
  protocol_id uuid not null references public.proven_protocols(id) on delete cascade,
  step_no int not null,
  kind text not null check (kind in ('setup','explain','practice','record','validate','rest','select')),
  instruction text not null,
  saved_output text,
  unique (protocol_id, step_no)
);

create table if not exists public.proven_protocol_phases (
  id uuid primary key default gen_random_uuid(),
  protocol_id uuid not null references public.proven_protocols(id) on delete cascade,
  phase_no int not null,
  name text not null,
  unique (protocol_id, phase_no)
);

alter table public.proven_assessment_attempts add column if not exists is_valid boolean;
alter table public.proven_assessment_attempts add column if not exists is_best boolean not null default false;

alter table public.proven_protocols enable row level security;
alter table public.proven_protocol_steps enable row level security;
alter table public.proven_protocol_phases enable row level security;
drop policy if exists protocols_read on public.proven_protocols;
drop policy if exists protocols_write on public.proven_protocols;
drop policy if exists protocol_steps_read on public.proven_protocol_steps;
drop policy if exists protocol_steps_write on public.proven_protocol_steps;
drop policy if exists protocol_phases_read on public.proven_protocol_phases;
drop policy if exists protocol_phases_write on public.proven_protocol_phases;
create policy protocols_read on public.proven_protocols for select to authenticated using (true);
create policy protocols_write on public.proven_protocols for all to authenticated using (private.is_staff()) with check (private.is_staff());
create policy protocol_steps_read on public.proven_protocol_steps for select to authenticated using (true);
create policy protocol_steps_write on public.proven_protocol_steps for all to authenticated using (private.is_staff()) with check (private.is_staff());
create policy protocol_phases_read on public.proven_protocol_phases for select to authenticated using (true);
create policy protocol_phases_write on public.proven_protocol_phases for all to authenticated using (private.is_staff()) with check (private.is_staff());

-- ── v1.0 seed, from the workbook ───────────────────────────────────────────
insert into public.proven_protocols (test_key, stage, sort, name, setup, attempts, sets, rest_s, best_rule, best_metric, best_direction, joint_focus, validity) values
 ('intake','intake',0,'Intake and readiness','Identity, consent, goals and history, readiness (sleep, fatigue, soreness, pain, illness, recent exertion).',1,1,0,null,null,null,null,'Coach decides proceed, modify or defer. Maximal tests blocked when unsafe.'),
 ('body','body',1,'Body Check','Side view, whole body visible, two cones 10 m apart. Stand tall, overhead squat ×3, single-leg balance each side, 10 m walk.',1,1,0,null,null,null,'Whole body','Raw clip kept. Missing data recorded, not guessed.'),
 ('scr_posture','screen',10,'Static posture','Front, back, left, right; hold 5 s each.',1,1,0,null,null,null,'Head, shoulder, trunk, pelvis, knee and ankle alignment','Full body visible; descriptive, not a diagnosis.'),
 ('scr_ohs','screen',11,'Overhead squat','3 controlled repetitions; front and side.',3,1,0,null,null,null,'Shoulder elevation, trunk inclination, hip/knee flexion, ankle dorsiflexion','Record descent, bottom, ascent.'),
 ('scr_sls','screen',12,'Single-leg squat','3 controlled repetitions per leg; front and side.',3,1,0,null,null,null,'Pelvic drop, trunk lean, hip/knee flexion, frontal knee alignment, ankle','Compare sides under the same conditions.'),
 ('scr_ankle','screen',13,'Ankle mobility (knee-to-wall)','3 attempts each side; heel down.',3,1,0,null,null,null,'Tibia inclination, toe-wall distance, dorsiflexion','Reject heel lift or foot movement.'),
 ('scr_hip','screen',14,'Hip flexion and stability','3 active knee raises per side; front and side.',3,1,0,null,null,null,'Hip flexion, pelvic tilt, trunk lean, stance knee and ankle control','Distinguish active control from passive range.'),
 ('scr_wall','screen',15,'Sprint position (wall drill)','3 repetitions each side; side view.',3,1,0,null,null,null,'Torso/shin inclination, stance hip extension, swing hip/knee flexion','Verify alignment and a controlled switch.'),
 ('cmj','performance',21,'Countermovement jump','Level surface; side and optional front view; standardize arm use.',3,1,120,'Highest valid jump height','{heightCm}','max','Hip, knee, ankle','Record method.'),
 ('broad','performance',22,'Broad jump','Takeoff line, calibrated landing area; side view.',3,1,120,'Longest valid distance to the nearest landing mark','{distanceM}','max','Hip, knee, ankle, shoulder','Landing must be stuck.'),
 ('hops','performance',23,'Pogo jumps','Level surface; feet visible; side view; 10 contacts per set.',1,2,120,'Median valid contact/flight per set; both sets kept','{bestRsi}','max','Ankle, knee, hip, trunk','Feet in frame every landing.'),
 ('drop12','performance',24,'Drop jump RSI','Coach-selected box height, recorded; side view; step off.',3,1,180,'Highest valid RSI = jump height / contact time','{rsi}','max','Hip, knee, ankle','Step off, do not jump off.'),
 ('start10','performance',25,'40-yard dash','0/10/20/30/40 yd lines; gates; side views covering the phases; runoff.',3,1,300,'Lowest valid 40 yd time; all splits kept from the same attempt','{gate_total,total}','min','Hip, knee, ankle, trunk','Start from a still position.'),
 ('fly20','performance',26,'30 m fly','Recorded run-in, 30 m timed zone, runoff; gates and side views.',3,1,300,'Lowest valid fly time; speed = 30 m / time','{gate_total,total}','min','Hip, knee, ankle, trunk','Run-in recorded.'),
 ('accelDecel','performance',27,'Acceleration to deceleration','Marked acceleration and braking zones; record entry speed and stop criteria.',3,1,180,'Shortest valid stopping distance at comparable entry speed','{stopDistanceM}','min','Trunk, hip, knee, ankle','Comparable entry speed.'),
 ('agility5105','performance',28,'5-10-5','Three lines 5 yd apart; middle start/finish; wide and turn views.',2,2,180,'Lowest valid time per direction; line touches verified','{totalS}','min','Hip, knee, ankle, trunk','Hand touches every line.')
on conflict (test_key, version) do nothing;

-- Station administration: the same seven steps for every performance station.
insert into public.proven_protocol_steps (protocol_id, step_no, kind, instruction, saved_output)
select p.id, s.n, s.kind, s.instr, s.out from public.proven_protocols p
cross join (values
 (1,'setup','Set up and calibrate; verify views, scale, frame rate and device sync.','Station configuration and calibration'),
 (2,'explain','Explain and demonstrate the protocol and cues.','Instruction completed'),
 (3,'practice','Familiarization; coach confirms the athlete is ready. Not scored.','Practice status'),
 (4,'record','Capture the numbered attempt; keep raw video and sensor data.','Attempt, recordings, timestamps'),
 (5,'validate','Validate the measurement and the movement; repeat or defer if invalid.','Validity, reason, measurements, confidence'),
 (6,'rest','Rest for the protocol''s recovery time; repeat until the target or the coach stops.','Rest and attempt history'),
 (7,'select','Select the best valid result; summarize and advance.','Selected attempt and station status')
) as s(n, kind, instr, out)
where p.stage = 'performance' and p.version = '1.0'
on conflict (protocol_id, step_no) do nothing;

insert into public.proven_protocol_phases (protocol_id, phase_no, name)
select p.id, ph.n, ph.name from public.proven_protocols p
join (values
 ('cmj',1,'Stand'),('cmj',2,'Descent'),('cmj',3,'Braking'),('cmj',4,'Propulsion'),('cmj',5,'Flight'),('cmj',6,'Landing'),
 ('broad',1,'Setup'),('broad',2,'Load'),('broad',3,'Takeoff'),('broad',4,'Flight'),('broad',5,'Landing'),('broad',6,'Stabilize'),
 ('hops',1,'Contact'),('hops',2,'Compression'),('hops',3,'Rebound'),('hops',4,'Flight'),
 ('drop12',1,'Drop'),('drop12',2,'Contact'),('drop12',3,'Compression'),('drop12',4,'Rebound'),('drop12',5,'Flight'),('drop12',6,'Landing'),
 ('start10',1,'Setup'),('start10',2,'First movement'),('start10',3,'Acceleration'),('start10',4,'Transition'),('start10',5,'Max velocity'),
 ('fly20',1,'Build-up'),('fly20',2,'Entry'),('fly20',3,'Stance'),('fly20',4,'Toe-off'),('fly20',5,'Recovery'),('fly20',6,'Exit'),
 ('accelDecel',1,'Start'),('accelDecel',2,'Acceleration'),('accelDecel',3,'Braking preparation'),('accelDecel',4,'Braking contacts'),('accelDecel',5,'Stop'),
 ('agility5105',1,'Start'),('agility5105',2,'5 yd'),('agility5105',3,'Turn'),('agility5105',4,'10 yd'),('agility5105',5,'Turn'),('agility5105',6,'Final 5 yd')
) as ph(k, n, name) on ph.k = p.test_key and p.version = '1.0'
on conflict (protocol_id, phase_no) do nothing;
