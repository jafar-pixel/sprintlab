// Progress from every saved set: best sprint time per drill and estimated max per lift, by day.
// Estimated max: Epley, load × (1 + reps / 30), from sets of 10 reps or fewer (Reynolds et al.
// 2006, JSCR: estimates from repetition tests are accurate up to 10 reps). Loads are read in the
// unit the athlete typed (lb or kg); body weight and bands don't give a number.
import { sb } from '../proven/cloud';
import type { SetRecord, TrainingRecord } from './trainingData';

export interface Point { date: string; value: number }
export interface Track { name: string; kind: 'time' | 'max'; unit: string; points: Point[]; best: number; last: number; pr: boolean; change: number | null }

function num(s: string | null | undefined): { value: number; unit: 'lb' | 'kg' } | null {
  const m = /(\d+(?:\.\d+)?)\s*(lb|lbs|pounds?|kg|kgs?)?/i.exec(s ?? '');
  return m ? { value: Number(m[1]), unit: /kg/i.test(m[2] ?? '') ? 'kg' : 'lb' } : null;
}
/** A load that is the whole weight lifted: "185 lb", "40 kg". Body weight, added weight and bands don't count. */
export function parseLoad(s: string | null | undefined): { value: number; unit: 'lb' | 'kg' } | null {
  if (/\bbw\b|body|band|\+/i.test(s ?? '')) return null;
  return num(s);
}
export const epley = (w: number, reps: number) => Math.round(w * (1 + reps / 30));

export function tracksOf(records: { date: string; rec: TrainingRecord }[]): Track[] {
  const by = new Map<string, { kind: Track['kind']; unit: string; day: Map<string, number> }>();
  for (const { date, rec } of records) {
    const d = date.slice(0, 10);
    for (const s of rec.sets as SetRecord[]) {
      let kind: Track['kind'] | null = null, v: number | null = null, unit = '';
      if (s.unit === 'm' && typeof s.time_s === 'number' && s.time_s > 0) { kind = 'time'; v = s.time_s; unit = 's'; }
      else if (s.unit === 'reps' && s.done && s.done <= 10) { const L = parseLoad(s.load); if (L && L.value > 0) { kind = 'max'; v = epley(L.value, s.done); unit = L.unit; } }
      if (!kind || v == null) continue;
      const k = `${s.exercise}|${kind}`;
      let t = by.get(k); if (!t) by.set(k, (t = { kind, unit, day: new Map() }));
      const cur = t.day.get(d);
      t.day.set(d, cur == null ? v : kind === 'time' ? Math.min(cur, v) : Math.max(cur, v));
    }
  }
  const out: Track[] = [];
  for (const [k, t] of by) {
    const points = [...t.day.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([date, value]) => ({ date, value }));
    const vals = points.map((p) => p.value);
    const best = t.kind === 'time' ? Math.min(...vals) : Math.max(...vals);
    const last = vals[vals.length - 1];
    out.push({ name: k.split('|')[0], kind: t.kind, unit: t.unit, points, best, last, pr: points.length > 1 && last === best && vals.slice(0, -1).every((x) => x !== best), change: points.length > 1 ? +(last - vals[0]).toFixed(2) : null });
  }
  return out.sort((a, b) => b.points.length - a.points.length || a.name.localeCompare(b.name));
}

export async function loadTracks(athleteId: string): Promise<Track[]> {
  if (!sb) return [];
  const { data } = await sb.from('proven_sensor_sessions').select('created_at, motion').eq('athlete_id', athleteId).order('created_at', { ascending: true }).limit(500);
  const recs = ((data ?? []) as { created_at: string; motion: { training?: TrainingRecord } | null }[]).filter((r) => r.motion?.training).map((r) => ({ date: r.created_at, rec: r.motion!.training! }));
  return tracksOf(recs);
}

/** The last load for an exercise and how hard it felt, for the next set's suggestion. */
export async function lastLoad(athleteId: string, exercise: string): Promise<string | null> {
  if (!sb) return null;
  const { data } = await sb.from('proven_sensor_sessions').select('motion').eq('athlete_id', athleteId).order('created_at', { ascending: false }).limit(60);
  for (const r of (data ?? []) as { motion: { training?: TrainingRecord } | null }[]) {
    const sets = (r.motion?.training?.sets ?? []).filter((s) => s.exercise.toLowerCase() === exercise.toLowerCase() && s.load);
    if (sets.length) return sets[sets.length - 1].load ?? null;
  }
  return null;
}

/** The heaviest load ever lifted for each exercise (lower-case name), from every saved set. */
export async function topLoads(athleteId: string): Promise<Record<string, number>> {
  if (!sb) return {};
  const { data } = await sb.from('proven_sensor_sessions').select('motion').eq('athlete_id', athleteId).order('created_at', { ascending: false }).limit(500);
  const out: Record<string, number> = {};
  for (const r of (data ?? []) as { motion: { training?: TrainingRecord } | null }[]) {
    for (const s of r.motion?.training?.sets ?? []) {
      const L = s.unit === 'reps' && s.done ? parseLoad(s.load) : null;
      if (!L) continue;
      const k = s.exercise.toLowerCase();
      if (out[k] == null || L.value > out[k]) out[k] = L.value;
    }
  }
  return out;
}

/** Every saved workout, oldest first, with its sets. */
export async function loadWorkouts(athleteId: string): Promise<{ date: string; rec: TrainingRecord }[]> {
  if (!sb) return [];
  const { data } = await sb.from('proven_sensor_sessions').select('created_at, motion').eq('athlete_id', athleteId).order('created_at', { ascending: true }).limit(500);
  return ((data ?? []) as { created_at: string; motion: { training?: TrainingRecord } | null }[]).filter((r) => r.motion?.training).map((r) => ({ date: r.created_at, rec: r.motion!.training! }));
}

export interface TopSet { date: string; value: number; unit: 'lb' | 'kg'; reps: number; load: string; best: boolean; was: number | null }
/** Each lift's heaviest set per workout, and whether it beat every earlier workout. */
export function liftHistory(ws: { date: string; rec: TrainingRecord }[]): Map<string, TopSet[]> {
  const out = new Map<string, TopSet[]>();
  for (const { date, rec } of ws) {
    const top = new Map<string, TopSet>();
    for (const s of rec.sets as SetRecord[]) {
      const L = s.unit === 'reps' && s.done ? parseLoad(s.load) : null;
      if (!L || L.value <= 0) continue;
      const t = top.get(s.exercise);
      if (!t || L.value > t.value) top.set(s.exercise, { date, value: L.value, unit: L.unit, reps: s.done!, load: s.load!, best: false, was: null });
    }
    for (const [k, t] of top) {
      const list = out.get(k) ?? [];
      const before = list.length ? Math.max(...list.map((x) => x.value)) : null;
      list.push({ ...t, best: before != null && t.value > before, was: before });
      out.set(k, list);
    }
  }
  return out;
}

/** Each sprint drill's best time per workout. */
export function sprintHistory(ws: { date: string; rec: TrainingRecord }[]): Map<string, { date: string; value: number; best: boolean; was: number | null }[]> {
  const out = new Map<string, { date: string; value: number; best: boolean; was: number | null }[]>();
  for (const { date, rec } of ws) {
    const top = new Map<string, number>();
    for (const s of rec.sets as SetRecord[]) if (s.unit === 'm' && typeof s.time_s === 'number' && s.time_s > 0) top.set(s.exercise, Math.min(top.get(s.exercise) ?? Infinity, s.time_s));
    for (const [k, v] of top) {
      const list = out.get(k) ?? [];
      const before = list.length ? Math.min(...list.map((x) => x.value)) : null;
      list.push({ date, value: v, best: before != null && v < before, was: before });
      out.set(k, list);
    }
  }
  return out;
}

/** The athlete's earlier sessions of one exercise, newest first: the date and that day's sets. */
export async function exerciseHistory(athleteId: string, exercise: string, limit = 8): Promise<{ date: string; sets: TrainingRecord['sets'] }[]> {
  if (!sb) return [];
  const { data } = await sb.from('proven_sensor_sessions').select('created_at, motion').eq('athlete_id', athleteId).order('created_at', { ascending: false }).limit(120);
  const out: { date: string; sets: TrainingRecord['sets'] }[] = [];
  for (const r of (data ?? []) as { created_at: string; motion: { training?: TrainingRecord } | null }[]) {
    const sets = (r.motion?.training?.sets ?? []).filter((s) => s.exercise.toLowerCase() === exercise.toLowerCase());
    if (sets.length) out.push({ date: r.created_at, sets });
    if (out.length >= limit) break;
  }
  return out;
}

/**
 * Next set's load from how the last set felt. Easy → up the smallest step (2.5% rounded to
 * 5 lb / 2.5 kg, the NSCA progression of 2.5–5% for upper body and 5–10% for lower body uses
 * the lower end); good, hard or max → keep it.
 */
export function nextLoad(load: string | null | undefined, effort: Effort | null): string | null {
  const L = /band/i.test(load ?? '') ? null : num(load);
  if (!L || effort !== 'easy') return null;
  const step = L.unit === 'kg' ? 2.5 : 5;
  const up = Math.max(step, Math.ceil((L.value * 0.025) / step) * step);
  const v = L.value + up;
  return String(load).replace(/(\d+(?:\.\d+)?)/, String(Number.isInteger(v) ? v : v.toFixed(1)));
}
export type Effort = 'easy' | 'good' | 'hard' | 'max';
