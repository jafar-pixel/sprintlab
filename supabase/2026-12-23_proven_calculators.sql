-- PROVEN calculators as database functions (rows in public.proven_formulas name them).
-- Approved by Coach Jafar 2026-12-23.

-- Maximal velocity from a flying sprint: v = d / t
create or replace function public.proven_max_velocity(fly_distance_m numeric, fly_time_s numeric)
returns jsonb language sql immutable set search_path = '' as $$
  select case when fly_distance_m > 0 and fly_time_s > 0 then jsonb_build_object(
    'vmax_ms', round(fly_distance_m / fly_time_s, 3),
    'vmax_mph', round(fly_distance_m / fly_time_s * 2.23694, 2),
    'vmax_kmh', round(fly_distance_m / fly_time_s * 3.6, 2)) end
$$;

-- Sprint drop-off: drop % = (rep − reference) / reference × 100.
-- reference_s null = best rep in the session so far (updates as faster reps come in).
create or replace function public.proven_sprint_dropoff(distance_m numeric, rep_times_s numeric[], reference_s numeric default null, goal_pct numeric default 3)
returns jsonb language plpgsql immutable set search_path = '' as $$
declare
  ref numeric := reference_s; best numeric; t numeric; i int := 0; d numeric;
  reps jsonb := '[]'::jsonb; in_zone int := 0; stop_at int;
begin
  foreach t in array coalesce(rep_times_s, '{}') loop
    i := i + 1;
    continue when t is null or t <= 0;
    best := least(coalesce(best, t), t);
    if reference_s is null then ref := best; end if;
    d := round((t - ref) / ref * 100, 2);
    if d <= goal_pct then in_zone := in_zone + 1; elsif stop_at is null then stop_at := i; end if;
    reps := reps || jsonb_build_object('rep', i, 'time_s', t, 'speed_ms', round(distance_m / t, 3), 'dropoff_pct', d, 'in_zone', d <= goal_pct);
  end loop;
  return jsonb_build_object('reference_s', ref, 'best_s', best, 'reps', reps, 'reps_in_zone', in_zone,
    'total_distance_m', distance_m * i, 'stop_at_rep', stop_at);
end $$;

-- Effective resistance of a friction sled: F = μk · m · g; effective load ≈ μk · m
create or replace function public.proven_sled_effective_load(sled_mass_kg numeric, mu_k numeric, body_mass_kg numeric default null)
returns jsonb language sql immutable set search_path = '' as $$
  select jsonb_build_object(
    'friction_force_n', round(mu_k * sled_mass_kg * 9.81, 1),
    'effective_load_kg', round(mu_k * sled_mass_kg, 1),
    'pct_body_mass', case when body_mass_kg > 0 then round(mu_k * sled_mass_kg / body_mass_kg * 100, 1) end)
$$;

-- Optimal drop jump height: the box height with the highest RSI among valid trials (contact ≤ 250 ms).
-- trials: [{"height_cm":30,"jump_height_m":0.32,"contact_s":0.21}, ...]  (or flight_s in place of jump_height_m)
create or replace function public.proven_drop_jump_optimal(trials jsonb, max_contact_ms numeric default 250)
returns jsonb language sql immutable set search_path = '' as $$
  with t as (
    select (x->>'height_cm')::numeric h, (x->>'contact_s')::numeric c,
           coalesce((x->>'jump_height_m')::numeric, 9.81 * ((x->>'flight_s')::numeric)^2 / 8) jh
    from jsonb_array_elements(coalesce(trials, '[]'::jsonb)) x),
  v as (select h, max(jh / c) rsi from t where c > 0 and c * 1000 <= max_contact_ms group by h)
  select jsonb_build_object(
    'rsi_by_height', (select jsonb_agg(jsonb_build_object('height_cm', h, 'rsi', round(rsi, 2)) order by h) from v),
    'optimal_height_cm', (select h from v order by rsi desc, h limit 1))
$$;
