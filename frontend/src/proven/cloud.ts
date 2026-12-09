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
import { dose } from './protocols';
import type { Attempt, Session } from './session';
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
      return { id, name: r.testName, clip: s.results[id].clip, metrics: r.metrics, flags: r.flags, limiters: r.limiters, splits: r.splits ?? null, reps: r.reps ?? null, steps: r.steps, zones: r.zones ?? null };
    }),
    skipped: s.skipped,
  };
  const close = {
    status: 'closed', closed_reason: 'completed', step: 'report',
    protocol: { ...protocol, ...sessionState(s) },
    conditions: conditionsOf(s),
    notes: `PROVEN assessment · ${done.length} of ${s.plan.length} tests`,
  };
  let sessionId: string;
  if (s.cloudId) {
    const { error } = await sb.from('proven_assessment_sessions').update(close).eq('id', s.cloudId);
    if (error) throw new Error(error.message);
    sessionId = s.cloudId;
    // findings are rebuilt from the final best attempts
    await sb.from('proven_limiter_findings').delete().eq('session_id', sessionId).eq('source', 'ai_agent');
  } else {
    const { data: sess, error: e1 } = await sb.from('proven_assessment_sessions').insert({
      athlete_id: s.athleteId, session_date: s.startedAt.slice(0, 10), capture_mode: 'single_device', category: 'battery',
      created_by: state.coach.userId, ...close,
    }).select('id').single();
    if (e1 || !sess) throw new Error(e1?.message ?? 'Could not create the session.');
    sessionId = sess.id as string;
  }

  // Measurements already saved with their attempt are not saved again.
  const rows = done.filter((id) => !bestAttempt(s, id)?.attemptId).flatMap((id) => measurementRows(sessionId, s.athleteId!, id, s.results[id].report, s.results[id].savedAt, null));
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

/** Measurements that count: rows not tied to an attempt, or from the station's best attempt. */
export function bestOnly<T>(rows: T[] | null | undefined): T[] {
  return (rows ?? []).filter((r) => {
    const a = (r as { attempt?: { is_best?: boolean } | { is_best?: boolean }[] | null }).attempt;
    const x = Array.isArray(a) ? a[0] : a;
    return !x || x.is_best !== false;
  });
}

export interface Previous { sessionId: string; date: string; values: Record<string, Record<string, number>> }

/** The athlete's most recent saved assessment before this one. */
export async function loadPrevious(athleteId: string, excludeSessionId: string | null): Promise<Previous | null> {
  if (!sb || !state.coach) return null;
  const q = sb.from('proven_assessment_sessions').select('id, session_date, created_at').eq('athlete_id', athleteId).eq('category', 'battery').order('created_at', { ascending: false }).limit(2);
  const { data: sessions } = await q;
  const prev = (sessions ?? []).find((x) => x.id !== excludeSessionId);
  if (!prev) return null;
  const { data: rows } = await sb.from('proven_measurements').select('exercise_key, metric, value, attempt:proven_assessment_attempts(is_best)').eq('session_id', prev.id);
  const values: Previous['values'] = {};
  for (const r of bestOnly(rows)) if (r.exercise_key && r.value != null) (values[r.exercise_key] ??= {})[r.metric] = +r.value;
  return { sessionId: prev.id, date: prev.session_date ?? prev.created_at, values };
}

// ── Live session: saved at every step, so a reload or another device resumes it ──

function measurementRows(sessionId: string, athleteId: string, testId: string, r: { testName: string; data?: Record<string, unknown> }, at: string, attemptId: string | null) {
  const t = testById(testId);
  const rows: Record<string, unknown>[] = [];
  // Numbers measured by PROVEN Measurement Rules on a calibrated station lane
  const ruled = Object.keys(r.data ?? {}).some((k) => k.startsWith('rule_'));
  const RULE_BEST = new Set(['total', 'stopDistanceM', 'entrySpeedMs', 'totalS', 'distanceM', 'totalDistanceM', 'walk10S', 'standingHeightM', 'repsTotal', 'repsPass']);
  for (const [k, v] of Object.entries(r.data ?? {})) {
    if (typeof v !== 'number' || !Number.isFinite(v)) continue;
    if (/Frame$/.test(k)) continue; // video positions, not measurements
    const gate = k.startsWith('gate_');
    const rule = ruled && (k.startsWith('rule_') || k.startsWith('zone') || RULE_BEST.has(k));
    rows.push({
      session_id: sessionId, attempt_id: attemptId, athlete_id: athleteId, exercise_key: testId, metric: k, value: v, unit: unitOf(k.replace(/^gate_/, '').replace(/^rule_/, '')),
      source: gate ? 'timing_gate' : rule ? 'calibrated_video' : 'video_ai', device: gate ? 'PROVEN camera gates' : rule ? 'PROVEN rules · station lane' : 'PROVEN Lab',
      calibration_status: gate || t.kind === 'jump' ? 'not_applicable' : rule ? 'calibrated' : 'uncalibrated',
      measured_at: at, created_by: state.coach?.userId ?? null, raw: { test: r.testName },
    });
  }
  return rows;
}

const bestAttempt = (s: Session, testId: string): Attempt | undefined => {
  const r = s.results[testId];
  return r ? (s.attempts[testId] ?? []).find((a) => a.savedAt === r.savedAt) : undefined;
};

/** What the session row carries so it can be resumed anywhere. */
function sessionState(s: Session) {
  return { localId: s.id, plan: s.plan, current: s.current, skipped: s.skipped, reviewed: s.reviewed, screens: s.screens, cue: s.cue, cohort: s.cohort, athlete: s.athlete, heightText: s.heightText, startedAt: s.startedAt };
}
const conditionsOf = (s: Session) => ({ consent: s.consent, readiness: s.readiness, gate: s.gate });

/** Start the session in the database when the coach clears the readiness gate. */
export async function openSession(s: Session, versions: Record<string, string>): Promise<string> {
  if (!sb || !state.coach) throw new Error('Sign in as a coach to run an assessment.');
  if (!s.athleteId) throw new Error('Pick the athlete from your roster first.');
  const { data, error } = await sb.from('proven_assessment_sessions').insert({
    athlete_id: s.athleteId, session_date: new Date().toISOString().slice(0, 10), capture_mode: 'single_device', category: 'battery',
    status: 'open', step: 'screening', created_by: state.coach.userId,
    protocol: { app: 'PROVEN Lab', version: 2, protocols: versions, ...sessionState(s) },
    conditions: conditionsOf(s), notes: 'PROVEN assessment · in progress',
  }).select('id').single();
  if (error || !data) throw new Error(error?.message ?? 'Could not start the session.');
  // Readiness check-in on the athlete's wellness record.
  const r = s.readiness;
  const vals = [r.sleep, r.fatigue, r.soreness, r.pain, r.illness, r.exertion].filter((v): v is number => v != null);
  await sb.from('wellness_checkins').insert({
    athlete_id: s.athleteId, transcript: { assessment_session_id: data.id, ...r, gate: s.gate, consent: s.consent },
    readiness_score: vals.length ? +(100 - (vals.reduce((a, b) => a + b, 0) / (vals.length * 2)) * 100).toFixed(0) : null,
    concerns: Object.entries(r).filter(([k, v]) => k !== 'note' && v === 2).map(([k]) => k),
    summary: `Assessment readiness · ${s.gate ?? 'no decision'}${r.note ? ` · ${r.note}` : ''}`,
    flagged: s.gate !== 'proceed', flag_reason: s.gate !== 'proceed' ? `Coach chose ${s.gate}` : null,
  });
  return data.id as string;
}

/** Keep the session row current (stage, plan, screens, readiness). */
export async function syncSession(s: Session) {
  if (!sb || !state.coach || !s.cloudId) return;
  const { data } = await sb.from('proven_assessment_sessions').select('protocol, status').eq('id', s.cloudId).maybeSingle();
  if (!data || data.status === 'closed') return;
  await sb.from('proven_assessment_sessions').update({
    step: s.stage, protocol: { ...(data.protocol ?? {}), ...sessionState(s) }, conditions: conditionsOf(s),
  }).eq('id', s.cloudId);
}

/** Save one attempt with its measurements; mark the station's best attempt. */
export async function persistAttempt(s: Session, testId: string, a: Attempt): Promise<string | null> {
  if (!sb || !state.coach || !s.cloudId || !s.athleteId) return null;
  const { data, error } = await sb.from('proven_assessment_attempts').insert({
    session_id: s.cloudId, athlete_id: s.athleteId, exercise_key: testId, test_key: testId, attempt_no: a.n,
    protocol: { version: dose(testId).version, clip: a.clip, report: a.report },
    ended_at: a.savedAt, status: 'analysed', is_valid: a.valid,
  }).select('id').single();
  if (error || !data) throw new Error(`Attempt: ${error?.message}`);
  const rows = measurementRows(s.cloudId, s.athleteId, testId, a.report as never, a.savedAt, data.id as string);
  if (rows.length) {
    const { error: e2 } = await sb.from('proven_measurements').insert(rows);
    if (e2) throw new Error(`Measurements: ${e2.message}`);
  }
  return data.id as string;
}

/** Valid flags and the best attempt, after the coach changes validity or a new attempt lands. */
export async function syncAttempts(s: Session, testId: string) {
  if (!sb || !state.coach || !s.cloudId) return;
  const best = bestAttempt(s, testId);
  for (const a of s.attempts[testId] ?? []) {
    if (!a.attemptId) continue;
    await sb.from('proven_assessment_attempts').update({ is_valid: a.valid, is_best: a === best, status: a.valid ? 'analysed' : 'discarded' }).eq('id', a.attemptId);
  }
}

/** Screen scores as measurements; every 0 is a limiter finding (tag → limiter map). */
export async function saveScreens(s: Session, items: { key: string; name: string; scale: string[]; limiters: string[] }[], names: Record<string, string>) {
  if (!sb || !state.coach || !s.cloudId || !s.athleteId) return;
  await sb.from('proven_measurements').delete().eq('session_id', s.cloudId).like('exercise_key', 'scr_%');
  await sb.from('proven_limiter_findings').delete().eq('session_id', s.cloudId).eq('source', 'coach').like('fault_key', 'scr_%');
  const rows: Record<string, unknown>[] = [];
  const finds: Record<string, unknown>[] = [];
  for (const [screen, sc] of Object.entries(s.screens)) {
    if (sc.deferred) continue;
    for (const [k, v] of Object.entries(sc.scores)) {
      if (v == null) continue;
      rows.push({ session_id: s.cloudId, athlete_id: s.athleteId, exercise_key: screen, metric: k, value: v, unit: 'score_0_2', source: 'manual', device: 'Coach', calibration_status: 'not_applicable', measured_at: new Date().toISOString(), created_by: state.coach.userId, raw: { screen: names[screen], note: sc.note } });
      const item = items.find((i) => i.key === k.split(':')[0]);
      if (v === 0 && item) for (const lim of item.limiters) finds.push({
        session_id: s.cloudId, limiter: lim, fault_key: `${screen}:${k}`, source: 'coach', coach_confirmed: false,
        evidence: { test: screen, testName: names[screen], label: item.name + (k.includes(':') ? ` (${k.split(':')[1]})` : ''), value: '0 of 2', rule: 'Screen score 0 → limiter (ASSESSMENT_PROTOCOLS §2.8)', note: sc.note, impact: 'Medium', confidence: 0.8, causes: [{ key: k, label: `${item.name}: ${item.scale[0].toLowerCase()} on ${names[screen].toLowerCase()}` }] },
      });
    }
  }
  if (s.cue != null) rows.push({ session_id: s.cloudId, athlete_id: s.athleteId, exercise_key: 'scr_cue', metric: 'cue_response', value: s.cue, unit: 'score_0_2', source: 'manual', device: 'Coach', calibration_status: 'not_applicable', measured_at: new Date().toISOString(), created_by: state.coach.userId });
  if (rows.length) { const { error } = await sb.from('proven_measurements').insert(rows); if (error) throw new Error(`Screens: ${error.message}`); }
  if (finds.length) { const { error } = await sb.from('proven_limiter_findings').insert(finds); if (error) throw new Error(`Screen findings: ${error.message}`); }
}

export interface OpenSession { id: string; date: string; step: string | null; athleteId: string }
export async function openSessions(athleteId: string): Promise<OpenSession[]> {
  if (!sb || !state.coach) return [];
  const { data } = await sb.from('proven_assessment_sessions').select('id, session_date, step, athlete_id').eq('athlete_id', athleteId).eq('status', 'open').order('created_at', { ascending: false }).limit(5);
  return (data ?? []).map((d) => ({ id: d.id, date: d.session_date, step: d.step, athleteId: d.athlete_id }));
}

/** Rebuild a session from the database: its state plus every attempt. */
export async function loadSession(id: string): Promise<Partial<Session> | null> {
  if (!sb || !state.coach) return null;
  const { data: row } = await sb.from('proven_assessment_sessions').select('id, athlete_id, step, protocol, conditions').eq('id', id).maybeSingle();
  if (!row) return null;
  const { data: atts } = await sb.from('proven_assessment_attempts').select('id, test_key, attempt_no, protocol, ended_at, is_valid, is_best').eq('session_id', id).order('attempt_no');
  const p = (row.protocol ?? {}) as Record<string, unknown>;
  const c = (row.conditions ?? {}) as Record<string, unknown>;
  const attempts: Session['attempts'] = {};
  const results: Session['results'] = {};
  for (const a of atts ?? []) {
    const pr = (a.protocol ?? {}) as { clip?: string | null; report?: Attempt['report'] };
    if (!pr.report || !a.test_key) continue;
    const at: Attempt = { n: a.attempt_no, report: pr.report, clip: pr.clip ?? null, savedAt: a.ended_at ?? new Date().toISOString(), valid: a.is_valid !== false, attemptId: a.id };
    (attempts[a.test_key] ??= []).push(at);
    if (a.is_best) results[a.test_key] = { report: at.report, clip: at.clip, savedAt: at.savedAt };
  }
  return {
    cloudId: row.id, athleteId: row.athlete_id, stage: (['screening', 'testing', 'review', 'report'].includes(String(row.step)) ? row.step : 'screening') as Session['stage'],
    plan: (p.plan as string[]) ?? undefined, current: Number(p.current ?? 0), skipped: (p.skipped as string[]) ?? [], reviewed: (p.reviewed as string[]) ?? [],
    screens: (p.screens as Session['screens']) ?? {}, cue: (p.cue as number | null) ?? null, cohort: (p.cohort as string) ?? 'overall_public_seed',
    athlete: (p.athlete as string) ?? '', heightText: (p.heightText as string) ?? '', startedAt: (p.startedAt as string) ?? new Date().toISOString(),
    consent: !!c.consent, readiness: (c.readiness as Session['readiness']) ?? undefined, gate: (c.gate as Session['gate']) ?? null,
    attempts, results,
  };
}

/** Link a saved video to its attempt (proven_attempt_recordings). */
export async function linkRecording(sessionId: string, attemptId: string, videoId: string, fileName: string) {
  if (!sb || !state.coach) return;
  await sb.from('proven_attempt_recordings').insert({ attempt_id: attemptId, session_id: sessionId, video_id: videoId, device_key: 'guided-recorder', role: 'primary', camera_angle: 'side', storage_path: fileName });
}
