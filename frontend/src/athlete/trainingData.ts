// Training data: every set of every session is kept for the athlete — what was prescribed, what the
// athlete logged, what the video counted (pose) and what the sensors measured, with the set's clip.
// A session is one row in proven_sensor_sessions (motion.training holds the sets); each clip is a
// row in videos (drill = exercise name) with its pose analysis. Clips that can't upload yet wait on
// the device (IndexedDB) and upload the next time the app opens.
import { sb } from '../proven/cloud';
import { savePhoneAnalysis, uploadVideo } from './api';
import type { Me, Video } from './api';
import type { PoseTrack } from './pose';
import type { SensorSummary } from './sensors';
import type { VideoReps } from './videoReps';

export type Unit = 'reps' | 's' | 'm' | 'contacts';
export interface PlannedExercise { slot?: string; name: string; sets: number; target: number; unit: Unit; perSide: boolean; dose: string; restS: number }
export interface PlannedSession { key: string; week: number | null; title: string; exercises: PlannedExercise[] }

export interface SetVideo { id: string | null; queued?: boolean; reps: number | null; unit: VideoReps['unit']; signal: string; tracked_pct: number }
export interface SetSensor { reps: number; hr_avg: number | null; hr_peak: number | null }
export interface SetRecord {
  exercise: string; set: number; target: number; unit: Unit;
  /** the count the athlete confirmed */
  done: number | null;
  /** a sprint run's time in seconds (timing gates, sensor or typed) */
  time_s?: number | null;
  /** load for a strength set as the athlete gave it: "20 kg", "BW", "red band" */
  load?: string | null;
  /** how hard the set felt: easy · good · hard · max (sets the next set's load) */
  effort?: 'easy' | 'good' | 'hard' | 'max' | null;
  video: SetVideo | null; sensor: SetSensor | null;
  started_at: string; ended_at: string;
  /** who counted the reps: the camera (pose), a sensor, or the athlete confirming after the set */
  counted_by?: 'camera' | 'sensor' | 'athlete';
  /** the camera's own count when the athlete changed it, and the counting rule it ran under */
  camera_reps?: number | null; count_rule?: string | null;
  /** when each rep was counted, seconds from the start of the set (slowing reps show here) */
  rep_times?: number[];
  /** the set ended before the target (the athlete said it was done) */
  ended_early?: boolean;
  /** the equipment used, when the exercise can be done with more than one */
  equipment?: string | null;
  /** the athlete's note on this exercise */
  note?: string | null;
  /** rest taken after this set: planned and actual seconds, and whether the athlete changed it */
  rest_planned_s?: number | null; rest_s?: number | null; rest_change?: 'skipped' | 'added' | null;
}
export interface TrainingRecord {
  source: 'self_guided' | 'program'; key: string; title: string; week: number | null;
  exercises: PlannedExercise[]; sets: SetRecord[]; rpe: number | null; notes: string;
  started_at: string; ended_at: string;
}

/** Sensor reps and heart rate inside one set's time window. */
export function sensorForSet(s: SensorSummary | null, fromMs: number, toMs: number): SetSensor | null {
  if (!s || s.t0 == null) return null;
  const t0 = s.t0, inWin = (sec: number) => t0 + sec * 1000 >= fromMs && t0 + sec * 1000 <= toMs;
  const reps = (s.motion?.reps ?? []).filter((r) => inWin(r.start)).length;
  const bpm = (s.hr_samples ?? []).filter(([t]) => inWin(t)).map(([, b]) => b);
  if (!reps && !bpm.length) return null;
  return { reps, hr_avg: bpm.length ? Math.round(bpm.reduce((a, b) => a + b, 0) / bpm.length) : null, hr_peak: bpm.length ? Math.max(...bpm) : null };
}

// ── clips: upload now, or wait on the device ────────────────────────────────
interface Pending { id: string; athleteId: string | null; drill: string; title: string; recorded: boolean; blob: Blob; track: PoseTrack | null; measurements: Record<string, number>; at: number }
const DB = 'proven-clips', STORE = 'pending';
function idb(): Promise<IDBDatabase | null> {
  return new Promise((res) => {
    if (typeof indexedDB === 'undefined') return res(null);
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: 'id' });
    r.onsuccess = () => res(r.result); r.onerror = () => res(null);
  });
}
async function idbDo<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T | null> {
  const db = await idb(); if (!db) return null;
  return new Promise((res) => { const q = f(db.transaction(STORE, mode).objectStore(STORE)); q.onsuccess = () => res(q.result); q.onerror = () => res(null); });
}

async function uploadOne(me: Me, p: Omit<Pending, 'id' | 'at'>): Promise<Video> {
  const shareWith = me.role === 'athlete' ? me.coaches[0]?.id ?? null : null;
  const v = await uploadVideo(me, { blob: p.blob, drill: p.drill, title: p.title, library: 'private', shareWith, view: 'side', recorded: p.recorded, athleteId: p.athleteId });
  if (p.track) { try { await savePhoneAnalysis(me, v, p.track, p.measurements); } catch { /* the clip is kept even if pose data can't be */ } }
  return v;
}

/** Upload a set's clip; if that fails it waits on this device. Returns the video id, or null if queued. */
export async function keepClip(me: Me, p: Omit<Pending, 'id' | 'at'>): Promise<string | null> {
  try { return (await uploadOne(me, p)).id; } catch {
    await idbDo('readwrite', (s) => s.put({ ...p, id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, at: Date.now() }));
    return null;
  }
}
/** Clips waiting on this device. */
export async function pendingClips(): Promise<number> { return (await idbDo('readonly', (s) => s.count())) ?? 0; }
/** Try the waiting clips again (on app open). */
export async function flushClips(me: Me): Promise<number> {
  const all = ((await idbDo('readonly', (s) => s.getAll())) ?? []) as Pending[];
  let sent = 0;
  for (const p of all) {
    try { await uploadOne(me, p); await idbDo('readwrite', (s) => s.delete(p.id)); sent++; } catch { break; }
  }
  return sent;
}

// ── sessions ────────────────────────────────────────────────────────────────
export async function saveTrainingSession(me: Me, athleteId: string, rec: TrainingRecord, sensors: SensorSummary | null, programId: string | null = null) {
  if (!sb) throw new Error('PROVEN database is not configured.');
  const firstClip = rec.sets.find((s) => s.video?.id)?.video?.id ?? null;
  const { error } = await sb.from('proven_sensor_sessions').insert({
    athlete_id: athleteId, program_id: programId, week: rec.week, session_key: rec.key, video_id: firstClip, recorded_by: me.profileId,
    devices: sensors?.devices ?? [], hr: sensors?.hr ?? null, hr_samples: sensors?.hr_samples ?? null,
    motion: { ...(sensors?.motion ?? {}), back: sensors?.back ?? null, t0: sensors?.t0 ?? null, training: rec },
  });
  if (error) throw error;
  const reps = rec.sets.reduce((n, s) => n + (s.unit === 'reps' || s.unit === 'contacts' ? s.done ?? 0 : 0), 0);
  const clips = rec.sets.filter((s) => s.video).length;
  await sb.from('proven_journey_events').insert({
    athlete_id: athleteId, kind: 'workout', author_profile_id: me.profileId,
    summary: `${rec.title}: ${rec.sets.length} sets, ${reps} reps${clips ? `, ${clips} clips` : ''}${rec.rpe ? `, effort ${rec.rpe}/10` : ''}`,
    data: { session_key: rec.key, source: rec.source },
  });
}

// ── a drill's history (the drill card tracker) ──────────────────────────────
export interface DrillDay { date: string; title: string; sets: SetRecord[]; total: number; best: number | null; unit: Unit; bestTime?: number | null }
export interface DrillHistory { days: DrillDay[]; clips: Video[] }

/** Old self-guided rows kept { exercise, set, done }. */
type OldSet = { exercise: string; set: number; done: number | null };
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

export async function drillHistory(athleteId: string, name: string): Promise<DrillHistory> {
  if (!sb) return { days: [], clips: [] };
  const [ss, vv] = await Promise.all([
    sb.from('proven_sensor_sessions').select('created_at, motion').eq('athlete_id', athleteId).order('created_at', { ascending: false }).limit(400),
    sb.from('videos').select('id, athlete_id, coach_id, uploaded_by, storage_path, drill, title, library, shared_with_coach_id, shared_at, analysis_status, created_at, recorded_on, duration_seconds, camera_view, self_recorded')
      .eq('athlete_id', athleteId).ilike('drill', name).order('created_at', { ascending: false }).limit(60),
  ]);
  const days: DrillDay[] = [];
  for (const r of (ss.data ?? []) as { created_at: string; motion: { training?: TrainingRecord; self_guided?: { title: string; exercises: { name: string; target: number; unit: Unit }[]; sets: OldSet[] } } | null }[]) {
    const t = r.motion?.training, o = r.motion?.self_guided;
    let sets: SetRecord[] = [], title = '';
    if (t) { sets = t.sets.filter((s) => same(s.exercise, name)); title = t.title; }
    else if (o) {
      const ex = o.exercises.find((e) => same(e.name, name));
      sets = o.sets.filter((s) => same(s.exercise, name)).map((s) => ({ exercise: s.exercise, set: s.set, target: ex?.target ?? 0, unit: ex?.unit ?? 'reps', done: s.done, video: null, sensor: null, started_at: r.created_at, ended_at: r.created_at }));
      title = o.title;
    }
    if (!sets.length) continue;
    const vals = sets.map((s) => s.done ?? 0);
    const times = sets.map((s) => s.time_s).filter((x): x is number => typeof x === 'number' && x > 0);
    days.push({ date: r.created_at, title, sets, total: vals.reduce((a, b) => a + b, 0), best: vals.length ? Math.max(...vals) : null, unit: sets[0].unit, bestTime: times.length ? Math.min(...times) : null });
  }
  return { days, clips: (vv.data ?? []) as Video[] };
}

/** Keys of the training sessions saved since a date (the week's done days). */
export async function sessionsSince(athleteId: string, sinceIso: string): Promise<{ key: string; at: string }[]> {
  if (!sb) return [];
  const { data } = await sb.from('proven_sensor_sessions').select('session_key, created_at').eq('athlete_id', athleteId).gte('created_at', sinceIso).limit(200);
  return ((data ?? []) as { session_key: string | null; created_at: string }[]).filter((r) => r.session_key).map((r) => ({ key: r.session_key!, at: r.created_at }));
}
