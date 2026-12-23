-- PROVEN calculators, part 3 (approved by Coach Jafar 2026-12-23): average sprint speed and step metrics.
-- Rows in public.proven_formulas: sprint_predict, bounding_targets, resisted_load, sprint_speed, step_metrics.

create or replace function public.proven_sprint_speed(distance numeric, time_s numeric, unit text default 'm')
returns jsonb language sql immutable set search_path = '' as $$
  with d as (select case when unit in ('yd','yards') then distance * 0.9144 else distance end m)
  select case when d.m > 0 and time_s > 0 then jsonb_build_object(
    'distance_m', round(d.m, 2), 'speed_ms', round(d.m / time_s, 3),
    'speed_kmh', round(d.m / time_s * 3.6, 2), 'speed_mph', round(d.m / time_s * 2.23694, 2)) end
  from d
$$;

create or replace function public.proven_step_metrics(distance numeric, time_s numeric, steps numeric, unit text default 'm')
returns jsonb language sql immutable set search_path = '' as $$
  with d as (select case when unit in ('yd','yards') then distance * 0.9144 else distance end m)
  select case when d.m > 0 and time_s > 0 and steps > 0 then jsonb_build_object(
    'distance_m', round(d.m, 2), 'time_s', time_s, 'steps', steps,
    'step_length_m', round(d.m / steps, 3),
    'stride_length_m', round(2 * d.m / steps, 3),
    'step_frequency_hz', round(steps / time_s, 2),
    'cadence_spm', round(steps / time_s * 60, 0),
    'avg_velocity_ms', round((d.m / steps) * (steps / time_s), 3)) end
  from d
$$;
