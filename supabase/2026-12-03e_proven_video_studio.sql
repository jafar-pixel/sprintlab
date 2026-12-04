-- PROVEN Video Analysis Studio
-- Coach analysis on ANY video (no assessment or athlete profile needed):
--   proven_video_notes   — drawings, voice-overs (telestration) and text notes on a clip
--   proven_video_reports — the AI analysis of one clip (it watches the video + the pose numbers)
--   storage bucket proven-voice — the voice-over audio
-- Who can see them follows the video: if you can see the video, you can see its analysis.
-- Typographic ’ used in text on purpose (the Supabase SQL editor splits on straight quotes).

create table if not exists public.proven_video_notes (
  id uuid primary key default gen_random_uuid(),
  video_id uuid not null references public.videos(id) on delete cascade,
  author_profile_id uuid not null default private.current_profile_id() references public.profiles(id),
  kind text not null check (kind in ('drawing', 'voiceover', 'note')),
  t_start numeric,                 -- seconds into the clip
  t_end numeric,
  title text,
  body text,                       -- text note
  shapes jsonb,                    -- drawings (normalized 0..1 coordinates)
  timeline jsonb,                  -- voice-over: play/pause/seek/draw events in ms from the start
  audio_path text,                 -- voice-over audio in bucket proven-voice
  duration_ms integer,
  visible_to_athlete boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists proven_video_notes_video on public.proven_video_notes(video_id, created_at);

create table if not exists public.proven_video_reports (
  id uuid primary key default gen_random_uuid(),
  video_id uuid not null references public.videos(id) on delete cascade,
  athlete_id uuid references public.athletes(id) on delete set null,
  author_profile_id uuid not null default private.current_profile_id() references public.profiles(id),
  report jsonb not null,           -- summary, phases, faults (with times), strengths, cards
  measurements jsonb,              -- the pose numbers it used
  model text,
  watched_video boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists proven_video_reports_video on public.proven_video_reports(video_id, created_at desc);
create index if not exists proven_video_reports_athlete on public.proven_video_reports(athlete_id, created_at desc);

alter table public.proven_video_notes enable row level security;
alter table public.proven_video_reports enable row level security;

-- A video is visible ⇒ its notes and reports are visible (the videos table’s own rules decide).
-- Athletes only see notes their coach marked visible.
drop policy if exists pvn_read on public.proven_video_notes;
create policy pvn_read on public.proven_video_notes for select to authenticated using (
  exists (select 1 from public.videos v where v.id = video_id)
  and (visible_to_athlete or author_profile_id = private.current_profile_id() or private.current_profile_role() in ('coach', 'admin'))
);
drop policy if exists pvn_insert on public.proven_video_notes;
create policy pvn_insert on public.proven_video_notes for insert to authenticated with check (
  author_profile_id = private.current_profile_id() and exists (select 1 from public.videos v where v.id = video_id)
);
drop policy if exists pvn_change on public.proven_video_notes;
create policy pvn_change on public.proven_video_notes for update to authenticated using (author_profile_id = private.current_profile_id());
drop policy if exists pvn_delete on public.proven_video_notes;
create policy pvn_delete on public.proven_video_notes for delete to authenticated using (
  author_profile_id = private.current_profile_id() or private.current_profile_role() = 'admin'
);

drop policy if exists pvr_read on public.proven_video_reports;
create policy pvr_read on public.proven_video_reports for select to authenticated using (
  exists (select 1 from public.videos v where v.id = video_id)
);
drop policy if exists pvr_insert on public.proven_video_reports;
create policy pvr_insert on public.proven_video_reports for insert to authenticated with check (
  author_profile_id = private.current_profile_id() and exists (select 1 from public.videos v where v.id = video_id)
);
drop policy if exists pvr_delete on public.proven_video_reports;
create policy pvr_delete on public.proven_video_reports for delete to authenticated using (
  author_profile_id = private.current_profile_id() or private.current_profile_role() = 'admin'
);

-- Voice-over audio: upload into your own folder; anyone who can see the note can play it.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('proven-voice', 'proven-voice', false, 52428800, array['audio/webm', 'audio/ogg', 'audio/mp4', 'audio/mpeg', 'audio/aac', 'audio/wav'])
on conflict (id) do nothing;

drop policy if exists proven_voice_insert on storage.objects;
create policy proven_voice_insert on storage.objects for insert to authenticated with check (
  bucket_id = 'proven-voice' and (storage.foldername(name))[1] = (select auth.uid())::text
);
drop policy if exists proven_voice_read on storage.objects;
create policy proven_voice_read on storage.objects for select to authenticated using (
  bucket_id = 'proven-voice' and (
    (storage.foldername(name))[1] = (select auth.uid())::text
    or exists (select 1 from public.proven_video_notes n where n.audio_path = storage.objects.name)
  )
);
drop policy if exists proven_voice_delete on storage.objects;
create policy proven_voice_delete on storage.objects for delete to authenticated using (
  bucket_id = 'proven-voice' and (storage.foldername(name))[1] = (select auth.uid())::text
);
