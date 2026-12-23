-- Sled zones follow the PROVEN velocity-decrement zones (Coach Jafar, 2026-12-23), read from
-- proven_intelligence.reference_values 'resisted_sprint'. A drop on a boundary takes the lower zone (50% = horizontal power).
create or replace function public.proven_sled_zone(drop_pct double precision)
returns text language sql stable set search_path = '' as $$
  select coalesce(
    (select z->>'emphasis'
       from proven_intelligence.reference_values r, jsonb_array_elements(r.value->'zones') z
      where r.subject_key = 'resisted_sprint' and r.status = 'approved'
        and drop_pct >= (z->'vdec'->>0)::float8 and drop_pct <= (z->'vdec'->>1)::float8
      order by (z->'vdec'->>0)::float8 asc limit 1),
    case when drop_pct < 5 then 'Sprint mechanics and speed' else 'Beyond PROVEN zones (over 75%)' end)
$$;
-- proven_resisted_load now takes its zone from proven_sled_zone (see 2026-12-23b).
