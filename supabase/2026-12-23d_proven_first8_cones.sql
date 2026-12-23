-- PROVEN calculators, part 4 (approved by Coach Jafar 2026-12-23): first 8 steps out of the blocks, cone spacing.
-- Reference data: proven_intelligence.reference_values subject_key 'block_start_first8' (Čoh, Tomažin & Štuhec 2006).
create or replace function public.proven_first8_cones(target_total_m numeric default null, origin_m numeric default 0, actual_m numeric[] default null)
returns jsonb language plpgsql stable set search_path = '' as $$
declare
  ref jsonb; ref_total numeric; scale numeric; i int; len numeric; pos numeric := coalesce(origin_m, 0);
  steps jsonb := '[]'::jsonb; act numeric;
begin
  select value into ref from proven_intelligence.reference_values
   where subject_key = 'block_start_first8' and status = 'approved' order by created_at desc limit 1;
  if ref is null then return null; end if;
  select sum((r->>1)::numeric) into ref_total from jsonb_array_elements(ref->'table4_single_trial'->'rows') r;
  if target_total_m is not null and target_total_m <= 0 then return jsonb_build_object('error', 'target must be above 0'); end if;
  scale := coalesce(target_total_m, ref_total) / ref_total;
  for i in 0..7 loop
    len := round(((ref->'table4_single_trial'->'rows'->i->>1)::numeric) * scale, 2);
    pos := pos + len;
    act := case when actual_m is not null and array_length(actual_m, 1) >= i + 1 then actual_m[i + 1] end;
    steps := steps || jsonb_build_object(
      'step', i + 1, 'foot', case when i % 2 = 0 then 'R' else 'L' end,
      'reference_length_m', (ref->'table4_single_trial'->'rows'->i->>1)::numeric,
      'gap_m', len, 'cone_m', round(pos, 2), 'cone_ft', round(pos / 0.3048, 2),
      'actual_m', act, 'deviation_cm', case when act is not null then round((act - pos) * 100, 0) end,
      'cue', ref->'cone_cues'->>i);
  end loop;
  return jsonb_build_object('reference_total_m', ref_total, 'target_total_m', coalesce(target_total_m, ref_total),
    'scale', round(scale, 3), 'origin_m', coalesce(origin_m, 0), 'steps', steps,
    'note', 'Uniform scaling of one elite sprinter''s pattern (Čoh et al. 2006); refit from filmed contacts rather than forcing feet to cones.');
end $$;
