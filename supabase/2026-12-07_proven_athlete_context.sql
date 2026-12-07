-- PROVEN athlete context: the ONE place that says who an athlete is and where they are in the flow.
-- Every screen and every AI function reads the athlete from here and nothing else.
-- `allowed` is the gate (card rules sheet): what may be shown or generated at this point in the flow.
-- SECURITY INVOKER: runs with the caller's RLS, so a coach only gets their own athletes.

create or replace function public.proven_athlete_context(p_athlete uuid)
returns jsonb
language sql
stable
security invoker
set search_path = public
as $$
with a as (
  select id, first_name, last_name, sex, date_of_birth, sport, position, level,
         coalesce(case when date_of_birth is not null then extract(year from age(date_of_birth))::int end, nullif(age, 0)) as age
  from athletes where id = p_athlete
),
body as (select height_m, height_in, body_mass_kg from proven_athlete_body where athlete_id = p_athlete),
ready as (
  select readiness_score, concerns, flagged, flag_reason, created_at
  from wellness_checkins where athlete_id = p_athlete order by created_at desc limit 1
),
closed as (
  select id, session_date, created_at, protocol
  from proven_assessment_sessions
  where athlete_id = p_athlete and status = 'closed' and category = 'battery'
  order by created_at desc
),
latest as (select * from closed limit 1),
open_s as (
  select id, step from proven_assessment_sessions
  where athlete_id = p_athlete and status = 'open' order by created_at desc limit 1
),
-- Best valid attempt per station (or rows not tied to an attempt).
best as (
  select m.exercise_key, jsonb_object_agg(m.metric, m.value) as data
  from proven_measurements m
  left join proven_assessment_attempts t on t.id = m.attempt_id
  where m.session_id = (select id from latest) and (m.attempt_id is null or t.is_best)
    and m.exercise_key not like 'scr\_%'
  group by m.exercise_key
),
screens as (
  select m.exercise_key, jsonb_object_agg(m.metric, m.value) as scores
  from proven_measurements m
  where m.session_id = (select id from latest) and m.exercise_key like 'scr\_%'
  group by m.exercise_key
),
f as (
  select id, limiter, fault_key, is_primary, coach_note, evidence,
         coalesce(evidence->>'decision', case when coach_confirmed then 'confirmed' else 'pending' end) as decision
  from proven_limiter_findings where session_id = (select id from latest)
),
confirmed as (select * from f where decision = 'confirmed'),
-- Fault → limiter bucket (faults.ts), so screen findings (bucket only) still reach drills.
fault_bucket(fault_key, bucket) as (values
  ('popping_up','strength_power'),('long_contact','strength_power'),
  ('overstride','coordination'),('trunk_control','coordination'),('low_knee_drive','coordination'),
  ('backside_recovery','coordination'),('arm_swing','coordination'),
  ('left_right','asymmetry'),('rhythm_break','rhythm')
),
fix_faults as (
  select distinct fault_key from confirmed where fault_key in (select fault_key from fault_bucket)
  union
  select fb.fault_key from confirmed c join fault_bucket fb on fb.bucket = c.limiter
  where c.fault_key not in (select fault_key from fault_bucket)
),
st as (
  select case when a.age is null then 'S2' when a.age < 13 then 'S1' when a.age < 16 then 'S2' else 'S3' end as stage from a
),
drills as (
  select jsonb_agg(jsonb_build_object(
           'name', e.name, 'category', e.category, 'cue', e.cue, 'for_faults', g.fault_keys,
           'dose', g.doses -> (select stage from st), 'mistakes', g.mistakes, 'progression', g.progression,
           'regression', g.regression, 'safety', g.safety, 'coach_approved', g.status = 'coach_approved')
         order by e.name) as list
  from proven_drill_guides g join exercise_library e on e.id = g.exercise_library_id
  where g.status <> 'retired' and g.fault_keys && (select coalesce(array_agg(fault_key), '{}') from fix_faults)
),
prog as (
  select id, start_date, weeks, status, created_at from proven_programs
  where athlete_id = p_athlete and status = 'active' order by created_at desc limit 1
),
flow as (
  select case
    when not exists (select 1 from closed) and exists (select 1 from open_s) then 'in_progress'
    when not exists (select 1 from closed) then 'not_assessed'
    when exists (select 1 from f where decision = 'pending') then 'needs_review'
    when exists (select 1 from prog where created_at >= (select created_at from latest)) then 'in_training'
    else 'reviewed'
  end as step
)
select jsonb_build_object(
  'athlete', (select jsonb_build_object('id', id, 'name', trim(first_name || ' ' || coalesce(last_name, '')), 'first_name', first_name,
                'sex', sex, 'age', age, 'stage', (select stage from st), 'sport', sport, 'position', position, 'level', level) from a),
  -- What the profile is missing; outputs that depend on it say so instead of guessing.
  'profile_gaps', (select to_jsonb(array_remove(array[
      case when a.sex is null or lower(a.sex) not in ('f','female','girl','woman','m','male','boy','man') then 'sex' end,
      case when a.date_of_birth is null or a.date_of_birth > current_date - interval '5 years' then 'date_of_birth' end,
      case when not exists (select 1 from body where coalesce(height_m, height_in) is not null) then 'height' end
    ], null)) from a),
  'body', (select to_jsonb(body) from body),
  'art', (select case when lower(coalesce(sex, '')) in ('f', 'female', 'girl', 'woman') then 'female'
                      when lower(coalesce(sex, '')) in ('m', 'male', 'boy', 'man') then 'male' else null end from a),
  'readiness', (select to_jsonb(ready) from ready),
  'flow', (select step from flow),
  'open_session', (select to_jsonb(open_s) from open_s),
  'assessment', (select jsonb_build_object('session_id', id, 'date', session_date,
                   'results', coalesce((select jsonb_object_agg(exercise_key, data) from best), '{}'::jsonb),
                   'screens', coalesce((select jsonb_object_agg(exercise_key, scores) from screens), '{}'::jsonb),
                   'protocols', protocol -> 'protocols') from latest),
  'assessments_closed', (select count(*) from closed),
  'findings', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'limiter', f.limiter, 'fault_key', f.fault_key, 'decision', f.decision,
                  'primary', f.is_primary, 'cause', f.evidence->>'cause', 'label', f.evidence->>'label', 'test', f.evidence->>'test',
                  'value', f.evidence->>'value', 'confidence', f.evidence->'confidence', 'note', f.coach_note,
                  'muscles', (select jsonb_agg(jsonb_build_object('muscle', fm.muscle_key, 'role', fm.role)) from proven_fault_muscles fm where fm.fault_key = f.fault_key)))
                from f), '[]'::jsonb),
  'drills', coalesce((select list from drills), '[]'::jsonb),
  'program', (select to_jsonb(prog) from prog),
  -- The gate: card rules by flow step.
  'allowed', jsonb_build_object(
    'result_maps', coalesce((select jsonb_agg(exercise_key) from best), '[]'::jsonb),
    'findings', exists (select 1 from latest),
    'training_guides', exists (select 1 from confirmed),
    'workout_cards', (select step from flow) = 'in_training',
    'reassess_compare', (select count(*) from closed) >= 2
  )
);
$$;

grant execute on function public.proven_athlete_context(uuid) to authenticated;
