// Coach's athlete profile: everything about one athlete from the database in one place.

import { sb } from '../proven/cloud';
import type { Video } from './api';
import type { Program, PlanWeek } from './training';
import type { SavedReport } from './studio';

const VCOLS = 'id, athlete_id, coach_id, uploaded_by, storage_path, drill, title, library, shared_with_coach_id, shared_at, analysis_status, created_at, recorded_on, duration_seconds, camera_view, self_recorded';

/** Every clip of this athlete the coach can see (coach uploads, athlete uploads, shared). */
export async function athleteVideos(athleteId: string): Promise<Video[]> {
  if (!sb) return [];
  const { data, error } = await sb.from('videos').select(VCOLS).eq('athlete_id', athleteId).order('created_at', { ascending: false }).limit(300);
  if (error) throw error;
  return (data ?? []) as Video[];
}

/** The coach's own clips not linked to any athlete yet. */
export async function unassignedVideos(profileId: string): Promise<Video[]> {
  if (!sb) return [];
  const { data } = await sb.from('videos').select(VCOLS).eq('coach_id', profileId).is('athlete_id', null).order('created_at', { ascending: false }).limit(100);
  return (data ?? []) as Video[];
}

export async function reportsFor(videoIds: string[]): Promise<Record<string, SavedReport>> {
  if (!sb || !videoIds.length) return {};
  const { data, error } = await sb.from('proven_video_reports').select('id, video_id, report, model, watched_video, created_at, author_profile_id').in('video_id', videoIds).order('created_at', { ascending: false });
  if (error) return {};
  const out: Record<string, SavedReport> = {};
  for (const r of (data ?? []) as SavedReport[]) out[r.video_id] ??= r;
  return out;
}

export async function poseDone(videoIds: string[]): Promise<Set<string>> {
  if (!sb || !videoIds.length) return new Set();
  const { data } = await sb.from('proven_video_analyses').select('video_id').in('video_id', videoIds).neq('status', 'failed');
  return new Set((data ?? []).map((x) => x.video_id as string));
}

export interface History {
  workouts: { week: number; session_key: string; rpe: number | null; notes: string | null; completed_at: string }[];
  sets: { total: number; good: number; needsWork: number };
  sensors: { created_at: string; devices: string[]; hr: { avg?: number; max?: number; minutes_hard?: number } | null; motion: { steps?: number; reps?: { step_rate?: number | null; tired: boolean; mode?: string }[]; back?: { trunk_lean_deg: number | null } | null } | null }[];
  asks: { role: string; content: string; mode: string | null; created_at: string }[];
  cards: { key: string; kind: string; card: { title?: string; subtitle?: string }; updated_at: string }[];
  assessments: { id: string; session_date: string | null; created_at: string }[];
}

export async function loadHistory(athleteId: string): Promise<History> {
  const empty: History = { workouts: [], sets: { total: 0, good: 0, needsWork: 0 }, sensors: [], asks: [], cards: [], assessments: [] };
  if (!sb) return empty;
  const [w, r, s, a, c, as] = await Promise.all([
    sb.from('proven_workout_logs').select('week, session_key, rpe, notes, completed_at').eq('athlete_id', athleteId).order('completed_at', { ascending: false }).limit(60),
    sb.from('proven_training_reps').select('result').eq('athlete_id', athleteId).limit(2000),
    sb.from('proven_sensor_sessions').select('created_at, devices, hr, motion').eq('athlete_id', athleteId).order('created_at', { ascending: false }).limit(30),
    sb.from('proven_coach_messages').select('role, content, mode, created_at').eq('athlete_id', athleteId).order('created_at', { ascending: false }).limit(80),
    sb.from('proven_cards').select('key, kind, card, updated_at').eq('athlete_id', athleteId).order('updated_at', { ascending: false }).limit(60),
    sb.from('proven_assessment_sessions').select('id, session_date, created_at').eq('athlete_id', athleteId).order('created_at', { ascending: false }).limit(20),
  ]);
  const reps = (r.data ?? []) as { result: string }[];
  return {
    workouts: (w.data ?? []) as History['workouts'],
    sets: { total: reps.length, good: reps.filter((x) => x.result === 'completed').length, needsWork: reps.filter((x) => x.result === 'needs_work').length },
    sensors: (s.data ?? []) as History['sensors'],
    asks: (a.data ?? []) as History['asks'],
    cards: (c.data ?? []) as History['cards'],
    assessments: (as.data ?? []) as History['assessments'],
  };
}

// ── program (workout plan) editing ─────────────────────────────────────────
/** The athlete's current program. Athletes only ever get a published one; coaches also see drafts. */
export async function activeProgram(athleteId: string, opts: { publishedOnly?: boolean } = {}): Promise<Program | null> {
  if (!sb) return null;
  const { data } = await sb.from('proven_programs').select('id, athlete_id, start_date, weeks, status, focus, plan').eq('athlete_id', athleteId).eq('status', 'active').order('created_at', { ascending: false }).limit(6);
  const list = (data ?? []) as Program[];
  return (opts.publishedOnly ? list.find((p) => (p.plan as { meta?: { published?: boolean } })?.meta?.published !== false) : list[0]) ?? null;
}

export async function saveProgram(p: { id?: string; athlete_id: string; start_date: string; weeks: number; focus: string[]; plan: { weeks: PlanWeek[]; meta?: unknown } }): Promise<Program> {
  if (!sb) throw new Error('PROVEN database is not configured.');
  const row = { athlete_id: p.athlete_id, start_date: p.start_date, weeks: p.weeks, focus: p.focus, plan: { ...p.plan, focus: p.focus }, status: 'active' };
  const q = p.id ? sb.from('proven_programs').update(row).eq('id', p.id) : sb.from('proven_programs').insert(row);
  const { data, error } = await q.select('id, athlete_id, start_date, weeks, status, focus, plan').single();
  if (error) throw new Error(/row-level/i.test(error.message) ? "You don't have permission to change this athlete's program." : error.message);
  return data as Program;
}

export async function drillNames(): Promise<string[]> {
  if (!sb) return [];
  const { data } = await sb.from('exercise_library').select('name').order('name').limit(1000);
  return [...new Set((data ?? []).map((x) => x.name as string).filter(Boolean))];
}
