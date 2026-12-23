-- Read-only preflight. A clear result still requires independent owner authorization.
with checks as (
 select count(*)=10 and count(*) filter(where status='passed' and reviewed_by is not null
     and reviewed_at<=now() and length(trim(evidence))>0)=10 as gates,
     array_agg(code order by code) filter(where status<>'passed') as outstanding
 from proven_athlete_v2.release_gates
), foundation as (
 select (select count(*) from proven_intelligence.framework_rules where version='1.0.0-draft')=160
    and (select count(*) from proven_intelligence.capabilities)=40
    and (select count(*) from proven_intelligence.performance_requirements)=1080
    and (select count(*) from pg_tables where schemaname='proven_athlete_v2' and rowsecurity)=33
    and not exists(select from pg_tables where schemaname='proven_athlete_v2' and
       (has_table_privilege('authenticated',format('%I.%I',schemaname,tablename),'select,insert,update,delete')
        or has_table_privilege('anon',format('%I.%I',schemaname,tablename),'select,insert,update,delete'))) as structure_ok
)
select structure_ok, outstanding, case when gates and structure_ok then 'owner review'
else 'blocked' end as release from checks cross join foundation;
