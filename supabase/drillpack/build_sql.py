import json, sys
sys.path.insert(0, '.')
from drills import DRILLS, EXISTING

# No straight apostrophes inside text (the Supabase SQL editor mis-splits on them): use ’.
q = lambda s: "'" + str(s).replace("'", "\u2019") + "'" if s is not None else 'null'
arr = lambda xs: "array[" + ",".join(q(x) for x in xs) + "]::text[]" if xs else "'{}'::text[]"
js = lambda o: q(json.dumps(o, ensure_ascii=False)) + "::jsonb"

out = ["""-- PROVEN Drill Pack 2026-12 + AI knowledge base
-- 1. Tables: proven_drill_guides (how/why/dose/evidence per drill) and proven_knowledge
--    (research, YouTube, web trends, Instagram links and coach notes the AI learns from).
-- 2. New drills added to exercise_library (skipped if the name already exists), with muscles.
-- 3. Coaching guides with evidence for the new drills and for 7 drills already in the library.
-- Everything new is marked draft / not coach-verified until Coach Jafar approves it.

create table if not exists public.proven_drill_guides (
  exercise_library_id uuid primary key references public.exercise_library(id) on delete cascade,
  fault_keys text[] not null default '{}',
  methods text[] not null default '{}',
  doses jsonb,            -- {S1, S2, S3, S4}: youth/new → advanced
  mistakes text[] not null default '{}',
  progression text,
  regression text,
  safety text,
  evidence jsonb,         -- [{finding, source, url}]
  status text not null default 'draft' check (status in ('draft', 'coach_approved', 'retired')),
  approved_by uuid references public.profiles(id) on delete set null,
  approved_at timestamptz,
  source text,
  updated_at timestamptz not null default now()
);
create index if not exists proven_drill_guides_faults_idx on public.proven_drill_guides using gin (fault_keys);
alter table public.proven_drill_guides enable row level security;
drop policy if exists drill_guides_read on public.proven_drill_guides;
create policy drill_guides_read on public.proven_drill_guides for select to authenticated using (true);
drop policy if exists drill_guides_write on public.proven_drill_guides;
create policy drill_guides_write on public.proven_drill_guides for all to authenticated
  using (private.current_profile_role() in ('coach', 'admin'))
  with check (private.current_profile_role() in ('coach', 'admin'));

create table if not exists public.proven_knowledge (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('research', 'youtube', 'web', 'instagram', 'coach_note')),
  title text not null check (length(title) <= 400),
  url text,
  source text,                 -- journal / channel / site / account
  published_at date,
  summary text,                -- what it says, in plain words
  takeaway text,               -- what PROVEN coaches should do with it
  method_tags text[] not null default '{}',
  fault_keys text[] not null default '{}',
  evidence_level text check (evidence_level is null or evidence_level in ('meta_analysis', 'rct', 'study', 'expert', 'practice', 'social')),
  youth_safe boolean,
  metrics jsonb,               -- e.g. YouTube views/likes, citations
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  coach_note text,
  added_by uuid references public.profiles(id) on delete set null default private.current_profile_id(),
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  unique (url)
);
create index if not exists proven_knowledge_status_idx on public.proven_knowledge (status, created_at desc);
create index if not exists proven_knowledge_faults_idx on public.proven_knowledge using gin (fault_keys);
alter table public.proven_knowledge enable row level security;
-- Everyone signed in can read APPROVED knowledge (the AI uses it for every athlete);
-- coaches/admins see everything and decide.
drop policy if exists knowledge_read on public.proven_knowledge;
create policy knowledge_read on public.proven_knowledge for select to authenticated using (
  status = 'approved' or private.current_profile_role() in ('coach', 'admin')
);
drop policy if exists knowledge_write on public.proven_knowledge;
create policy knowledge_write on public.proven_knowledge for all to authenticated
  using (private.current_profile_role() in ('coach', 'admin'))
  with check (private.current_profile_role() in ('coach', 'admin'));
"""]

for d in DRILLS:
    m = d['muscles']
    out.append(f"""
-- {d['name']}
with ex as (
  insert into public.exercise_library (name, category, big5_quality, body_region, equipment, cue, cues, instructions, metrics, quality, videos)
  select {q(d['name'])}, {q(d['category'])}, {q(d['big5'])}, {q(d['region'])}, {arr(d['equipment'])}, {q(d['cue'])}, {arr(d['cues'])}, {q(d['instructions'])}, {arr(d['metrics'])}, 'draft', '[]'::jsonb
  where not exists (select 1 from public.exercise_library where name = {q(d['name'])})
  returning id
), mus as (
  insert into public.proven_exercise_muscles (exercise_library_id, muscle_key, role, coach_verified, source)
  select ex.id, mk, r, false, 'proven_drillpack_2026_12' from ex,
    (values {", ".join(f"({q(k)}, {q(role)})" for role in ('primary','secondary','stabilizer') for k in m.get(role, []))}) as v(mk, r)
  returning 1
)
insert into public.proven_drill_guides (exercise_library_id, fault_keys, methods, doses, mistakes, progression, regression, safety, evidence, source)
select ex.id, {arr(d['faults'])}, {arr(d['methods'])}, {js(d['doses'])}, {arr(d['mistakes'])}, {q(d['progression'])}, {q(d['regression'])}, {q(d['safety'])}, {js(d['evidence'])}, 'proven_drillpack_2026_12'
from ex;""")

for name, g in EXISTING.items():
    out.append(f"""
-- guide for existing: {name}
insert into public.proven_drill_guides (exercise_library_id, fault_keys, methods, doses, mistakes, progression, regression, safety, evidence, source)
select id, {arr(g['faults'])}, {arr(g['methods'])}, {js(g['doses'])}, {arr(g['mistakes'])}, {q(g['progression'])}, {q(g['regression'])}, {q(g['safety'])}, {js(g['evidence'])}, 'proven_drillpack_2026_12'
from public.exercise_library where name = {q(name)}
on conflict (exercise_library_id) do nothing;""")

open('../2026-12-03d_proven_drill_pack_and_knowledge.sql', 'w').write('\n'.join(out) + '\n')
# self-reversing test: tables + first and last new drill + one existing guide
strip = lambda s: '\n'.join(l for l in s.splitlines() if not l.strip().startswith('--'))
n_new = len(DRILLS)
body = strip('\n'.join([out[0], out[1], out[n_new], out[n_new + 1]]))
open('/tmp/check4.sql', 'w').write("do $outer$ declare n int; g int; m int; begin execute $body$" + body + "$body$; "
  "select count(*) into n from exercise_library where quality='draft' and name in ('Heavy Sled Sprint (≈50% speed loss)','Dead Bug (anti-extension)'); "
  "select count(*) into g from proven_drill_guides; select count(*) into m from proven_exercise_muscles where source='proven_drillpack_2026_12'; "
  "raise exception 'TEST OK (rolled back): % new drills, % guides, % muscle links', n, g, m; end $outer$;")
print(len(DRILLS), 'new drills,', len(EXISTING), 'guides for existing;', sum(len(x) for x in out), 'chars')
