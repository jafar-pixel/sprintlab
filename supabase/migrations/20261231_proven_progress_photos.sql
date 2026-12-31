-- Before / after progress photos (front, side, back) for adults with look-good, glute or fat-loss goals.
-- Private: only people who can access the athlete (the athlete, their coach, admins) can see them.
create table if not exists public.proven_progress_photos (
  id uuid primary key default gen_random_uuid(),
  athlete_id uuid not null references public.athletes(id) on delete cascade,
  storage_path text not null unique,
  pose text not null check (pose in ('front', 'side', 'back')),
  taken_on date not null default current_date,
  weight_lb numeric check (weight_lb is null or weight_lb > 0),
  uploaded_by uuid not null default private.current_profile_id(),
  created_at timestamptz not null default now()
);
create index if not exists proven_progress_photos_athlete on public.proven_progress_photos (athlete_id, taken_on);
alter table public.proven_progress_photos enable row level security;

create policy progress_photos_read on public.proven_progress_photos for select
  using (private.can_access_athlete_id(athlete_id));
create policy progress_photos_insert on public.proven_progress_photos for insert
  with check (uploaded_by = private.current_profile_id() and private.can_access_athlete_id(athlete_id));
create policy progress_photos_delete on public.proven_progress_photos for delete
  using (uploaded_by = private.current_profile_id() or private.is_staff());

insert into storage.buckets (id, name, public) values ('proven-progress-photos', 'proven-progress-photos', false)
  on conflict (id) do nothing;

create policy progress_photos_storage_insert on storage.objects for insert
  with check (bucket_id = 'proven-progress-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy progress_photos_storage_read on storage.objects for select
  using (bucket_id = 'proven-progress-photos' and exists (
    select 1 from public.proven_progress_photos p where p.storage_path = objects.name and private.can_access_athlete_id(p.athlete_id)));
create policy progress_photos_storage_delete on storage.objects for delete
  using (bucket_id = 'proven-progress-photos' and ((storage.foldername(name))[1] = (select auth.uid())::text or private.is_staff()));
