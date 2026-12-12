// Turns a coach's plan session (drill + dose text) into the Training Lab's exercises.
import { findDrill } from './DrillCard';
import type { PlanSession } from './training';
import type { PlannedExercise, PlannedSession, Unit } from './trainingData';
import { defaultDose, modeOfDrill } from './trainingReps';
import type { Mode } from './trainingReps';

const REST: Partial<Record<Mode, number>> = { sprint: 120, agility: 90, lift: 90, plyo: 60, landing: 60, throw: 60, rhythm: 60, carry: 60, hold: 45, conditioning: 60 };

/** "3 × 8 each" → 3 sets of 8 reps each side; "4 × 20 m"; "3 × 30 s"; "12 min" → one 720 s block. */
export function parseDose(dose: string): { sets: number; target: number; unit: Unit; perSide: boolean } {
  const d = dose.toLowerCase();
  const perSide = /each|per side|\/side|e\/s/.test(d);
  const m = d.match(/(\d+)\s*[×x]\s*(\d+(?:\.\d+)?)\s*(m\b|yd|s\b|sec|min)?/);
  if (m) {
    const n = Number(m[2]), u = m[3] ?? '';
    const unit: Unit = u === 'm' || u === 'yd' ? 'm' : u === 's' || u === 'sec' || u === 'min' ? 's' : 'reps';
    return { sets: Number(m[1]), target: u === 'min' ? n * 60 : u === 'yd' ? Math.round(n * 0.9144) : n, unit, perSide };
  }
  const t = d.match(/(\d+(?:\.\d+)?)\s*(min|s\b|sec)/);
  if (t) return { sets: 1, target: Math.round(Number(t[1]) * (t[2] === 'min' ? 60 : 1)), unit: 's', perSide: false };
  const r = d.match(/(\d+)/);
  return { sets: 1, target: r ? Number(r[1]) : 1, unit: 'reps', perSide };
}

export function exerciseFrom(name: string, dose?: string | null): PlannedExercise {
  const d = findDrill(name);
  const doseText = dose || defaultDose(name, d?.cat);
  const p = parseDose(doseText);
  const mode = modeOfDrill(name, d?.cat ?? null);
  return { name, dose: doseText, ...p, restS: (mode && REST[mode]) ?? 60 };
}

export function planFromProgram(s: PlanSession, week: number): PlannedSession {
  return { key: s.key, week, title: s.title, exercises: s.blocks.filter((b) => b.name?.trim()).map((b) => exerciseFrom(b.name, b.dose)) };
}
