// Exercise Lab data: the coach's drill guides, fault → muscle links and the body scan's
// exercise → muscle links, joined to the athlete's findings. Drills come only from approved
// guides, by exact name.
import { sb } from '../../proven/cloud';
import type { ContextFinding } from '../../proven/context';
import type { ScanData } from './scan';
import { STUDIO_GIFS } from './studioGifs';

export interface Measure { metric: string; label: string; unit: string; source: string; better: 'up' | 'down' | 'even' }
export interface Guide {
  id: string; name: string; category: string | null; faults: string[]; doses: Record<string, string>; measures: Measure[];
  working_when: string | null; progress_when: string | null; progression: string | null; regression: string | null;
  mistakes: string[]; safety: string | null; instructions: string | null;
  gif: string | null; video: { bucket: string; path: string } | null;
  /** the research behind the drill: source, finding and link */
  evidence: { source: string; finding: string; url: string | null }[];
}

/** A guide's instructions: a short summary, then the demo frame by frame ("1. …" lines). */
export function framesOf(instructions: string | null): { summary: string; frames: string[] } {
  const lines = (instructions ?? '').split(/\n+/).map((l) => l.trim()).filter(Boolean);
  const frames = lines.filter((l) => /^\d+[.)]\s/.test(l)).map((l) => l.replace(/^\d+[.)]\s+/, ''));
  return { summary: lines.filter((l) => !/^\d+[.)]\s/.test(l)).join(' '), frames };
}
export type FaultMuscles = Record<string, { muscle: string; role: 1 | 2 | 3 }[]>;

export const FAULT_NAME: Record<string, string> = {
  popping_up: 'Popping up', long_contact: 'Long ground contact', overstride: 'Overstriding', trunk_control: 'Trunk control',
  low_knee_drive: 'Low knee drive', left_right: 'Left–right difference', backside_recovery: 'Back-side recovery', arm_swing: 'Arm swing', rhythm_break: 'Rhythm breaks',
};
export const faultName = (f: string) => FAULT_NAME[f] ?? f.replace(/_/g, ' ');

export const CATEGORY: Record<string, string> = {
  acceleration_drill: 'Acceleration', sprint_drill: 'Sprint', speed_drill: 'Sprint', mechanics_frontside: 'Front-side mechanics', mechanics_backside: 'Back-side mechanics',
  agility_drill: 'Agility', plyometric: 'Plyometric', conditioning: 'Conditioning', strength: 'Strength', mobility_recovery: 'Mobility & warm-up',
};
const STRENGTH_CATS = new Set(['strength', 'conditioning']);
export const isExercise = (category: string | null) => STRENGTH_CATS.has(category ?? '');
const ROLE_N: Record<string, 1 | 2 | 3> = { primary: 1, secondary: 2, stabilizer: 3 };

// The app runs cross-origin isolated (FFmpeg needs it), so pictures from other sites are blocked.
// ExerciseDB demo GIFs are kept in public/demos under the same file name.
/** Extra demo GIFs for drills whose setup changes with distance. The first is the default. */
export const DEMO_VARIANTS: Record<string, { label: string; src: string }[]> = {
  'bcb9d67c-2d0f-436c-8b06-fe096c347126': [
    { label: '5 m', src: '/demos/decel-2step-5m.gif' },
    { label: '10 m', src: '/demos/decel-2step-10m.gif' },
    { label: '20 m', src: '/demos/decel-2step-20m.gif' },
  ],
  'a1984624-4211-4918-a31a-b726d7977006': [
    { label: '20 m', src: '/demos/flying-20.gif' },
    { label: '30 m', src: '/demos/flying-30.gif' },
    { label: 'Sprint stride', src: '/demos/max-sprint-gait-cycle.gif' },
  ],
  'ced79401-4f67-4c0b-9964-5013d76fc641': [
    { label: 'Setup', src: '/demos/flying-10.gif' },
    { label: 'Sprint stride', src: '/demos/max-sprint-gait-cycle.gif' },
  ],
  '296cd761-0514-4f94-8a30-a6b35af5dac5': [
    { label: 'Setup', src: '/demos/flying-10.gif' },
    { label: 'Sprint stride', src: '/demos/max-sprint-gait-cycle.gif' },
  ],
};
/** The demo GIFs for a drill, and which one fits the athlete's dose (e.g. "4 reps from 10 m" → 10 m). */
export function demosFor(g: Pick<Guide, 'id' | 'gif'>, dose?: string | null): { list: { label: string; src: string }[]; pick: number } {
  const list = DEMO_VARIANTS[g.id] ?? (g.gif ? [{ label: '', src: g.gif }] : []);
  let pick = Math.max(0, list.findIndex((d) => d.src === g.gif));
  if (dose && list.length > 1) {
    const nums = [...dose.matchAll(/(\d+)(?:\s*[–-]\s*\d+)?\s*m\b/g)].map((m) => Number(m[1]));
    const i = list.findIndex((d) => nums.includes(parseFloat(d.label)));
    if (i >= 0) pick = i;
  }
  return { list, pick };
}

export function demoImage(url: string | null): string | null {
  if (!url || !/\.(gif|webp|png|jpe?g)$/i.test(url)) return null;
  if (url.startsWith('storage:')) return url;
  const m = url.match(/^https:\/\/static\.exercisedb\.dev\/media\/([A-Za-z0-9]+\.gif)$/);
  if (m) return `/demos/${m[1]}`;
  const n = url.match(/^\/demos\/neon\/([^/]+\.gif)$/);
  if (n && STUDIO_GIFS.has(n[1])) return `/demos/studio/${n[1]}`;
  return url.startsWith('/') ? url : null;
}

let guidesP: Promise<Guide[]> | null = null;
const listeners = new Set<() => void>();
/** Reload the guides (after the coach changes an exercise or its media). */
export function refreshGuides() { guidesP = null; listeners.forEach((f) => f()); }
export function onGuidesChange(f: () => void) { listeners.add(f); return () => { listeners.delete(f); }; }
/** Every coach-approved drill guide with its demo media. */
export function loadGuides(): Promise<Guide[]> {
  if (!guidesP) {
    guidesP = (async () => {
      if (!sb) return [];
      const { data, error } = await sb.from('proven_drill_guides')
        .select('fault_keys, doses, measures, working_when, progress_when, progression, regression, mistakes, safety, status, evidence, exercise_library!inner(id, name, category, instructions, media_url, media_type, videos)')
        .eq('status', 'coach_approved');
      if (error) throw new Error(error.message);
      type Row = { fault_keys: string[] | null; doses: Record<string, string> | null; measures: Measure[] | null; working_when: string | null; progress_when: string | null; progression: string | null; regression: string | null; mistakes: string[] | null; safety: string | null; evidence: Guide['evidence'] | null;
        exercise_library: { id: string; name: string; category: string | null; instructions: string | null; media_url: string | null; media_type: string | null; videos: { bucket?: string; path?: string; hidden?: boolean }[] | null } };
      return ((data ?? []) as unknown as Row[]).map((r) => {
        const e = r.exercise_library;
        const v = (e.videos ?? []).find((x) => x.bucket && x.path && !x.hidden && /\.(mp4|webm|mov|m4v)$/i.test(x.path));
        return {
          id: e.id, name: e.name, category: e.category, faults: r.fault_keys ?? [], doses: r.doses ?? {}, measures: r.measures ?? [],
          working_when: r.working_when, progress_when: r.progress_when, progression: r.progression, regression: r.regression,
          mistakes: r.mistakes ?? [], safety: r.safety, instructions: e.instructions,
          gif: demoImage(e.media_url),
          video: v ? { bucket: v.bucket!, path: v.path! } : null,
          evidence: Array.isArray(r.evidence) ? r.evidence.filter((x) => x && x.source) : [],
        };
      }).sort((a, b) => a.name.localeCompare(b.name));
    })();
    guidesP.catch(() => { guidesP = null; });
  }
  return guidesP;
}

let faultP: Promise<FaultMuscles> | null = null;
export function loadFaultMuscles(): Promise<FaultMuscles> {
  if (!faultP) {
    faultP = (async () => {
      if (!sb) return {};
      const { data, error } = await sb.from('proven_fault_muscles').select('fault_key, muscle_key, role');
      if (error) throw new Error(error.message);
      const out: FaultMuscles = {};
      for (const r of (data ?? []) as { fault_key: string; muscle_key: string; role: string }[]) (out[r.fault_key] ??= []).push({ muscle: r.muscle_key, role: ROLE_N[r.role] ?? 3 });
      return out;
    })();
    faultP.catch(() => { faultP = null; });
  }
  return faultP;
}

/** A signed link to a demo video in storage. */
export async function videoUrl(v: { bucket: string; path: string }): Promise<string | null> {
  if (!sb) return null;
  const { data } = await sb.storage.from(v.bucket).createSignedUrl(v.path, 3600);
  return data?.signedUrl ?? null;
}

// ── pure joins (tested) ─────────────────────────────────────────────────────

export interface Limiter { fault: string; name: string; confirmed: boolean; muscles: { idx: number; role: 1 | 2 | 3 }[] }

/** The athlete's limiters from their findings: one per fault, confirmed first; muscles from the fault links. */
export function limitersOf(findings: ContextFinding[], fm: FaultMuscles, d: ScanData): Limiter[] {
  const by = new Map<string, Limiter>();
  for (const f of findings) {
    if (f.decision === 'rejected' || !f.fault_key) continue;
    const cur = by.get(f.fault_key);
    if (cur) { cur.confirmed ||= f.decision === 'confirmed'; continue; }
    const links = f.muscles?.length ? f.muscles.map((m) => ({ muscle: m.muscle, role: ROLE_N[m.role] ?? 3 })) : fm[f.fault_key] ?? [];
    const muscles = links.map((m) => ({ idx: d.muscles.findIndex((x) => x.k === m.muscle), role: m.role })).filter((m) => m.idx >= 0) as Limiter['muscles'];
    by.set(f.fault_key, { fault: f.fault_key, name: f.label || faultName(f.fault_key), confirmed: f.decision === 'confirmed', muscles });
  }
  return [...by.values()].sort((a, b) => Number(b.confirmed) - Number(a.confirmed));
}

/** Muscle index → the exercises that load it, with role, from the body scan data. */
export function exercisesByMuscle(d: ScanData): Map<number, Map<string, 1 | 2 | 3>> {
  const out = new Map<number, Map<string, 1 | 2 | 3>>();
  for (const e of d.exercises) for (const [mi, r] of e.m) { let m = out.get(mi); if (!m) out.set(mi, (m = new Map())); m.set(e.n.toLowerCase(), r as 1 | 2 | 3); }
  return out;
}

/** Muscles an exercise works, from the body scan data. */
export function musclesOfExercise(d: ScanData, name: string): [number, 1 | 2 | 3][] {
  const e = d.exercises.find((x) => x.n.toLowerCase() === name.toLowerCase());
  return (e?.m ?? []) as [number, 1 | 2 | 3][];
}

export interface Pick { guide: Guide; role: 1 | 2 | 3 | null; forLimiter: string | null }

/**
 * The athlete's drills and exercises: approved guides that work on the limiter (by fault key)
 * and, when muscles are chosen, load at least one of them. Sorted: primary role first, then name.
 */
export function drillsFor(guides: Guide[], opts: { fault?: string | null; muscles?: number[]; kind?: 'all' | 'drills' | 'exercises'; q?: string; byMuscle?: Map<number, Map<string, 1 | 2 | 3>> }): Pick[] {
  const q = (opts.q ?? '').trim().toLowerCase();
  const out: Pick[] = [];
  for (const g of guides) {
    if (opts.fault && !g.faults.includes(opts.fault)) continue;
    if (opts.kind === 'drills' && isExercise(g.category)) continue;
    if (opts.kind === 'exercises' && !isExercise(g.category)) continue;
    if (q && !g.name.toLowerCase().includes(q)) continue;
    let role: 1 | 2 | 3 | null = null;
    if (opts.muscles?.length && opts.byMuscle) {
      for (const m of opts.muscles) { const r = opts.byMuscle.get(m)?.get(g.name.toLowerCase()); if (r && (role == null || r < role)) role = r; }
      if (role == null) continue;
    }
    out.push({ guide: g, role, forLimiter: opts.fault ?? null });
  }
  return out.sort((a, b) => (a.role ?? 9) - (b.role ?? 9) || a.guide.name.localeCompare(b.guide.name));
}

/** The dose for the athlete's stage (S1–S4), falling back to the nearest lower stage. */
export function doseFor(g: Guide, stage: string | null | undefined): { stage: string; dose: string } | null {
  const order = ['S1', 'S2', 'S3', 'S4'];
  const at = Math.max(0, order.indexOf(stage ?? 'S1'));
  for (let i = at; i >= 0; i--) { const d = g.doses[order[i]]; if (d) return { stage: order[i], dose: d }; }
  for (const s of order) if (g.doses[s]) return { stage: s, dose: g.doses[s] };
  return null;
}

const normName = (s: string) => s.toLowerCase().replace(/^proven\s*\|\s*/, '').replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '');
/** The approved drill guide a name refers to (case, punctuation and the "PROVEN |" prefix ignored). */
export function guideByName(guides: Guide[], name: string | null | undefined): Guide | null {
  if (!name) return null;
  const n = normName(name);
  const a = GUIDE_ALIASES[n];
  return guides.find((g) => normName(g.name) === n) ?? (a ? guides.find((g) => normName(g.name) === normName(a)) ?? null : null);
}

/** Training Intelligence exercise names → the coach's guide of the same exercise (matches approved by Coach Jafar, 2026-12-31). */
const GUIDE_ALIASES: Record<string, string> = Object.fromEntries(Object.entries({
  'Goblet squat': 'Kettlebell Goblet Squat',
  'Romanian deadlift': 'Dumbbell Romanian Deadlift',
  'Single-leg Romanian deadlift': 'Dumbbell Single Leg Deadlift',
  'Hip thrust': 'Resistance Band Hip Thrusts',
  'Glute bridge': 'Barbell Glute Bridge',
  'Dumbbell row': 'One-Arm Dumbbell Row',
  'Pallof press': 'Pallof Press (Band)',
  'Dead bug': 'Dead Bug (anti-extension)',
  'Farmer carry': 'Farmers Walk',
  'Standing calf raise': 'Barbell Standing Calf Raise',
  'Lateral skater bound and stick': 'Skater Bound',
  'Alternating bounds': 'A-Bound / Alternate Bound',
  'Flying 10 m': 'Flying 10',
  'Flying 20 to 30 m': 'Flying 20-30',
  'Progressive build-up stride': 'Build-Ups / Ins-and-Outs',
  'Wicket run': 'Max-Velocity Wickets',
  'Falling start 10 m': 'Falling Starts',
  'Three-point starts': '3-Point Start',
  'Resisted sled acceleration': 'Resisted Sled Sprint',
  'Uphill acceleration': 'Short Hill Sprint (10–20 m)',
  'Extensive tempo running': 'Extensive Tempo Runs',
  'Block starts': 'Block Start + Clearance',
  'Basketball one-foot layup takeoff': '1-Foot Layup Takeoff Jump',
}).map(([k, v]) => [normName(k), v]));
