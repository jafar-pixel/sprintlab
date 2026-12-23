-- PROVEN calculators, part 2 (approved by Coach Jafar 2026-12-23).
-- Short sprint predictor and jump/bounding controls read Frank Dick's control tables from
-- proven_intelligence.reference_values; the resisted sprint load engine reads the PROVEN
-- velocity-decrement zones from the same table.

-- Short sprint predictor (Dick control ranges). input: 30m_blocks | 30m_fly | 60m_blocks | 100m | 200m | 150m | 250m.
-- Table: 100/200 m are electronic (FAT); the rest are hand times. hand_adj converts between them (BrianMac: +0.25–0.30 s).
-- Each band gives two anchors (its low and high values); the input is placed between adjacent anchors
-- and every other distance is linearly interpolated. Outside the table it clamps and warns.
create or replace function public.proven_sprint_predict(input text, time_s numeric, timing text default 'hand', hand_adj numeric default 0.25)
returns jsonb language plpgsql stable set search_path = '' as $$
declare
  tbl jsonb; cols text[]; key text; col int; t numeric := time_s; warn text;
  anchors numeric[][] := '{}'; band jsonb; i int; j int; n int; lo int; f numeric := 0; out jsonb := '{}'::jsonb; v numeric;
begin
  select value into tbl from proven_intelligence.reference_values
   where subject_key = 'sprint_controls_dick' and status = 'approved' order by created_at desc limit 1;
  if tbl is null or time_s is null or time_s <= 0 then return null; end if;
  key := case input when '30m_blocks' then 'blocks30' when '30m_fly' then 'fly30' when '60m_blocks' then 'blocks60'
    when '100m' then 'fat100' when '200m' then 'fat200' when '150m' then 'standing150' when '250m' then 'standing250' end;
  if key is null then return jsonb_build_object('error', 'input must be 30m_blocks, 30m_fly, 60m_blocks, 100m, 200m, 150m or 250m'); end if;
  select array_agg(x order by o) into cols from jsonb_array_elements_text(tbl->'band_columns') with ordinality a(x, o);
  col := array_position(cols, key);
  -- the table's own timing for this distance
  if key in ('fat100','fat200') and timing = 'hand' then t := time_s + hand_adj; end if;
  if key not in ('fat100','fat200') and timing = 'electronic' then t := time_s - hand_adj; end if;
  n := 0;
  for band in select * from jsonb_array_elements(tbl->'bands') loop
    for j in 0..1 loop
      n := n + 1;
      anchors := anchors || array[(select array_agg((band->>(2*(k-1)+j))::numeric order by k) from generate_series(1, array_length(cols,1)) k)];
    end loop;
  end loop;
  if t <= anchors[1][col] then lo := 1; f := 0; warn := 'faster than the table: clamped to its fastest band';
  elsif t >= anchors[n][col] then lo := n - 1; f := 1; warn := 'slower than the table: clamped to its slowest band';
  else
    for i in 1..n-1 loop
      if t >= anchors[i][col] and t <= anchors[i+1][col] then
        lo := i; f := case when anchors[i+1][col] = anchors[i][col] then 0 else (t - anchors[i][col]) / (anchors[i+1][col] - anchors[i][col]) end;
        exit;
      end if;
    end loop;
  end if;
  for i in 1..array_length(cols,1) loop
    v := round(anchors[lo][i] + f * (anchors[lo+1][i] - anchors[lo][i]), 2);
    out := out || jsonb_build_object(cols[i], v);
  end loop;
  return jsonb_build_object(
    'input', input, 'time_s', time_s, 'timing', timing, 'table_time_s', t,
    'predicted', jsonb_build_object(
      '30m_blocks_hand', out->'blocks30', '30m_fly_hand', out->'fly30', '60m_blocks_hand', out->'blocks60',
      '100m_electronic', out->'fat100', '100m_hand', round((out->>'fat100')::numeric - hand_adj, 2),
      '200m_electronic', out->'fat200', '200m_hand', round((out->>'fat200')::numeric - hand_adj, 2),
      '150m_standing_hand', out->'standing150', '250m_standing_hand', out->'standing250'),
    'warning', warn,
    'source', 'Frank W. Dick, Track Technique #109 (1989), Table 1 — coaching estimate, not a standard');
end $$;

-- Jump and bounding control ranges for a 100 m target time (Dick Table 2). Keeps the source's gaps.
create or replace function public.proven_bounding_targets(target_100m_s numeric)
returns jsonb language sql stable set search_path = '' as $$
  with t as (select value v from proven_intelligence.reference_values
              where subject_key = 'bounding_controls_dick' and status = 'approved' order by created_at desc limit 1),
  b as (select band, ((band->>0)::numeric + (band->>1)::numeric) / 2 mid,
               target_100m_s between (band->>0)::numeric and (band->>1)::numeric inside
          from t, jsonb_array_elements(t.v->'bands') band)
  select jsonb_build_object(
    'target_100m_s', target_100m_s,
    'in_band', inside,
    'band', jsonb_build_object('target100', jsonb_build_array(band->0, band->1), 'standing_long_jump_m', jsonb_build_array(band->2, band->3),
      'jump_reach_cm', jsonb_build_array(band->4, band->5), 'bounds3_m', jsonb_build_array(band->6, band->7),
      'bounds5_m', jsonb_build_array(band->8, band->9), 'bounds10_m', jsonb_build_array(band->10, band->11)),
    'note', case when inside then null else 'between the table''s bands: nearest band shown' end,
    'source', 'Frank W. Dick, Track Technique #109 (1989), Table 2')
  from b order by inside desc, abs(mid - target_100m_s) limit 1
$$;

-- Resisted sprint load engine (sled or cable such as T-APEX), from the athlete's own load–velocity profile.
-- trials: [{"load":15,"v":7.2}, ...]  load in kgf (cable) or effective kgf for a sled; v in m/s.
-- v(L) = a − bL by least squares (with v0 at load 0 as a point); L_target = (a − v_target)/b; v_target = v0(1 − Vdec/100).
-- Sled: plates needed = L_target / μk. Power = F·v. Zone from the PROVEN velocity-decrement zones.
create or replace function public.proven_resisted_load(body_mass_kg numeric, v0 numeric, trials jsonb, target_vdec numeric, equipment text default 'cable', mu_k numeric default null)
returns jsonb language plpgsql stable set search_path = '' as $$
declare
  nn int; sx numeric; sy numeric; sxx numeric; sxy numeric; syy numeric; b numeric; a numeric; r2 numeric;
  vt numeric; lt numeric; f numeric; p numeric; zone text; warn text;
begin
  with pts as (
    select 0::numeric x, v0 y where v0 > 0
    union all
    select (e->>'load')::numeric, (e->>'v')::numeric from jsonb_array_elements(coalesce(trials, '[]'::jsonb)) e
     where (e->>'load') is not null and (e->>'v') is not null)
  select count(*), sum(x), sum(y), sum(x*x), sum(x*y), sum(y*y) into nn, sx, sy, sxx, sxy, syy from pts;
  if nn < 2 or (nn*sxx - sx*sx) = 0 then return jsonb_build_object('error', 'needs v0 and at least one loaded trial'); end if;
  b := -(nn*sxy - sx*sy) / (nn*sxx - sx*sx);
  a := (sy + b*sx) / nn;
  r2 := case when (nn*syy - sy*sy) > 0 then power(nn*sxy - sx*sy, 2) / ((nn*sxx - sx*sx) * (nn*syy - sy*sy)) end;
  if nn = 2 then warn := 'two-point estimate: add more loaded trials for a reliable profile'; end if;
  vt := v0 * (1 - target_vdec / 100);
  lt := greatest(0, (a - vt) / b);
  f := lt * 9.80665;
  p := f * vt;
  select z->>'emphasis' into zone
    from proven_intelligence.reference_values r, jsonb_array_elements(r.value->'zones') z
   where r.subject_key = 'resisted_sprint' and r.status = 'approved'
     and target_vdec >= (z->'vdec'->>0)::numeric and target_vdec <= (z->'vdec'->>1)::numeric
   order by (z->'vdec'->>0)::numeric desc limit 1;
  return jsonb_build_object(
    'profile', jsonb_build_object('a_ms', round(a, 3), 'b_ms_per_kgf', round(b, 4), 'r2', round(r2, 3), 'points', nn),
    'target_vdec_pct', target_vdec, 'target_velocity_ms', round(vt, 2),
    'load_kgf', round(lt, 1), 'relative_load_pct', case when body_mass_kg > 0 then round(100 * lt / body_mass_kg, 1) end,
    'resistance_force_n', round(f, 1), 'resistance_power_w', round(p, 0),
    'relative_power_w_per_kg', case when body_mass_kg > 0 then round(p / body_mass_kg, 2) end,
    'sled_plates_kg', case when equipment = 'sled' and mu_k > 0 then round(lt / mu_k, 1) end,
    'equipment', equipment, 'zone', zone, 'warning', warn);
end $$;
