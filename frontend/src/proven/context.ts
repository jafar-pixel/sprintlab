// The athlete context: the ONE source of who an athlete is and where they are in the flow.
// Built by the database function proven_athlete_context (supabase/2026-12-07_proven_athlete_context.sql).
// Every screen and AI call reads the athlete from here. `may()` is the gate: the card rules sheet in code.
import { useEffect, useState } from 'react';
import { sb } from './cloud';

export type Flow = 'not_assessed' | 'in_progress' | 'needs_review' | 'reviewed' | 'in_training';
export type Decision = 'pending' | 'confirmed' | 'rejected';

export interface ContextFinding {
  id: string; limiter: string; fault_key: string; decision: Decision; primary: boolean | null;
  cause: string | null; label: string | null; test: string | null; value: string | null; confidence: number | null; note: string | null;
  muscles: { muscle: string; role: string }[] | null;
}
export interface ContextDrill {
  name: string; category: string | null; cue: string | null; for_faults: string[]; dose: unknown;
  mistakes: string[] | null; progression: string | null; regression: string | null; safety: string | null; coach_approved: boolean;
}
export interface AthleteContext {
  athlete: { id: string; name: string; first_name: string; sex: string | null; age: number | null; stage: 'S1' | 'S2' | 'S3'; sport: string | null; position: string | null; level: string | null } | null;
  profile_gaps: ('sex' | 'date_of_birth' | 'height')[];
  body: { height_m: number | null; height_in: number | null; body_mass_kg: number | null } | null;
  art: 'female' | 'male' | null;
  readiness: { readiness_score: number | null; concerns: string[] | null; flagged: boolean; flag_reason: string | null; created_at: string } | null;
  flow: Flow;
  open_session: { id: string; step: string | null } | null;
  assessment: { session_id: string; date: string; results: Record<string, Record<string, number>>; screens: Record<string, Record<string, number>>; protocols: Record<string, string> | null } | null;
  assessments_closed: number;
  findings: ContextFinding[];
  drills: ContextDrill[];
  program: { id: string; start_date: string; weeks: number; status: string } | null;
  allowed: { result_maps: string[]; findings: boolean; training_guides: boolean; workout_cards: boolean; reassess_compare: boolean };
}

export async function loadContext(athleteId: string): Promise<AthleteContext | null> {
  if (!sb) return null;
  const { data, error } = await sb.rpc('proven_athlete_context', { p_athlete: athleteId });
  if (error) throw new Error(error.message);
  return (data as AthleteContext | null) ?? null;
}

export function useAthleteContext(athleteId: string | null | undefined) {
  const [ctx, setCtx] = useState<AthleteContext | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let live = true;
    if (!athleteId) { setCtx(null); return; }
    loadContext(athleteId).then((c) => { if (live) { setCtx(c); setErr(null); } }).catch((e) => live && setErr((e as Error).message));
    return () => { live = false; };
  }, [athleteId, tick]);
  return { ctx, err, reload: () => setTick((n) => n + 1) };
}

// ── The gate: card rules by flow step ────────────────────────────────────────
export type Output =
  | { kind: 'result_map'; test: string }      // a test's muscle map, coloured by the result
  | { kind: 'findings' }                       // drafted findings, for the coach's review
  | { kind: 'training_guide'; fault?: string } // drills for a fault
  | { kind: 'workout_card' }                   // the athlete's session cards
  | { kind: 'reassess_compare' }               // before vs after
  | { kind: 'clip_card'; matchedTest: string | null }; // anything made from one video

export interface Verdict { ok: boolean; why: string }

/** May this output exist for this athlete now? `why` says what is missing, in the coach's words. */
export function may(ctx: AthleteContext | null, out: Output): Verdict {
  if (!ctx) return { ok: false, why: 'Open the athlete first.' };
  const a = ctx.allowed;
  switch (out.kind) {
    case 'result_map':
      return a.result_maps.includes(out.test) ? { ok: true, why: '' } : { ok: false, why: 'Not tested yet: the map appears once this station has a result.' };
    case 'findings':
      return a.findings ? { ok: true, why: '' } : { ok: false, why: ctx.flow === 'in_progress' ? 'The assessment is still open. Close it to draft findings.' : 'No assessment yet.' };
    case 'training_guide': {
      if (!a.training_guides) return { ok: false, why: ctx.flow === 'needs_review' ? 'Confirm the findings first.' : 'No confirmed finding to train.' };
      if (out.fault && !ctx.findings.some((f) => f.decision === 'confirmed' && f.fault_key === out.fault)) return { ok: false, why: 'That fault was not confirmed by the coach.' };
      return { ok: true, why: '' };
    }
    case 'workout_card':
      return a.workout_cards ? { ok: true, why: '' } : { ok: false, why: 'No plan yet: build it in Prescribe.' };
    case 'reassess_compare':
      return a.reassess_compare ? { ok: true, why: '' } : { ok: false, why: 'Needs a retest to compare.' };
    case 'clip_card':
      return out.matchedTest ? { ok: true, why: '' } : { ok: false, why: 'This clip does not match a PROVEN test. File it, no card.' };
  }
}

/** Plain words for what the profile is missing (shown instead of guessing). */
export const GAP_WORDS: Record<string, string> = { sex: 'sex', date_of_birth: 'date of birth', height: 'height' };
