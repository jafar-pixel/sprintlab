// Self-guided Strength & Conditioning and Plyometrics programs: 4 weeks, sessions A and B,
// built from the PROVEN drill library for the athlete's age group, choosing drills that train
// their limiters first (then P1 and coach-approved drills). The doses are in DOSE below.
import lib from './drillLibrary.json';
import { sb } from '../proven/cloud';
import type { GroupKey } from '../proven/muscleStatus';
import type { SensorSummary } from './sensors';

export type Kind = 'strength' | 'plyo';
export type Level = 'foundation' | 'developing' | 'performance';
export const KIND_NAME: Record<Kind, string> = { strength: 'Strength & Conditioning', plyo: 'Plyometrics' };
export const LEVEL_NAME: Record<Level, string> = { foundation: 'Foundation (8–10)', developing: 'Developing (11–13)', performance: 'Performance (14+)' };
export const WEEKS = 4;

interface LibDrill { name: string; cat: string; pri?: string; prim?: string[]; guide?: string | null }
const LIB = lib as LibDrill[];

export function levelOf(age: number | null): Level {
  if (age == null) return 'developing';
  return age < 11 ? 'foundation' : age < 14 ? 'developing' : 'performance';
}

type SlotKind = 'reps' | 'hold' | 'carry' | 'contacts';
interface Slot { label: string; rx: RegExp; cats: RegExp; kind: SlotKind; perSide?: boolean; not?: RegExp }
const STRENGTH_CATS = /^(strength|squat|press|pull|olympic|accessory|core)/i;
const PLYO_CATS = /^plyo/i;
const SLOTS: Record<Kind, Record<'A' | 'B', Slot[]>> = {
  strength: {
    A: [
      { label: 'Squat', rx: /goblet squat|front squat|back squat|squat \(body|deep goblet/i, cats: STRENGTH_CATS, kind: 'reps' },
      { label: 'Hinge', rx: /romanian|rdl|single leg deadlift|trap bar deadlift|good morning|kettlebell swing/i, cats: STRENGTH_CATS, kind: 'reps' },
      { label: 'Push', rx: /push ?ups?|bench press|military press|push press/i, cats: STRENGTH_CATS, kind: 'reps' },
      { label: 'Pull', rx: /rows?\b|chin ups|pull ups|lat pulldown|scapular retractions/i, cats: STRENGTH_CATS, kind: 'reps', not: /upright/i },
      { label: 'Core', rx: /dead bug|pallof|plank|supermen/i, cats: STRENGTH_CATS, kind: 'hold' },
    ],
    B: [
      { label: 'Single leg', rx: /split squat|lunge|step ups/i, cats: STRENGTH_CATS, kind: 'reps', perSide: true, not: /isometric|& press|and press/i },
      { label: 'Posterior chain', rx: /nordic|hamstring curl|hip thrust|glute bridge|glute ham/i, cats: STRENGTH_CATS, kind: 'reps', not: /hold/i },
      { label: 'Lower leg', rx: /calf raise|soleus|tibialis/i, cats: STRENGTH_CATS, kind: 'reps', not: /iso/i },
      { label: 'Carry', rx: /farmer/i, cats: STRENGTH_CATS, kind: 'carry' },
      { label: 'Core', rx: /copenhagen|plank|dead bug|supermen/i, cats: STRENGTH_CATS, kind: 'hold' },
    ],
  },
  plyo: {
    A: [
      { label: 'Ankle stiffness', rx: /pogo/i, cats: PLYO_CATS, kind: 'contacts', not: /contrast/i },
      { label: 'Hops', rx: /line \/ low hurdle hops|single-leg hop|repeated hurdle hops|lateral pogo/i, cats: PLYO_CATS, kind: 'contacts' },
      { label: 'Vertical jump', rx: /squat jump|box jump|jump squats|repeated cmj/i, cats: PLYO_CATS, kind: 'contacts' },
      { label: 'Landing', rx: /drop-and-stick|snap-down|landing-to-reload/i, cats: PLYO_CATS, kind: 'contacts' },
    ],
    B: [
      { label: 'Bounds', rx: /skater bound|a-bound|bounding|single-leg bound/i, cats: PLYO_CATS, kind: 'contacts' },
      { label: 'Horizontal jump', rx: /broad jump|depth-to-broad|standing triple/i, cats: PLYO_CATS, kind: 'contacts' },
      { label: 'Reactive', rx: /pogo|repeated hurdle hops|rsi drop|depth jump/i, cats: PLYO_CATS, kind: 'contacts' },
      { label: 'Landing', rx: /snap-down|drop-and-stick|landing-to-reload/i, cats: PLYO_CATS, kind: 'contacts' },
    ],
  },
};
/** Too much for the level: equipment loads for the youngest, shock drills below Performance. */
const TOO_MUCH: Record<Level, RegExp | null> = {
  foundation: /barbell|trap bar|hex bar|smith|back squat|front squat|bench|military|push press|rows?\b|kettlebell|dumbbell|\bdb\b|nordic|depth|drop jump|rsi drop|single-leg bound|triple|chin ups|pull ups|farmer|clean|snatch|pulldown|lat pull/i,
  // self-guided means no coach at the bar: no barbell lifts below Performance
  developing: /barbell|smith|back squat|front squat|bench|military|push press|trap bar|hex bar|clean|snatch|depth|rsi drop|super squat/i,
  performance: null,
};

/** Doses by level and week (1–4). Reps sets×reps; holds sets×seconds; carries sets×metres; plyo contacts per drill. */
export const DOSE: Record<Level, { reps: [number, number][]; hold: [number, number][]; carry: [number, number][]; contacts: number[]; restS: { strength: number; plyo: number } }> = {
  foundation: { reps: [[2, 10], [2, 10], [3, 10], [3, 10]], hold: [[2, 20], [2, 25], [3, 25], [3, 30]], carry: [[2, 20], [3, 20], [3, 20], [3, 25]], contacts: [12, 14, 16, 12], restS: { strength: 60, plyo: 60 } },
  developing: { reps: [[3, 8], [3, 8], [4, 6], [4, 6]], hold: [[3, 25], [3, 30], [3, 35], [3, 30]], carry: [[3, 20], [3, 25], [4, 25], [3, 25]], contacts: [20, 22, 24, 20], restS: { strength: 90, plyo: 75 } },
  performance: { reps: [[3, 6], [4, 5], [4, 5], [5, 4]], hold: [[3, 30], [3, 35], [3, 40], [3, 35]], carry: [[3, 25], [4, 25], [4, 30], [3, 30]], contacts: [25, 28, 30, 25], restS: { strength: 120, plyo: 90 } },
};
const REPS_PER_SET: Record<string, number> = { 'Ankle stiffness': 10, Hops: 6, 'Vertical jump': 5, Landing: 4, Bounds: 6, 'Horizontal jump': 3, Reactive: 5 };

export interface Exercise { slot: string; name: string; sets: number; target: number; unit: 'reps' | 's' | 'm' | 'contacts'; perSide: boolean; dose: string; restS: number }
export interface SgSession { key: string; week: number; day: 'A' | 'B'; title: string; exercises: Exercise[] }

const GROUP_OF: Record<string, GroupKey> = { Glutes: 'glutes', Quadriceps: 'quadriceps', Hamstrings: 'hamstrings', Adductors: 'adductors', Calves: 'calves', Core: 'core', 'Hip Flexors': 'hip_flexors', Shins: 'shins', 'Shoulders & Arms': 'shoulders_arms', 'Upper Back': 'upper_back', Chest: 'chest' };
const groupsOf = (d: LibDrill) => (d.prim ?? []).map((m) => GROUP_OF[m.replace(/\*$/, '')]).filter(Boolean);

/** Pick the drill for each slot: limiters first, then P1, then coach-approved; no drill twice in a session. */
export function pickDrills(kind: Kind, day: 'A' | 'B', level: Level, limiters: GroupKey[] = []): { slot: Slot; drill: LibDrill }[] {
  const used = new Set<string>();
  const out: { slot: Slot; drill: LibDrill }[] = [];
  for (const slot of SLOTS[kind][day]) {
    const cands = LIB.filter((d) => slot.cats.test(d.cat) && slot.rx.test(d.name) && !(slot.not?.test(d.name)) && !(TOO_MUCH[level]?.test(d.name)) && !/^PROVEN \|/.test(d.name) && !used.has(d.name));
    const score = (d: LibDrill) => 3 * groupsOf(d).filter((g) => limiters.includes(g)).length + (d.pri === 'P1' ? 2 : 0) + (d.guide ? 1 : 0);
    const best = [...cands].sort((a, b) => score(b) - score(a) || a.name.localeCompare(b.name))[0];
    if (best) { used.add(best.name); out.push({ slot, drill: best }); }
  }
  return out;
}

export function buildSession(kind: Kind, level: Level, week: number, day: 'A' | 'B', limiters: GroupKey[] = []): SgSession {
  const D = DOSE[level], w = Math.min(WEEKS, Math.max(1, week)) - 1;
  const exercises: Exercise[] = pickDrills(kind, day, level, limiters).map(({ slot, drill }) => {
    const perSide = !!slot.perSide || /single[- ]leg|split|lunge|step ups|copenhagen/i.test(drill.name);
    const side = perSide ? ' each side' : '';
    if (slot.kind === 'hold') { const [s, sec] = D.hold[w]; return { slot: slot.label, name: drill.name, sets: s, target: sec, unit: 's', perSide, dose: `${s} × ${sec} s${side}`, restS: D.restS.strength }; }
    if (slot.kind === 'carry') { const [s, m] = D.carry[w]; return { slot: slot.label, name: drill.name, sets: s, target: m, unit: 'm', perSide: false, dose: `${s} × ${m} m`, restS: D.restS.strength }; }
    if (slot.kind === 'contacts') {
      // sets stay the same all 4 weeks; the contacts per set grow (and drop back in week 4)
      const per = REPS_PER_SET[slot.label] ?? 5;
      const share = (x: number) => (slot.label === 'Landing' ? Math.round(x / 2) : x);
      const s = Math.max(2, Math.round(share(D.contacts[0]) / per));
      const reps = Math.max(2, Math.round(share(D.contacts[w]) / s));
      return { slot: slot.label, name: drill.name, sets: s, target: reps, unit: 'contacts', perSide, dose: `${s} × ${reps}${side}`, restS: D.restS.plyo };
    }
    const [s, r] = D.reps[w];
    return { slot: slot.label, name: drill.name, sets: s, target: r, unit: 'reps', perSide, dose: `${s} × ${r}${side}`, restS: D.restS.strength };
  });
  return { key: `sg-${kind}-w${week}${day}`, week, day, title: `${KIND_NAME[kind]} · Week ${week} · Session ${day}`, exercises };
}

export interface SgDone { key: string; created_at: string; rpe: number | null }

/** Finished self-guided sessions (kept with the athlete's sensor sessions). */
export async function loadDone(athleteId: string): Promise<SgDone[]> {
  if (!sb) return [];
  const { data } = await sb.from('proven_sensor_sessions').select('session_key, created_at, motion').eq('athlete_id', athleteId).like('session_key', 'sg-%').order('created_at', { ascending: false }).limit(200);
  return (data ?? []).map((r) => { const m = r.motion as { self_guided?: { rpe?: number }; training?: { rpe?: number | null } } | null; return { key: r.session_key as string, created_at: r.created_at as string, rpe: m?.training?.rpe ?? m?.self_guided?.rpe ?? null }; });
}

export interface SetLog { exercise: string; set: number; done: number | null; counted: number | null }
export async function saveDone(athleteId: string, s: SgSession, sets: SetLog[], rpe: number, notes: string, sensors: SensorSummary | null) {
  if (!sb) throw new Error('PROVEN database is not configured.');
  const { error } = await sb.from('proven_sensor_sessions').insert({
    athlete_id: athleteId, program_id: null, week: s.week, session_key: s.key,
    devices: sensors?.devices ?? [], hr: sensors?.hr ?? null, hr_samples: sensors?.hr_samples ?? null,
    motion: { ...(sensors?.motion ?? {}), back: sensors?.back ?? null, self_guided: { title: s.title, exercises: s.exercises, sets, rpe, notes } },
  });
  if (error) throw error;
}
