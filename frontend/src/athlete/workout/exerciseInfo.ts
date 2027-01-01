// Equipment and main muscles for an exercise, from PROVEN Training Intelligence (exercises + exercise_muscles).
import { useEffect, useState } from 'react';
import { loadDb } from '../../proven/trainingdb/engine';

export interface ExerciseInfo { equipment: string | null; options: string[]; muscles: string[] }
let cache: Promise<Map<string, ExerciseInfo>> | null = null;

function build(): Promise<Map<string, ExerciseInfo>> {
  cache ??= loadDb().then((db) => {
    const musc = new Map(db.muscles.map((m) => [m.id, m.name.toLowerCase()]));
    const by = new Map<string, ExerciseInfo>();
    for (const e of db.exercises) {
      const primary = db.exercise_muscles.filter((x) => x.exercise_id === e.id && x.role === 'primary').map((x) => musc.get(x.muscle_id)).filter((x): x is string => !!x);
      const options = e.equipment.split(/\/| or /i).map((x) => x.trim()).filter(Boolean).map((x) => x[0].toUpperCase() + x.slice(1));
      by.set(e.name.toLowerCase(), { equipment: e.equipment || null, options: options.length > 1 ? options : [], muscles: primary.slice(0, 2) });
    }
    return by;
  }).catch(() => new Map());
  return cache;
}

export function useExerciseInfo(name: string | null | undefined): ExerciseInfo | null {
  const [got, setGot] = useState<{ name: string; info: ExerciseInfo | null } | null>(null);
  useEffect(() => {
    let on = true;
    if (name) void build().then((m) => on && setGot({ name, info: m.get(name.toLowerCase()) ?? null }));
    return () => { on = false; };
  }, [name]);
  return got && got.name === name ? got.info : null;
}
