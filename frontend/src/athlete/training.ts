// Today's training: read the athlete's active PROVEN program (proven_programs.plan),
// work out which week it is and which session is today (or next), and log it.

import { sb } from '../proven/cloud';
import type { SensorSummary } from './sensors';

export interface Block { name: string; dose?: string; note?: string }
export interface PlanSession { key: string; day: string; kind: 'training' | 'assessment' | string; title: string; blocks: Block[] }
export interface PlanWeek { week: number; theme?: string; sessions: PlanSession[] }
export interface Program { id: string; athlete_id: string; start_date: string; weeks: number; status: string; focus: string[] | null; plan: { weeks?: PlanWeek[]; focus?: string[] } }
export interface Log { week: number; session_key: string; rpe: number | null; notes: string | null; completed_at: string | null }
export interface RepRow { week: number; session_key: string; drill_index: number; rep_index: number; result: string }

const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const dayOnly = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const parseDay = (s: string) => { const [y, m, d] = s.slice(0, 10).split('-').map(Number); return new Date(y, m - 1, d); };

/** Program week for a date (1-based, clamped to the plan). */
export function weekOf(startDate: string, weeks: number, today = new Date()): number {
  const days = Math.floor((dayOnly(today).getTime() - parseDay(startDate).getTime()) / 86_400_000);
  return Math.min(Math.max(1, Math.floor(days / 7) + 1), Math.max(1, weeks));
}

export interface Pick { week: PlanWeek; session: PlanSession; isToday: boolean; done: boolean }

/**
 * Today's session if one is scheduled for this weekday; otherwise the next session
 * in this week (or the next week) that hasn't been logged yet.
 */
export function pickSession(p: Program, logs: Log[], today = new Date()): Pick | null {
  const weeks = p.plan?.weeks ?? [];
  if (!weeks.length) return null;
  const wk = weekOf(p.start_date, p.weeks || weeks.length, today);
  const doneSet = new Set(logs.filter((l) => l.completed_at).map((l) => `${l.week}:${l.session_key}`));
  const dow = DAYS[today.getDay()];
  const ordered = weeks.filter((w) => w.week >= wk).map((w) => ({ ...w, sessions: w.sessions.filter((x) => x.kind === 'assessment' || x.blocks?.length) })).sort((a, b) => a.week - b.week);
  const thisWeek = ordered[0];
  if (thisWeek) {
    const s = thisWeek.sessions.find((x) => x.day?.toLowerCase().startsWith(dow) && x.kind !== 'assessment');
    if (s) return { week: thisWeek, session: s, isToday: true, done: doneSet.has(`${thisWeek.week}:${s.key}`) };
  }
  for (const w of ordered) {
    for (const s of w.sessions) {
      if (s.kind === 'assessment') continue;
      if (!doneSet.has(`${w.week}:${s.key}`)) return { week: w, session: s, isToday: false, done: false };
    }
  }
  const last = weeks[weeks.length - 1];
  const s = last.sessions.find((x) => x.kind === 'assessment') ?? last.sessions[last.sessions.length - 1];
  return s ? { week: last, session: s, isToday: false, done: doneSet.has(`${last.week}:${s.key}`) } : null;
}

/** "3×6 each leg" → 3 sets (used for the set checkboxes). Defaults to 1. */
export function setsOf(dose?: string): number {
  const m = /^\s*(\d+)\s*[×x]/i.exec(dose ?? '');
  return m ? Math.min(12, Math.max(1, +m[1])) : 1;
}

export const drillKey = (name: string) => `plan_${name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 40)}`;

// ── data ──────────────────────────────────────────────────────────────────
export async function loadProgram(athleteId: string): Promise<{ program: Program | null; logs: Log[]; reps: RepRow[] }> {
  if (!sb) return { program: null, logs: [], reps: [] };
  const { data } = await sb.from('proven_programs').select('id, athlete_id, start_date, weeks, status, focus, plan')
    .eq('athlete_id', athleteId).eq('status', 'active').order('created_at', { ascending: false }).limit(1).maybeSingle();
  const program = (data as Program) ?? null;
  if (!program) return { program: null, logs: [], reps: [] };
  const [logs, reps] = await Promise.all([
    sb.from('proven_workout_logs').select('week, session_key, rpe, notes, completed_at').eq('program_id', program.id),
    sb.from('proven_training_reps').select('week, session_key, drill_index, rep_index, result').eq('program_id', program.id),
  ]);
  return { program, logs: (logs.data ?? []) as Log[], reps: (reps.data ?? []) as RepRow[] };
}

/** Tick one set of one drill. Sets are write-once in the database (a record of what was done). */
export async function logSet(userId: string, p: Program, week: number, sessionKey: string, drillIndex: number, setIndex: number, result: 'completed' | 'needs_work') {
  if (!sb) return;
  const { error } = await sb.from('proven_training_reps').insert({
    program_id: p.id, athlete_id: p.athlete_id, week, session_key: sessionKey, drill_index: drillIndex, rep_index: setIndex,
    result, recorded_by: userId,
  });
  if (error && !/duplicate/i.test(error.message)) throw error;
}

export async function finishSession(p: Program, week: number, sessionKey: string, rpe: number, notes: string, sensors?: SensorSummary | null, recordedBy?: string) {
  if (!sb) return;
  const { error } = await sb.from('proven_workout_logs').upsert(
    { program_id: p.id, athlete_id: p.athlete_id, week, session_key: sessionKey, rpe, notes: notes || null, completed_at: new Date().toISOString() },
    { onConflict: 'program_id,week,session_key' },
  );
  if (error) throw error;
  if (sensors && (sensors.hr || sensors.motion || sensors.back)) {
    // Sensor data is a bonus: the session counts even if this table isn't set up yet.
    await sb.from('proven_sensor_sessions').insert({
      athlete_id: p.athlete_id, program_id: p.id, week, session_key: sessionKey, recorded_by: recordedBy ?? null,
      devices: sensors.devices, hr: sensors.hr, motion: sensors.motion || sensors.back ? { ...(sensors.motion ?? {}), back: sensors.back ?? null } : null, hr_samples: sensors.hr_samples,
    });
  }
}

/** A sensor session outside a program session (Sensors tab): kept in the athlete's history. */
export async function saveSensorSession(athleteId: string, sensors: SensorSummary, recordedBy: string) {
  if (!sb) return;
  const { error } = await sb.from('proven_sensor_sessions').insert({
    athlete_id: athleteId, program_id: null, week: null, session_key: 'sensors', recorded_by: recordedBy,
    devices: sensors.devices, hr: sensors.hr, motion: sensors.motion || sensors.back ? { ...(sensors.motion ?? {}), back: sensors.back ?? null } : null, hr_samples: sensors.hr_samples,
  });
  if (error) throw error;
}
