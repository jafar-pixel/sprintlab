-- Run only against a restored, access-restricted rehearsal database.
begin isolation level serializable;
set local search_path = proven_athlete_v2, pg_catalog;
do $$ begin
  if current_database() <> 'proven_rehearsal' then raise exception 'wrong target'; end if;
end $$;
lock table athletes, evidence_sources in share row exclusive mode;
insert into athletes(legacy_id, display_name, birth_date)
select id::text, nullif(trim(concat_ws(' ', first_name,last_name)),''), date_of_birth
from public.athletes on conflict(legacy_id) do nothing;

-- Keep full source rows in private metadata pending protocol and consent review.
-- Never promote legacy values to validated measurements or copy authorization.
create temporary table incoming on commit drop as
select 'proven_measurements/'||m.id locator, m.athlete_id::text legacy_id,
       m.measured_at observed_at, to_jsonb(m) payload from public.proven_measurements m
union all select 'proven_results/'||r.id,r.athlete_id::text,r.measured_at,to_jsonb(r)
from public.proven_results r
union all select 'videos/'||v.id,v.athlete_id::text,v.created_at,to_jsonb(v)
from public.videos v where v.athlete_id is not null;
alter table incoming add primary key(locator);
insert into evidence_sources(athlete_id,kind,observed_at,source_locator,metadata)
select a.id,'legacy',i.observed_at,i.locator,i.payload from incoming i
join athletes a using(legacy_id)
where not exists(select from evidence_sources e where e.source_locator=i.locator);
do $$ begin
  if exists(select from public.athletes p left join athletes a on a.legacy_id=p.id::text
            where a.id is null or a.birth_date is distinct from p.date_of_birth
            or a.display_name <> trim(concat_ws(' ',p.first_name,p.last_name)))
  or exists(select from incoming i left join athletes a using(legacy_id)
            left join evidence_sources e on e.source_locator=i.locator
            group by i.locator having count(e.id)<>1 or not bool_and(
              a.id is not null and e.athlete_id=a.id and e.kind='legacy'
              and e.metadata=i.payload and e.observed_at=i.observed_at))
  then raise exception 'identity or evidence discrepancy'; end if;
end $$;
commit;
