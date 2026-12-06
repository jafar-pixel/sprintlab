// Analyze: every finding gets likely causes (ranked, %), an impact and a confidence,
// and waits for the coach's decision: Confirm · Change cause · Reject.
// Stored in proven_limiter_findings.evidence (no new tables); coach_confirmed = the decision.

import { sb } from './cloud';
import { FAULTS } from './faults';

export interface Cause { key: string; label: string; pct: number }
export type Decision = 'pending' | 'confirmed' | 'rejected';
export type Impact = 'High' | 'Medium' | 'Low';

/** Coaching causes behind each fault, with starting weights (adjusted by the measurements). */
const CAUSES: Record<string, [string, string, number][]> = {
  popping_up: [['upright', 'Early upright posture', 45], ['h_force', 'Limited horizontal force', 30], ['steps', 'Step length / frequency', 15], ['front', 'Front-side mechanics', 10]],
  long_contact: [['stiffness', 'Low ankle stiffness', 40], ['landing', 'Heavy / flat-footed landing', 25], ['calf', 'Calf & Achilles strength', 25], ['timing', 'Timing / rhythm', 10]],
  overstride: [['reach', 'Reaching with the foot', 40], ['pullback', 'Weak hamstring pull-back', 30], ['posture', 'Leaning back / posture', 20], ['speed', 'Trying to over-lengthen stride', 10]],
  trunk_control: [['core', 'Core anti-rotation strength', 40], ['arms', 'Arm action crossing the body', 25], ['hips', 'Hip mobility / control', 20], ['fatigue', 'Fatigue late in the rep', 15]],
  low_knee_drive: [['flexors', 'Hip flexor strength', 35], ['habit', 'Front-side mechanics habit', 30], ['mobility', 'Hip / hamstring mobility', 20], ['fatigue', 'Fatigue', 15]],
  left_right: [['strength', 'Strength difference between legs', 40], ['injury', 'Old injury / protecting a side', 25], ['mobility', 'Mobility difference', 20], ['habit', 'Technique habit', 15]],
  backside_recovery: [['recovery', 'Slow heel recovery', 40], ['flexors', 'Hip flexor speed', 30], ['posture', 'Pelvic tilt / posture', 30]],
  arm_swing: [['range', 'Short / tight arm swing', 45], ['shoulder', 'Shoulder mobility', 30], ['timing', 'Arm–leg timing', 25]],
  rhythm_break: [['coord', 'Coordination / rhythm', 45], ['fatigue', 'Fatigue', 30], ['strength', 'Strength endurance', 25]],
};
const IMPACT: Record<string, Impact> = {
  popping_up: 'High', long_contact: 'High', overstride: 'High', left_right: 'Medium', trunk_control: 'Medium',
  low_knee_drive: 'Medium', backside_recovery: 'Medium', arm_swing: 'Low', rhythm_break: 'Low',
};

/** Ranked causes for a fault, nudged by what was measured (angles, contacts, step data). */
export function rankCauses(fault: string, d: Record<string, number | null | undefined> = {}): Cause[] {
  const base = (CAUSES[fault] ?? [['other', 'Needs the coach’s eye', 100]]).map(([key, label, w]) => ({ key, label, w }));
  const bump = (key: string, by: number) => { const c = base.find((x) => x.key === key); if (c) c.w *= by; };
  if (fault === 'popping_up') {
    if ((d.firstTorsoAngle ?? 0) > 55 || (d.zoneTorso ?? 0) > 30) bump('upright', 1.4);
    if (d.firstStepLength != null && d.firstStepLength < 0.9) bump('steps', 1.6);
    if (d.firstContact != null && d.firstContact > 0.2) bump('h_force', 1.4);
  }
  if (fault === 'long_contact') {
    const ct = d.contactMs ?? d.avgContactMs;
    if (ct != null && ct > 300) bump('stiffness', 1.3);
    if ((d.rsi ?? d.bestRsi ?? 9) < 1.2) bump('calf', 1.3);
  }
  if (fault === 'overstride' && (d.avgStepLength ?? 0) > 2.3) bump('speed', 1.8);
  const sum = base.reduce((n, c) => n + c.w, 0);
  const out = base.map((c) => ({ key: c.key, label: c.label, pct: Math.round((100 * c.w) / sum) })).sort((a, b) => b.pct - a.pct);
  const drift = 100 - out.reduce((n, c) => n + c.pct, 0);
  if (out.length) out[0].pct += drift;
  return out;
}

/** How sure the finding is: video vs gates, calibration, frame rate. */
export function confidenceOf(d: Record<string, number | null | undefined> = {}, ev: Record<string, unknown> = {}): number {
  let c = 0.82;
  if (String(ev.ruleId ?? '').length && String(ev.label ?? '').match(/gate/i)) c += 0.08;
  if (d.fps != null && d.fps < 60) c -= 0.12;
  if (d.angleSourceSports2D === 1) c += 0.04;
  return Math.max(0.4, Math.min(0.97, +c.toFixed(2)));
}

export function analyseFinding(fault: string, data: Record<string, number | null | undefined> = {}, ev: Record<string, unknown> = {}) {
  return { causes: rankCauses(fault, data), impact: IMPACT[fault] ?? 'Medium', confidence: confidenceOf(data, ev), decision: 'pending' as Decision };
}

// ── the coach's review ─────────────────────────────────────────────────────
export interface ReviewFinding {
  id: string; sessionId: string; sessionDate: string; fault: string; name: string; limiter: string;
  test: string; testName: string; label: string; value: string; rule: string;
  causes: Cause[]; cause: string | null; impact: Impact; confidence: number; decision: Decision; note: string | null;
  evidence: Record<string, unknown>;
}

export async function loadFindings(athleteId: string, sessions = 2): Promise<ReviewFinding[]> {
  if (!sb) return [];
  const { data: ss } = await sb.from('proven_assessment_sessions').select('id, session_date, created_at').eq('athlete_id', athleteId).order('created_at', { ascending: false }).limit(sessions);
  if (!ss?.length) return [];
  const { data, error } = await sb.from('proven_limiter_findings').select('id, session_id, limiter, fault_key, evidence, coach_confirmed, coach_note, created_at').in('session_id', ss.map((s) => s.id));
  if (error) throw new Error(error.message);
  return (data ?? []).map((r) => {
    const ev = (r.evidence ?? {}) as Record<string, unknown>;
    const s = ss.find((x) => x.id === r.session_id)!;
    const a = ev.causes ? null : analyseFinding(r.fault_key, (ev.data ?? {}) as never, ev);
    const decision = (ev.decision as Decision) ?? (r.coach_confirmed ? 'confirmed' : 'pending');
    return {
      id: r.id, sessionId: r.session_id, sessionDate: String(s.session_date ?? s.created_at).slice(0, 10), fault: r.fault_key,
      name: FAULTS[r.fault_key]?.name ?? (ev.testName && ev.label ? `${ev.testName}: ${ev.label}` : r.fault_key), limiter: r.limiter,
      test: String(ev.test ?? ''), testName: String(ev.testName ?? ''), label: String(ev.label ?? ''), value: String(ev.value ?? ''), rule: String(ev.rule ?? ''),
      causes: (ev.causes as Cause[]) ?? a!.causes, cause: (ev.cause as string) ?? null,
      impact: (ev.impact as Impact) ?? a!.impact, confidence: Number(ev.confidence ?? a!.confidence), decision, note: r.coach_note, evidence: ev,
    };
  }).sort((a, b) => (a.decision === 'pending' ? 0 : 1) - (b.decision === 'pending' ? 0 : 1) || ['High', 'Medium', 'Low'].indexOf(a.impact) - ['High', 'Medium', 'Low'].indexOf(b.impact));
}

export async function decide(f: ReviewFinding, decision: Exclude<Decision, 'pending'>, cause: string | null, note?: string): Promise<void> {
  if (!sb) return;
  const evidence = { ...f.evidence, causes: f.causes, impact: f.impact, confidence: f.confidence, decision, cause: cause ?? f.causes[0]?.key ?? null, decided_at: new Date().toISOString() };
  const { error } = await sb.from('proven_limiter_findings').update({ coach_confirmed: decision === 'confirmed', evidence, ...(note !== undefined ? { coach_note: note } : {}) }).eq('id', f.id);
  if (error) throw new Error(error.message);
}
