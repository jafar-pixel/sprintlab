// Shared by every PROVEN AI function (copied into each function as gate.ts when deployed).
// 1. The athlete comes ONLY from proven_athlete_context (the one source).
// 2. may(): the card rules by flow step, same rules as frontend/src/proven/context.ts.
// 3. checkCards(): nothing the AI writes reaches an athlete unchecked.
import { createClient } from 'jsr:@supabase/supabase-js@2';
type Row = Record<string, unknown>;

export interface Ctx {
  athlete: { id: string; name: string; first_name: string; sex: string | null; age: number | null; stage: string; sport: string | null; position: string | null } | null;
  profile_gaps: string[];
  art: 'female' | 'male' | null;
  flow: string;
  assessment: { session_id: string; date: string; results: Record<string, Record<string, number>>; screens: Record<string, Record<string, number>> } | null;
  findings: { id: string; limiter: string; fault_key: string; decision: string; cause: string | null; label: string | null; test: string | null; value: string | null; muscles: { muscle: string; role: string }[] | null }[];
  drills: { name: string; category: string | null; cue: string | null; for_faults: string[]; dose: unknown; mistakes: string[] | null; progression: string | null; regression: string | null; safety: string | null; coach_approved: boolean }[];
  program: Row | null;
  allowed: { result_maps: string[]; findings: boolean; training_guides: boolean; workout_cards: boolean; reassess_compare: boolean };
}

export async function getContext(db: ReturnType<typeof createClient>, athleteId: string | null): Promise<Ctx | null> {
  if (!athleteId) return null;
  const { data, error } = await db.rpc('proven_athlete_context', { p_athlete: athleteId } as never);
  if (error) throw new Error(error.message);
  return (data as Ctx | null) ?? null;
}

export type Kind = 'training_guide' | 'workout_card';
export function may(ctx: Ctx | null, kind: Kind): { ok: boolean; why: string } {
  if (!ctx?.athlete) return { ok: false, why: 'This clip is not linked to an athlete. Link it to an athlete to get training cards.' };
  if (kind === 'training_guide') {
    if (ctx.allowed.training_guides) return { ok: true, why: '' };
    return { ok: false, why: ctx.flow === 'needs_review' ? 'Confirm the findings first.' : ctx.flow === 'in_progress' ? 'The assessment is still open.' : 'No confirmed finding yet: assess, then confirm findings.' };
  }
  return ctx.allowed.workout_cards ? { ok: true, why: '' } : { ok: false, why: 'No plan yet: build it in Prescribe.' };
}

/** Who the athlete is, for a prompt. Profile gaps are said, never guessed. */
export function whoLine(ctx: Ctx | null): string {
  if (!ctx?.athlete) return 'Athlete: not linked to a profile.';
  const a = ctx.athlete;
  return `Athlete: ${a.first_name}, ${a.sex ?? 'sex not set'}${a.age ? `, age ${a.age}` : ''}${a.sport ? `, ${a.sport}` : ''}${a.position ? ` (${a.position})` : ''}. Training stage ${a.stage}.` +
    (ctx.profile_gaps.length ? ` Profile is missing: ${ctx.profile_gaps.join(', ')} (do not assume them).` : '') +
    ` Flow: ${ctx.flow}.`;
}

export const confirmedFindings = (ctx: Ctx | null) => (ctx?.findings ?? []).filter((f) => f.decision === 'confirmed');

// Fault → limiter bucket (faults.ts) and fault → map/phase (testMaps.tsx mapForFaults): the map comes from the fault, never the AI.
const BUCKET: Record<string, string> = { popping_up: 'strength_power', long_contact: 'strength_power', overstride: 'coordination', trunk_control: 'coordination', low_knee_drive: 'coordination', backside_recovery: 'coordination', arm_swing: 'coordination', left_right: 'asymmetry', rhythm_break: 'rhythm' };
const MAP: Record<string, [string, string]> = {
  long_contact: ['drop-jump', 'Transition (amortization)'],
  popping_up: ['sprint-40yd', 'Acceleration (0–10 yd)'],
  overstride: ['sprint-40yd', 'Max velocity (20–30 yd)'], low_knee_drive: ['sprint-40yd', 'Max velocity (20–30 yd)'],
  backside_recovery: ['sprint-40yd', 'Max velocity (20–30 yd)'], rhythm_break: ['sprint-40yd', 'Max velocity (20–30 yd)'], arm_swing: ['sprint-40yd', 'Max velocity (20–30 yd)'],
  trunk_control: ['sprint-40yd', 'Acceleration (0–10 yd)'], left_right: ['sprint-40yd', 'Acceleration (0–10 yd)'],
};

/** Faults the coach confirmed, by key or by limiter bucket (screen findings carry only a bucket). */
export function confirmedFaults(ctx: Ctx | null): Set<string> {
  const out = new Set<string>();
  for (const f of confirmedFindings(ctx)) {
    if (BUCKET[f.fault_key]) out.add(f.fault_key);
    else for (const [k, b] of Object.entries(BUCKET)) if (b === f.limiter) out.add(k);
  }
  return out;
}

/**
 * Check what the AI wrote before anyone sees it:
 *  - guides only for a fault the coach confirmed; workout cards only for a confirmed fault or none
 *  - drills only from the coach's library for this athlete (exact names)
 *  - muscles only those of the fault (falls back to the allowed list when the card has no fault)
 *  - map and phase from the fault; artwork from the athlete's sex
 */
export function checkCards(cards: Row[], ctx: Ctx | null, kind: Kind, faultMuscles: Record<string, { m: [string, number][] }>, allowedMuscles: Set<string>) {
  const faults = confirmedFaults(ctx);
  const names = new Map((ctx?.drills ?? []).map((d) => [d.name.trim().toLowerCase(), d.name]));
  const kept: Row[] = [];
  const dropped: { title: string; why: string }[] = [];
  for (const c of cards) {
    const title = String(c.title ?? 'card');
    const fault = c.fault_key && c.fault_key !== 'none' && c.fault_key !== 'other' ? String(c.fault_key) : null;
    if (kind === 'training_guide' && (!fault || !faults.has(fault))) { dropped.push({ title, why: 'Not a fault the coach confirmed.' }); continue; }
    if (kind === 'workout_card' && fault && !faults.has(fault)) { dropped.push({ title, why: 'Ties to a fault the coach did not confirm.' }); continue; }
    const drills = (Array.isArray(c.drills) ? c.drills : []).map((d) => names.get(String(d).trim().toLowerCase())).filter(Boolean) as string[];
    if (kind === 'training_guide' && !drills.length) { dropped.push({ title, why: 'No drill from the coach’s library.' }); continue; }
    const ofFault = fault ? new Set((faultMuscles[fault]?.m ?? []).map(([m]) => m)) : allowedMuscles;
    const clean = (xs: unknown) => (Array.isArray(xs) ? [...new Set(xs.map(String).filter((m) => ofFault.has(m)))] : []);
    let target = clean(c.target_muscles), support = clean(c.support_muscles);
    if (fault && !target.length) { // the fault's own primary muscles
      target = (faultMuscles[fault]?.m ?? []).filter(([, r]) => r === 1).map(([m]) => m);
      support = (faultMuscles[fault]?.m ?? []).filter(([, r]) => r > 1).map(([m]) => m);
    }
    const map = fault ? MAP[fault] : null;
    kept.push({ ...c, fault_key: fault, drills, target_muscles: target, support_muscles: support, map_key: map?.[0] ?? null, map_phase: map?.[1] ?? null, art: ctx?.art ?? null });
  }
  return { kept, dropped };
}
