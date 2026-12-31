import { bestOnly } from '../proven/cloud';
// PROVEN athlete app: data layer.
// Same database and sign-in as the Assessment. What each person can see is decided
// by the database's own rules (row-level security), not by this code:
//   Private library — the athlete, their coach and linked coaches (coaches: only themselves)
//   Development Cloud   — anyone signed in to PROVEN
//   Shared          — the coach the athlete sent it to

import { useEffect, useState, useSyncExternalStore } from 'react';
import { sb } from '../proven/cloud';
import { BATTERY } from '../proven/battery';
import type { PoseTrack } from './pose';

export type Role = 'athlete' | 'coach' | 'admin' | string;
export interface AthleteRow {
  id: string; first_name: string; last_name: string; coach_id: string | null; sport: string | null; position: string | null;
  status?: string | null; profile_id?: string | null; date_of_birth?: string | null; school?: string | null; level?: string | null;
  guardian_name?: string | null; guardian_contact?: string | null;
}
export interface CoachRef { id: string; name: string }
export interface Me { userId: string; profileId: string; role: Role; name: string; athlete: AthleteRow | null; coaches: CoachRef[]; heightM: number | null }

export type Library = 'private' | 'public';
export interface Video {
  id: string; athlete_id: string | null; coach_id: string | null; uploaded_by: string | null; storage_path: string;
  drill: string | null; title: string | null; library: Library; shared_with_coach_id: string | null; shared_at: string | null;
  analysis_status: string; created_at: string; recorded_on: string | null; duration_seconds: number | null; camera_view: string | null;
  self_recorded: boolean; coach_feedback?: string | null;
}
export interface Analysis { video_id: string; status: string; measurements: Record<string, number> | null; created_at: string }

// ── session ────────────────────────────────────────────────────────────────
interface State { ready: boolean; me: Me | null; error: string | null }
let state: State = { ready: !sb, me: null, error: sb ? null : 'PROVEN database is not configured.' };
const subs = new Set<() => void>();
const emit = (p: Partial<State>) => { state = { ...state, ...p }; subs.forEach((f) => f()); };
export const useMe = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => state, () => state);

const fullName = (r: { first_name?: string | null; last_name?: string | null } | null) => [r?.first_name, r?.last_name].filter(Boolean).join(' ');

async function loadMe() {
  if (!sb) return;
  const { data: auth } = await sb.auth.getSession();
  const u = auth.session?.user;
  if (!u) { emit({ ready: true, me: null }); return; }
  const { data: p, error } = await sb.from('profiles').select('id, role, first_name, last_name').eq('user_id', u.id).maybeSingle();
  if (error || !p) { emit({ ready: true, me: null, error: error?.message ?? 'No PROVEN profile for this account.' }); return; }
  let athlete: AthleteRow | null = null;
  let heightM: number | null = null;
  const coaches: CoachRef[] = [];
  if (p.role === 'athlete') {
    const { data: a } = await sb.from('athletes').select('id, first_name, last_name, coach_id, sport, position').eq('profile_id', p.id).limit(1).maybeSingle();
    athlete = (a as AthleteRow) ?? null;
    if (athlete) {
      const { data: body } = await sb.from('proven_athlete_body').select('height_m, height_in').eq('athlete_id', athlete.id).maybeSingle();
      heightM = body?.height_m ?? (body?.height_in ? body.height_in * 0.0254 : null);
    }
    const ids = new Set<string>();
    if (athlete?.coach_id) ids.add(athlete.coach_id);
    const { data: links } = await sb.from('coach_athlete_relationships').select('coach_profile_id').eq('athlete_profile_id', p.id).eq('status', 'active');
    for (const l of links ?? []) ids.add(l.coach_profile_id);
    if (ids.size) {
      const { data: cs } = await sb.from('profiles').select('id, first_name, last_name').in('id', [...ids]);
      for (const id of ids) {
        const c = (cs ?? []).find((x) => x.id === id);
        coaches.push({ id, name: c ? fullName(c) || 'My coach' : 'My coach' });
      }
    }
  }
  emit({ ready: true, error: null, me: { userId: u.id, profileId: p.id, role: p.role, name: fullName(p), athlete, coaches, heightM } });
}

if (sb) {
  void loadMe();
  sb.auth.onAuthStateChange((ev) => { if (ev === 'SIGNED_IN' || ev === 'SIGNED_OUT') void loadMe(); });
}

/** Athletes this coach can see (the database decides which). */
export async function listMyAthletes(): Promise<AthleteRow[]> {
  if (!sb) return [];
  const { data, error } = await sb.from('athletes')
    .select('id, first_name, last_name, coach_id, sport, position, status, profile_id, date_of_birth, school, level, guardian_name, guardian_contact')
    .order('first_name').limit(1000);
  if (error) throw error;
  return (data ?? []) as AthleteRow[];
}

/** The coach's account, pointed at one athlete: Today, My path and Ask then show that athlete. */
export async function asAthlete(me: Me, a: AthleteRow): Promise<Me> {
  let heightM: number | null = null;
  if (sb) {
    const { data: body } = await sb.from('proven_athlete_body').select('height_m, height_in').eq('athlete_id', a.id).maybeSingle();
    heightM = body?.height_m ?? (body?.height_in ? body.height_in * 0.0254 : null);
  }
  return { ...me, athlete: a, heightM };
}

export async function signIn(email: string, password: string) {
  if (!sb) throw new Error('PROVEN database is not configured.');
  const { error } = await sb.auth.signInWithPassword({ email, password });
  if (error) throw error;
  await loadMe();
}
export async function signOut() { await sb?.auth.signOut(); emit({ me: null }); }

// ── drills ─────────────────────────────────────────────────────────────────
export interface Drill { key: string; name: string; group: string }
export const BASE_DRILLS: Drill[] = [
  ...BATTERY.map((t) => ({ key: t.id, name: t.name, group: 'PROVEN tests' })),
  ...[
    ['a_skip', 'A-skip'], ['b_skip', 'B-skip'], ['wall_drill', 'Wall drill'], ['dribbles', 'Ankle dribbles'],
    ['wickets', 'Wickets'], ['fly_10', 'Flying 10'], ['sled_push', 'Sled push'], ['pogo', 'Pogo hops'],
    ['bounds', 'Bounds'], ['hurdle_hops', 'Hurdle hops'], ['split_squat', 'Split squat'], ['rdl', 'RDL'],
  ].map(([key, name]) => ({ key, name, group: 'Speed drills' })),
];
export const drillName = (key: string | null | undefined, extra: { key: string; name: string }[] = []) =>
  [...extra, ...BASE_DRILLS].find((d) => d.key === key)?.name ?? (key ? niceKey(key) : 'Drill');
/** Clips that are not runs: body/posture/mobility tests and strength lifts. Steps, foot contacts and camera following are for runs only. */
const NOT_RUNNING = new Set(['body', 'Body Check', 'split_squat', 'rdl']);
export const isRunningClip = (drill: string | null | undefined) => !drill || !(NOT_RUNNING.has(drill) || /^(assess_|mob_|str_)/.test(drill));
/** A clip's display name: its own title unless that is just a phone file name. */
export const clipName = (title: string | null | undefined, drill: string | null | undefined) =>
  title && !/^(downloaded ?video|img_?\d+|vid_?\d+|movie|video|training-clip|\d+)(\.\w+)?$/i.test(title.trim()) ? title : drill && drill !== 'training_clip' ? drillName(drill) : 'Clip';
const niceKey = (k: string) => { const s = k.replace(/^(plan|ex)_/, '').replace(/_/g, ' '); return s.charAt(0).toUpperCase() + s.slice(1); };

export function usePrescribed(athleteId: string | null | undefined) {
  const [drills, setDrills] = useState<{ key: string; name: string; fault: string | null; limiter: string | null }[]>([]);
  useEffect(() => {
    if (!sb || !athleteId) return;
    void sb.from('proven_prescribed_drills').select('exercise_id, exercise_name, fault_key, fault_name, limiter').eq('athlete_id', athleteId).limit(60)
      .then(({ data }) => {
        const seen = new Set<string>();
        setDrills((data ?? []).filter((d) => d.exercise_name && !seen.has(d.exercise_name) && seen.add(d.exercise_name))
          .map((d) => ({ key: `ex_${d.exercise_id}`, name: d.exercise_name as string, fault: d.fault_name, limiter: d.limiter })));
      });
  }, [athleteId]);
  return drills;
}

// ── videos ─────────────────────────────────────────────────────────────────
const COLS = 'id, athlete_id, coach_id, uploaded_by, storage_path, drill, title, library, shared_with_coach_id, shared_at, analysis_status, created_at, recorded_on, duration_seconds, camera_view, self_recorded, coach_feedback';
export type Scope = 'all' | 'mine' | 'public' | 'shared';

export async function listVideos(me: Me, scope: Scope): Promise<Video[]> {
  if (!sb) return [];
  let q = sb.from('videos').select(COLS).order('created_at', { ascending: false }).limit(500);
  if (scope === 'all') { /* everything this account may see (coaches: everyone) */ }
  else if (scope === 'public') q = q.eq('library', 'public');
  else if (scope === 'shared') q = q.eq('shared_with_coach_id', me.profileId);
  else if (me.athlete) q = q.or(`uploaded_by.eq.${me.profileId},athlete_id.eq.${me.athlete.id}`);
  else q = q.eq('coach_id', me.profileId).eq('library', 'private');
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []) as Video[];
}

export async function analysesFor(ids: string[]): Promise<Record<string, Analysis>> {
  if (!sb || !ids.length) return {};
  const { data } = await sb.from('proven_video_analyses').select('video_id, status, measurements, created_at').in('video_id', ids).neq('status', 'failed').order('created_at', { ascending: true });
  // Phone analysis first, AiQ's later check fills in / overrides the same numbers.
  const out: Record<string, Analysis> = {};
  for (const a of (data ?? []) as Analysis[]) {
    const prev = out[a.video_id];
    out[a.video_id] = { ...a, measurements: { ...(prev?.measurements ?? {}), ...(a.measurements ?? {}) } };
  }
  return out;
}

const urlCache = new Map<string, { url: string; until: number }>();
export async function videoUrl(path: string): Promise<string | null> {
  if (!sb) return null;
  const c = urlCache.get(path);
  if (c && c.until > Date.now()) return c.url;
  const { data } = await sb.storage.from('videos').createSignedUrl(path, 3600);
  if (!data?.signedUrl) return null;
  urlCache.set(path, { url: data.signedUrl, until: Date.now() + 50 * 60_000 });
  return data.signedUrl;
}

export interface NewVideo { blob: Blob; drill: string; title: string; library: Library; shareWith: string | null; view: string; recorded: boolean; athleteId?: string | null; recordedOn?: string | null }

const extOf = (type: string) => (type.includes('mp4') ? 'mp4' : type.includes('quicktime') ? 'mov' : 'webm');
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'clip';

export async function uploadVideo(me: Me, v: NewVideo, onProgress?: (msg: string) => void): Promise<Video> {
  if (!sb) throw new Error('PROVEN database is not configured.');
  const type = v.blob.type || 'video/mp4';
  const path = `${me.userId}/${Date.now()}-${slug(v.drill)}.${extOf(type)}`;
  onProgress?.('Uploading…');
  const up = await sb.storage.from('videos').upload(path, v.blob, { contentType: type, upsert: false });
  if (up.error) throw up.error;
  const athlete = me.role === 'athlete';
  if (athlete && !me.athlete) throw new Error('Your account is not linked to an athlete profile yet. Ask your coach.');
  const row = {
    storage_path: path, drill: v.drill || null, title: v.title || null, library: v.library,
    shared_with_coach_id: athlete ? v.shareWith : null,
    category: 'training', source_type: v.recorded ? 'record' : 'upload',
    capture_method: athlete ? 'independent' : 'upload', camera_view: v.view || null,
    recorded_on: v.recordedOn ?? new Date().toISOString().slice(0, 10), uploaded_by: me.profileId,
    self_recorded: athlete, athlete_id: athlete ? me.athlete!.id : v.athleteId ?? null, coach_id: athlete ? null : me.profileId,
    analysis_status: 'queued', analysis_requested_at: new Date().toISOString(),
  };
  onProgress?.('Saving…');
  const { data, error } = await sb.from('videos').insert(row).select(COLS).single();
  if (error) {
    await sb.storage.from('videos').remove([path]);
    throw new Error(friendly(error.message));
  }
  return data as Video;
}

export async function updateVideo(id: string, patch: Partial<Pick<Video, 'library' | 'shared_with_coach_id' | 'title' | 'drill'>>) {
  if (!sb) return;
  const { error } = await sb.from('videos').update(patch).eq('id', id);
  if (error) throw new Error(friendly(error.message));
}

export async function deleteVideo(v: Video) {
  if (!sb) return;
  const { error } = await sb.from('videos').delete().eq('id', v.id);
  if (error) throw new Error(friendly(error.message));
  await sb.storage.from('videos').remove([v.storage_path]);
}

function friendly(msg: string) {
  if (/row-level security/i.test(msg)) return "You don't have permission to do that.";
  if (/videos_library_check|library/i.test(msg) && /column/i.test(msg)) return 'The video library is not switched on in the database yet.';
  return msg;
}

// ── path to growth ─────────────────────────────────────────────────────────
export interface Assessment { id: string; date: string; values: Record<string, Record<string, number>>; faults: string[] }
export interface Growth { assessments: Assessment[]; muscles: { muscle: string; state: string }[]; workouts: { completed_at: string }[] }

export async function loadGrowth(athleteId: string): Promise<Growth> {
  const empty: Growth = { assessments: [], muscles: [], workouts: [] };
  if (!sb) return empty;
  const { data: sess } = await sb.from('proven_assessment_sessions').select('id, session_date, created_at').eq('athlete_id', athleteId).eq('category', 'battery').order('created_at', { ascending: true }).limit(24);
  const ids = (sess ?? []).map((s) => s.id);
  const [meas, finds, mus, logs] = await Promise.all([
    ids.length ? sb.from('proven_measurements').select('session_id, exercise_key, metric, value, attempt:proven_assessment_attempts(is_best)').in('session_id', ids) : Promise.resolve({ data: [] }),
    ids.length ? sb.from('proven_limiter_findings').select('session_id, fault_key, is_primary').in('session_id', ids) : Promise.resolve({ data: [] }),
    sb.from('athlete_muscle_states').select('muscle_group, state').eq('athlete_id', athleteId),
    sb.from('proven_workout_logs').select('completed_at').eq('athlete_id', athleteId).not('completed_at', 'is', null).order('completed_at'),
  ]);
  const assessments: Assessment[] = (sess ?? []).map((s) => ({ id: s.id, date: s.session_date ?? s.created_at, values: {}, faults: [] }));
  const byId = Object.fromEntries(assessments.map((a) => [a.id, a]));
  for (const m of bestOnly(meas.data as unknown[]) as { session_id: string; exercise_key: string; metric: string; value: number }[]) {
    const a = byId[m.session_id];
    if (a) (a.values[m.exercise_key] ??= {})[m.metric] = Number(m.value);
  }
  for (const f of (finds.data ?? []) as { session_id: string; fault_key: string | null }[]) {
    const a = byId[f.session_id];
    if (a && f.fault_key && !a.faults.includes(f.fault_key)) a.faults.push(f.fault_key);
  }
  return {
    assessments,
    muscles: ((mus.data ?? []) as { muscle_group: string; state: string }[]).map((m) => ({ muscle: m.muscle_group, state: m.state })),
    workouts: (logs.data ?? []) as { completed_at: string }[],
  };
}

// ── pose data ──────────────────────────────────────────────────────────────
/** Save the phone's pose analysis for a clip (draft until the coach checks it). */
export async function savePhoneAnalysis(me: Me, v: Pick<Video, 'id' | 'athlete_id'>, track: PoseTrack, measurements: Record<string, number>) {
  if (!sb) return;
  const { error } = await sb.from('proven_video_analyses').insert({
    video_id: v.id, athlete_id: v.athlete_id, status: 'draft', source: 'phone', pose_model: track.model,
    frames_analyzed: track.frames.length, sample_fps: track.fps, measurements, pose: { ...track, people: undefined }, created_by: me.profileId,
  });
  if (error) throw new Error(/row-level|column/i.test(error.message) ? 'Pose saved on this phone only (the database is not set up for phone analysis yet).' : error.message);
}

/** The most recent pose track saved for a clip, if any. */
export async function loadPose(videoId: string): Promise<PoseTrack | null> {
  if (!sb) return null;
  const { data, error } = await sb.from('proven_video_analyses').select('pose').eq('video_id', videoId).not('pose', 'is', null).order('created_at', { ascending: false }).limit(1).maybeSingle();
  if (error) return null;
  return (data?.pose as PoseTrack) ?? null;
}

/** Reference grid images for a Test Setup (proven_test_grids). Empty when none or not available. */
export interface RefGrid { id: string; title: string; description: string | null; image_webp: string; width: number | null; height: number | null }
export async function loadGrids(setupId: string): Promise<RefGrid[]> {
  if (!sb) return [];
  const { data, error } = await sb.from('proven_test_grids').select('id, title, description, image_webp, width, height').eq('setup_id', setupId).order('sort');
  return error || !data ? [] : (data as RefGrid[]);
}

/** The field grid images that ship with the app (public/grids), one or more per Test Setup. */
export const GRID_SEED: { id: string; setup_id: string; title: string; description: string; file: string; width: number; height: number; sort: number }[] = [
  { id: 'yd40_4cam', setup_id: 'yd40', title: '40 yd · four cameras, 10 yd each', description: 'Tripods on the 5, 15, 25 and 35 yd lines; a cone every yard, tall every 5.', file: 'four_cameras_40yd.webp', width: 1600, height: 983, sort: 0 },
  { id: 'yd40_field_lane', setup_id: 'yd40', title: 'Field lane 0–10 yd · 11 cones', description: 'Camera 1 on the 5 yd line; the measured lane through 11 cones.', file: 'lane_overlay.webp', width: 1440, height: 1080, sort: 1 },
  { id: 'accel30yd_3cam', setup_id: 'accel30yd', title: 'Acceleration 0–30 yd · three cameras', description: 'Tripods level with 5, 15 and 25 yd.', file: 'three_cameras_30yd.webp', width: 1600, height: 783, sort: 0 },
  { id: 'accel30yd_track', setup_id: 'accel30yd', title: 'Track step grid 0–10 yd', description: '11 cones a yard apart, half-yard ticks.', file: 'step_grid_10yd.webp', width: 1600, height: 250, sort: 1 },
  { id: 'accel30m_3cam', setup_id: 'accel30m', title: 'Acceleration 0–30 m · three cameras', description: 'Tripods level with 5, 15 and 25 m, about 10% farther back than the yard setup.', file: 'three_cameras_30m.webp', width: 1600, height: 683, sort: 0 },
  { id: 'accel30m_layout', setup_id: 'accel30m', title: '30 m layout from above', description: 'A cone every metre, tall every 5; three 10 m camera sections.', file: 'grid_30m.webp', width: 1600, height: 720, sort: 1 },
  { id: 'accelDecel_2cam', setup_id: 'accelDecel', title: 'Accel to decel 0–15 yd · two cameras', description: 'Camera 1 on the 5 yd line (0–10), Camera 2 on the 10 yd line (5–15).', file: 'accel_decel_15yd.webp', width: 1600, height: 600, sort: 0 },
  { id: 'fly30_3cam', setup_id: 'fly30', title: '30 m fly · 20 m run-in, three cameras', description: 'Tripods level with 25, 35 and 45 m from the run-in start.', file: 'fly_30m.webp', width: 1600, height: 983, sort: 0 },
  { id: 'cod5105_1cam', setup_id: 'cod5105', title: '5-10-5 · one camera', description: 'Camera on the 5 yd line; turn lines at 0 and 10.', file: 'grid_5105.webp', width: 1600, height: 483, sort: 0 },
  { id: 'broad_1cam', setup_id: 'broad', title: 'Broad jump 0–12 ft', description: 'Takeoff line at the 3 yd cone of the 10 yd lane.', file: 'broad_jump_grid.webp', width: 1600, height: 649, sort: 0 },
  { id: 'contBroad_2cam', setup_id: 'contBroad', title: 'Continuous broad jump 0–20 yd · two cameras', description: 'Tripods on the 5 and 15 yd lines.', file: 'continuous_broad_20yd.webp', width: 1600, height: 566, sort: 0 },
  { id: 'walk10_1cam', setup_id: 'walk10', title: 'Body Check 10 m walk / jog', description: 'Camera level with the 5 m mark; start 2 m before 0, finish 2 m past 10.', file: 'bodycheck_walk_10m.webp', width: 1600, height: 291, sort: 0 },
];

let seeding: Promise<number> | null = null;
/** Put any field grid that is not in the database yet into proven_test_grids (staff accounts only; others are refused by the database). */
export function seedGrids(): Promise<number> {
  seeding ??= (async () => {
    if (!sb) return 0;
    const { data, error } = await sb.from('proven_test_grids').select('id');
    if (error) return 0;
    const have = new Set((data ?? []).map((r: { id: string }) => r.id));
    let n = 0;
    for (const g of GRID_SEED) {
      if (have.has(g.id)) continue;
      const res = await fetch(new URL(`../grids/${g.file}`, location.href).href).catch(() => null);
      if (!res?.ok) continue;
      const bytes = new Uint8Array(await res.arrayBuffer());
      let bin = '';
      for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      const { file: _f, ...row } = g;
      const { error: e2 } = await sb.from('proven_test_grids').insert({ ...row, image_webp: btoa(bin) } as never);
      if (!e2) n++;
    }
    return n;
  })();
  return seeding;
}
