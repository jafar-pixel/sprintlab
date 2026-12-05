-- PROVEN · Athlete Bio builder: each athlete's own checklist (intake, Bio Scans, assessments).
-- Not a fixed process: the coach picks the items per athlete. Done-ness is read from the real
-- data (height on file, Body Check measured, tests saved…); manual_done is for items the coach ticks.
create table if not exists public.proven_athlete_checklist (
  athlete_id  uuid not null references public.athletes(id) on delete cascade,
  item_key    text not null,
  kind        text not null check (kind in ('intake', 'bio_scan', 'assessment')),
  sort        int  not null default 0,
  manual_done boolean not null default false,
  done_at     timestamptz,
  added_by    uuid references public.profiles(id) default private.current_profile_id(),
  added_at    timestamptz not null default now(),
  primary key (athlete_id, item_key)
);
alter table public.proven_athlete_checklist enable row level security;
drop policy if exists pac_read on public.proven_athlete_checklist;
create policy pac_read on public.proven_athlete_checklist for select to authenticated
  using (private.is_staff() or private.can_access_athlete_id(athlete_id));
drop policy if exists pac_write on public.proven_athlete_checklist;
create policy pac_write on public.proven_athlete_checklist for all to authenticated
  using (private.is_staff()) with check (private.is_staff());
