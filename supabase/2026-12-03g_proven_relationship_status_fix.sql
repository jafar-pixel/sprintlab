-- PROVEN: fix for "violates check constraint coach_athlete_relationships_status_check".
-- When an athlete profile is saved, a trigger copies the athlete status into the
-- coach/athlete link. Athlete statuses like needs_review or archived are not allowed there
-- (only active / inactive). Archived or inactive athletes now count as inactive links;
-- every other status counts as active. Nothing else changes.

create or replace function private.sync_coach_athlete_relationship()
returns trigger language plpgsql security definer set search_path to 'public'
as $fn$
declare
  link_status text := case when coalesce(new.status, '') in ('archived', 'inactive') then 'inactive' else 'active' end;
begin
  if new.coach_id is not null and new.profile_id is not null then
    insert into public.coach_athlete_relationships (coach_profile_id, athlete_profile_id, status, updated_at)
    values (new.coach_id, new.profile_id, link_status, now())
    on conflict (coach_profile_id, athlete_profile_id) do update
      set status = excluded.status, updated_at = now();
  end if;
  return new;
end;
$fn$;
