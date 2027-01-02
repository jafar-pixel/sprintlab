// Loads and new bests for the Athlete App workout.
import type { SetRecord } from '../trainingData';

/** "65 lb" ↔ 65, in the unit the athlete uses; body weight and bands have no number. */
export function loadNum(s: string): { v: number; unit: 'lb' | 'kg' } | null {
  const m = /^(\d+(?:\.\d+)?)\s*(lb|lbs|kg)?\s*$/i.exec(s.trim());
  return m ? { v: Number(m[1]), unit: /kg/i.test(m[2] ?? '') ? 'kg' : 'lb' } : null;
}
export function stepLoad(s: string, dir: 1 | -1): string {
  const n = loadNum(s);
  if (!n) return dir > 0 ? '5 lb' : s;
  const step = n.unit === 'kg' ? 2.5 : 5, v = Math.max(0, +(n.v + dir * step).toFixed(1));
  return v ? `${v} ${n.unit}` : '';
}

/** Heaviest load lifted per exercise this workout that beats every earlier workout. */
export function newBests(logs: SetRecord[], prev: Record<string, number>): { exercise: string; load: string; reps: number; was: number; unit: string }[] {
  const top = new Map<string, { v: number; unit: string; reps: number; load: string }>();
  for (const s of logs) {
    const n = s.unit === 'reps' && s.load ? loadNum(s.load) : null;
    if (!n || !s.done) continue;
    const t = top.get(s.exercise);
    if (!t || n.v > t.v) top.set(s.exercise, { v: n.v, unit: n.unit, reps: s.done, load: s.load! });
  }
  return [...top].filter(([k, t]) => prev[k.toLowerCase()] != null && t.v > prev[k.toLowerCase()]).map(([k, t]) => ({ exercise: k, load: t.load, reps: t.reps, was: prev[k.toLowerCase()], unit: t.unit }));
}

