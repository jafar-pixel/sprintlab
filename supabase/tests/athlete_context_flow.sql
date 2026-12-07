-- Release check: the athlete context and gate across every flow state, for a boy and a girl.
-- Runs inside a transaction that is always rolled back. Raises an exception on the first failure.
begin;
do $t$
declare
  coach uuid := (select coach_id from athletes where coach_id is not null limit 1);
  sx text;
  a uuid; s1 uuid; s2 uuid; att uuid; f uuid; c jsonb;
  procedure_ok boolean;
begin
  foreach sx in array array['male','female'] loop
    insert into athletes (coach_id, first_name, last_name, sex, date_of_birth, sport, position)
      values (coach, 'Test', sx, sx, current_date - interval '16 years', 'Track', '100m') returning id into a;

    -- 1. not assessed
    c := proven_athlete_context(a);
    if c->>'flow' <> 'not_assessed' then raise exception '% step1 flow=%', sx, c->>'flow'; end if;
    if c->>'art' <> sx then raise exception '% art=%', sx, c->>'art'; end if;
    if (c->'allowed'->>'findings')::boolean or (c->'allowed'->>'training_guides')::boolean then raise exception '% step1 allowed %', sx, c->'allowed'; end if;
    if c->'profile_gaps' ? 'sex' or c->'profile_gaps' ? 'date_of_birth' then raise exception '% gaps %', sx, c->'profile_gaps'; end if;

    -- 2. assessment open
    insert into proven_assessment_sessions (athlete_id, session_date, capture_mode, category, status, step)
      values (a, current_date, 'single_device', 'battery', 'open', 'testing') returning id into s1;
    c := proven_athlete_context(a);
    if c->>'flow' <> 'in_progress' then raise exception '% step2 flow=%', sx, c->>'flow'; end if;

    -- 3. closed with a best attempt, a non-best attempt and a pending finding
    insert into proven_assessment_attempts (session_id, athlete_id, exercise_key, test_key, attempt_no, status, is_valid, is_best)
      values (s1, a, 'fly20', 'fly20', 1, 'analysed', true, true) returning id into att;
    insert into proven_measurements (session_id, attempt_id, athlete_id, exercise_key, metric, value, unit, source, calibration_status, measured_at)
      values (s1, att, a, 'fly20', 'gate_total', 3.41, 's', 'timing_gate', 'not_applicable', now());
    insert into proven_assessment_attempts (session_id, athlete_id, exercise_key, test_key, attempt_no, status, is_valid, is_best)
      values (s1, a, 'fly20', 'fly20', 2, 'analysed', true, false) returning id into att;
    insert into proven_measurements (session_id, attempt_id, athlete_id, exercise_key, metric, value, unit, source, calibration_status, measured_at)
      values (s1, att, a, 'fly20', 'gate_total', 3.60, 's', 'timing_gate', 'not_applicable', now());
    insert into proven_limiter_findings (session_id, limiter, fault_key, source, coach_confirmed, evidence)
      values (s1, 'coordination', 'overstride', 'ai_agent', false, '{"label":"Foot ahead of hip"}') returning id into f;
    update proven_assessment_sessions set status = 'closed' where id = s1;
    c := proven_athlete_context(a);
    if c->>'flow' <> 'needs_review' then raise exception '% step3 flow=%', sx, c->>'flow'; end if;
    if (c->'assessment'->'results'->'fly20'->>'gate_total')::numeric <> 3.41 then raise exception '% best attempt not used: %', sx, c->'assessment'->'results'; end if;
    if not (c->'allowed'->'result_maps') ? 'fly20' or (c->'allowed'->'result_maps') ? 'cmj' then raise exception '% result_maps %', sx, c->'allowed'->'result_maps'; end if;
    if (c->'allowed'->>'training_guides')::boolean then raise exception '% guides before review', sx; end if;
    if jsonb_array_length(c->'drills') <> 0 then raise exception '% drills before review', sx; end if;

    -- 4. coach confirms
    update proven_limiter_findings set coach_confirmed = true, evidence = evidence || '{"decision":"confirmed"}' where id = f;
    c := proven_athlete_context(a);
    if c->>'flow' <> 'reviewed' then raise exception '% step4 flow=%', sx, c->>'flow'; end if;
    if not (c->'allowed'->>'training_guides')::boolean then raise exception '% guides after confirm', sx; end if;
    if jsonb_array_length(coalesce(c->'findings'->0->'muscles', '[]')) = 0 then raise exception '% finding muscles missing', sx; end if;
    if (c->'allowed'->>'workout_cards')::boolean then raise exception '% workout cards before plan', sx; end if;

    -- 5. plan built
    insert into proven_programs (athlete_id, start_date, weeks, focus, plan, status)
      values (a, current_date, 4, '{overstride}', '{"weeks":[]}', 'active');
    c := proven_athlete_context(a);
    if c->>'flow' <> 'in_training' then raise exception '% step5 flow=%', sx, c->>'flow'; end if;
    if not (c->'allowed'->>'workout_cards')::boolean then raise exception '% workout cards with plan', sx; end if;
    if (c->'allowed'->>'reassess_compare')::boolean then raise exception '% compare before retest', sx; end if;

    -- 6. retest closed
    insert into proven_assessment_sessions (athlete_id, session_date, capture_mode, category, status, step, created_at)
      values (a, current_date, 'single_device', 'battery', 'closed', 'report', now() + interval '1 minute') returning id into s2;
    c := proven_athlete_context(a);
    if not (c->'allowed'->>'reassess_compare')::boolean then raise exception '% compare after retest', sx; end if;

    raise notice '% athlete: all 6 flow states pass', sx;
  end loop;
end
$t$;
rollback;
