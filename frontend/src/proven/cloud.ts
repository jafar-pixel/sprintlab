import { analyseFinding } from './decisions';
// PROVEN cloud: the coach signs in once on the Command Center, picks the
// athlete from their roster, and the finished assessment is saved to the
// PROVEN database (Coaches Dashboard project).
//
// Who can read it is the database's own row-level security, unchanged:
// admins, the athlete's coach (athletes.coach_id), coaches and athletes with
// an active coach–athlete relationship, and the athlete's own account. The
// key below is the public "publishable" key; without a signed-in coach it
// can read or write none of these tables.

import { createClient } from '@supabase/supabase-js';
import type { Session as AuthSession, SupabaseClient } from '@supabase/supabase-js';
import { useSyncExternalStore } from 'react';
import { testById } from './battery';
import type { Session } from './session';
import { findingsOf, FAULTS, weakMuscles } from './faults';

const env = (import.meta as unknown as { env: Record<string, string | undefined> }).env ?? {};
const URL_ = env.VITE_SUPABASE_URL;
const KEY = env.VITE_SUPABASE_KEY;

export const sb: SupabaseClient | null = URL_ && KEY ? createClient(URL_, KEY, { auth: { persistSession: true, storageKey: 'proven.auth' } }) : null;

export interface Coach { userId: string; profileId: string; role: string; name: string }
export interface Athlete { id: string; first_name: string; last_name: string; sport: string | null; position: string | null; date_of_birth: string | null; sex: 'male' | 'female' | null; height_m: number | null }

interface CloudState { ready: boolean; coach: Coach | null; error: string | null; athletes: Athlete[] }
let state: CloudState = { ready: !sb, coach: null, error: null, athletes: [] };
const subs = new Set<() => void>();
const emit = (p: Partial<CloudState>) => { state = { ...state, ...p }; subs.forEach((f) => f()); };

export function useCloud(): CloudState & { enabled: boolean } {
  const s = useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => state, () => state);
  return { ...s, enabled: !!sb };
}

async function loadCoach(auth: AuthSession | null) {
  if (!sb || !auth) { emit({ ready: true, coach: null, athletes: [] }); return; }
  const { data, error } = await sb.from('profiles').select('id, role, first_name, last_name').eq('user_id', auth.user.id).maybeSingle();
  if (error || !data) { emit({ ready: true, coach: null, error: error?.message ?? 'No PROVEN profile for this account.' }); return; }
  if (data.role !== 'coach' && data.role !== 'admin') { emit({ ready: true, coach: null, error: 'This account is not a coach account.' }); return; }
  emit({ ready: true, error: null, coach: { userId: auth.user.id, profileId: data.id, role: data.role, name: [data.first_name, data.last_name].filter(Boolean).join(' ') } });
  await refreshAthletes();
}

if (sb) {
  void sb.auth.getSession().then(({ data }) => loadCoach(data.session));
  sb.auth.onAuthStateChange((_e, s) => { void loadCoach(s); });
}

export async function signIn(email: string, password: string) {
  if (!sb) return;
  emit({ error: null });
  const { error } = await sb.auth.signInWithPassword({ email, password });
  if (error) emit({ error: error.message });
}
export async function signOut() { await sb?.auth.signOut(); }

export async function refreshAthletes() {
  if (!sb || !state.coach) return;
  const { data, error } = await sb.from('athletes').select('id, first_name, last_name, sport, position, date_of_birth, sex').order('last_name');
  if (error) { emit({ error: error.message }); return; }
  const ids = (data ?? []).map((a) => a.id);
  const heights: Record<string, number | null> = {};
  if (ids.length) {
    const { data: body } = await sb.from('proven_athlete_body').select('athlete_id, height_m, height_in').in('athlete_id', ids);
    for (const b of body ?? []) heights[b.athlete_id] = b.height_m ?? (b.height_in ? b.height_in * 0.0254 : null);
  }
  emit({ athletes: (data ?? []).map((a) => ({ ...a, height_m: heights[a.id] ?? null })) as Athlete[] });
}

export async function createAthlete(first: string, last: string): Promise<Athlete | null> {
  if (!sb || !state.coach) return null;
  const { data, error } = await sb.from('athletes').insert({ first_name: first, last_name: last, coach_id: state.coach.profileId, status: 'active' }).select('id, first_name, last_name, sport, position, date_of_birth, sex').single();
  if (error) { emit({ error: error.message }); return null; }
  await refreshAthletes();
  return { ...(data as Omit<Athlete, 'height_m'>), height_m: null };
}

/** Check-in: the coach confirms or fills in the athlete's basics; saved to the profile. */
export async function updateAthleteBasics(id: string, p: { date_of_birth?: string | null; sex?: 'male' | 'female' | null; sport?: string | null; position?: string | null }) {
  if (!sb || !state.coach) throw new Error('Sign in as a coach to save the profile.');
  const { error } = await sb.from('athletes').update(p).eq('id', id);
  if (error) throw new Error(error.message);
  await refreshAthletes();
}

/** Height measured by the Bio Scan goes to the profile. */
export async function saveMeasuredHeight(athleteId: string, heightM: number) {
  if (!sb || !state.coach) return;
  await sb.from('proven_athlete_body').upsert({ athlete_id: athleteId, height_in: +(heightM / 0.0254).toFixed(1), updated_at: new Date().toISOString() });
  await refreshAthletes();
}

const unitOf = (k: string) =>
  /Ms$|_ms$|Ms\d/.test(k) ? 'ms' : /Cm$/.test(k) ? 'cm' : /^split|S$|_s$|^total$|^forty$|^fly20$/.test(k) ? 's' : /M$|_m$|distance/.test(k) ? 'm' : /freq/.test(k) ? 'Hz' : /topSpeed|Speed|Ms2/.test(k) ? (k.endsWith('Ms2') ? 'm/s²' : 'm/s') : null;

export interface SaveResult { sessionId: string; measurements: number; findings: number; weak: number }

/** Save the whole assessment: one session, its measurements, its limiter
 *  findings, the athlete's height, and the weak muscles for the Fitness app. */
export async function saveAssessment(s: Session, heightM: number | null): Promise<SaveResult> {
  if (!sb || !state.coach) throw new Error('Sign in as a coach to save.');
  if (!s.athleteId) throw new Error('Pick the athlete from your roster to save.');
  const done = s.plan.filter((id) => s.results[id]);
  const protocol = {
    app: 'PROVEN Lab', version: 1, startedAt: s.startedAt, localId: s.id,
    tests: done.map((id) => {
      const r = s.results[id].report;
      return { id, name: r.testName, clip: s.results[id].clip, metrics: r.metrics, flags: r.flags, limiters: r.limiters, splits: r.splits ?? null, reps: r.reps ?? null, steps: r.steps };
    }),
    skipped: s.skipped,
  };
  const { data: sess, error: e1 } = await sb.from('proven_assessment_sessions').insert({
    athlete_id: s.athleteId,
    session_date: s.startedAt.slice(0, 10),
    capture_mode: 'single_device',
    category: 'battery',
    status: 'closed',
    closed_reason: 'completed',
    protocol,
    created_by: state.coach.userId,
    notes: `PROVEN Lab assessment · ${done.length} of ${s.plan.length} tests`,
  }).select('id').single();
  if (e1 || !sess) throw new Error(e1?.message ?? 'Could not create the session.');
  const sessionId = sess.id as string;

  const rows: Record<string, unknown>[] = [];
  for (const id of done) {
    const t = testById(id);
    const r = s.results[id].report;
    for (const [k, v] of Object.entries(r.data ?? {})) {
      if (typeof v !== 'number' || !Number.isFinite(v)) continue;
      if (/Frame$/.test(k)) continue; // video positions, not measurements
      const gate = k.startsWith('gate_');
      rows.push({
        session_id: sessionId, athlete_id: s.athleteId, exercise_key: id, metric: k, value: v, unit: unitOf(k.replace(/^gate_/, '')),
        source: gate ? 'timing_gate' : 'video_ai', device: gate ? 'PROVEN camera gates' : 'PROVEN Lab',
        calibration_status: gate || t.kind === 'jump' ? 'not_applicable' : 'uncalibrated',
        measured_at: s.results[id].savedAt, created_by: state.coach.userId, raw: { test: r.testName },
      });
    }
  }
  if (rows.length) {
    const { error } = await sb.from('proven_measurements').insert(rows);
    if (error) throw new Error(`Measurements: ${error.message}`);
  }

  const findings = done.flatMap((id) => findingsOf(id, s.results[id].report.testName, s.results[id].report));
  const hit = findings.filter((f) => f.hit);
  if (hit.length) {
    const { error } = await sb.from('proven_limiter_findings').insert(hit.map((f) => ({
      session_id: sessionId, limiter: FAULTS[f.fault].limiter, fault_key: f.fault, source: 'ai_agent', coach_confirmed: false,
      evidence: { ...f.evidence, test: f.test, testName: f.testName, data: s.results[f.test]?.report.data ?? {}, ...analyseFinding(f.fault, s.results[f.test]?.report.data ?? {}, f.evidence as never) },
    })));
    if (error) throw new Error(`Limiter findings: ${error.message}`);
  }

  if (heightM) {
    // height_m is computed by the database from height_in
    await sb.from('proven_athlete_body').upsert({ athlete_id: s.athleteId, height_in: +(heightM / 0.0254).toFixed(1), updated_at: new Date().toISOString() });
  }

  // Weak muscles → 'weak'. Primary muscles of a limiter rule passed today
  // (and not weak) → 'active', so a muscle that has come good is cleared.
  const weak = weakMuscles(findings);
  const passed = new Set<string>();
  for (const f of findings) if (!f.hit) for (const [m, r] of FAULTS[f.fault].muscles) if (r === 1 && !weak.includes(m)) passed.add(m);
  const states = [...weak.map((m) => [m, 'weak'] as const), ...[...passed].map((m) => [m, 'active'] as const)];
  if (states.length) {
    const { error } = await sb.from('athlete_muscle_states').upsert(
      states.map(([m, st]) => ({ athlete_id: s.athleteId, coach_id: state.coach!.profileId, muscle_group: m, state: st, updated_at: new Date().toISOString() })),
      { onConflict: 'athlete_id,muscle_group' },
    );
    if (error) throw new Error(`Muscle states: ${error.message}`);
  }
  return { sessionId, measurements: rows.length, findings: hit.length, weak: weak.length };
}

export interface Previous { sessionId: string; date: string; values: Record<string, Record<string, number>> }

/** The athlete's most recent saved assessment before this one. */
export async function loadPrevious(athleteId: string, excludeSessionId: string | null): Promise<Previous | null> {
  if (!sb || !state.coach) return null;
  const q = sb.from('proven_assessment_sessions').select('id, session_date, created_at').eq('athlete_id', athleteId).eq('category', 'battery').order('created_at', { ascending: false }).limit(2);
  const { data: sessions } = await q;
  const prev = (sessions ?? []).find((x) => x.id !== excludeSessionId);
  if (!prev) return null;
  const { data: rows } = await sb.from('proven_measurements').select('exercise_key, metric, value').eq('session_id', prev.id);
  const values: Previous['values'] = {};
  for (const r of rows ?? []) if (r.exercise_key && r.value != null) (values[r.exercise_key] ??= {})[r.metric] = +r.value;
  return { sessionId: prev.id, date: prev.session_date ?? prev.created_at, values };
}
