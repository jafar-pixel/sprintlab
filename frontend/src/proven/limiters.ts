// Limiter rules, copied from the PROVEN database (Coaches Dashboard project,
// table public.metric_rule) on 2026-12-02. Kept in the app so the field kit
// works offline; re-sync from the table when rules change.
// Only rules the video measures today are applied; the rest are listed for
// when their measurement exists (decel, asymmetry).

export interface LimiterRule {
  id: string;
  phase: 'first_movement' | 'step_1' | 'max_velocity' | 'deceleration';
  metric: 'torso_angle' | 'shin_angle' | 'stride_length_m' | 'contact_time_ms' | 'step_frequency' | 'asymmetry_score';
  op: '>' | '<';
  threshold: number;
  description: string;
}

export const LIMITER_RULES: LimiterRule[] = [
  { id: '7fec9b7e-46be-4b9b-b35a-93e9e5c0aa9c', phase: 'first_movement', metric: 'torso_angle', op: '>', threshold: 55, description: 'Trunk too upright during the drive phase — hips rose before the push finished.' },
  { id: '4b52c51a-c3ff-403f-aaec-00cd91339b24', phase: 'step_1', metric: 'stride_length_m', op: '<', threshold: 0.9, description: 'First step covers too little ground.' },
  { id: 'd4aaec4e-c3aa-4f2f-b3f5-0b8bd977e61c', phase: 'first_movement', metric: 'shin_angle', op: '>', threshold: 55, description: 'Shin too vertical at push-off — athlete is standing up instead of driving forward.' },
  { id: '570162a5-f92e-4a75-aa7d-b2e029c99253', phase: 'max_velocity', metric: 'contact_time_ms', op: '>', threshold: 110, description: 'Long ground contact at top speed — foot landing ahead of center of mass.' },
  { id: 'c8c0aa39-b3ea-4392-9764-067a2cabb228', phase: 'max_velocity', metric: 'torso_angle', op: '<', threshold: 78, description: 'Trunk collapsing at max speed — posture dropping under fatigue.' },
  { id: '5d16131e-44b0-4713-ad32-6f7bb9c1d5bb', phase: 'deceleration', metric: 'contact_time_ms', op: '>', threshold: 250, description: 'Slow, heavy ground contact on landing.' },
  { id: 'b1429ca1-8220-4507-9097-e6db927e7aa4', phase: 'max_velocity', metric: 'step_frequency', op: '<', threshold: 4, description: 'Step frequency falling below target at speed.' },
  { id: 'ac449581-85b3-4dec-a851-3e026d1d12d9', phase: 'max_velocity', metric: 'asymmetry_score', op: '>', threshold: 0.15, description: 'Left/right imbalance beyond tolerance.' },
];

export interface LimiterResult {
  ruleId: string;
  label: string;
  value: string;
  rule: string; // e.g. "> 55°"
  hit: boolean;
  description: string;
  /** How the video value relates to the rule's phase. */
  measuredAt: string;
}

const fmt = (metric: LimiterRule['metric'], v: number) =>
  metric === 'torso_angle' || metric === 'shin_angle' ? `${v.toFixed(0)}°`
  : metric === 'stride_length_m' ? `${v.toFixed(2)} m`
  : metric === 'contact_time_ms' ? `${v.toFixed(0)} ms`
  : metric === 'step_frequency' ? `${v.toFixed(2)} Hz`
  : v.toFixed(2);

const LABEL: Record<LimiterRule['metric'], string> = {
  torso_angle: 'Torso angle',
  shin_angle: 'Shin angle',
  stride_length_m: 'First step length',
  contact_time_ms: 'Contact time',
  step_frequency: 'Step frequency',
  asymmetry_score: 'Asymmetry',
};

/** Values the video measured, keyed by the rule phase + metric they answer. */
export interface MeasuredForLimiters {
  firstTouchdownTorso?: number | null;
  firstTouchdownShin?: number | null;
  firstStepLength?: number | null;
  zoneContactMs?: number | null;
  zoneTorso?: number | null;
  zoneStepFreq?: number | null;
}

export function applyLimiters(mode: 'static' | 'flying', m: MeasuredForLimiters): LimiterResult[] {
  const out: LimiterResult[] = [];
  const check = (rule: LimiterRule, v: number | null | undefined, measuredAt: string) => {
    if (v == null || !Number.isFinite(v)) return;
    const hit = rule.op === '>' ? v > rule.threshold : v < rule.threshold;
    out.push({
      ruleId: rule.id,
      label: LABEL[rule.metric],
      value: fmt(rule.metric, v),
      rule: `${rule.op} ${fmt(rule.metric, rule.threshold)}`,
      hit,
      description: rule.description,
      measuredAt,
    });
  };
  for (const r of LIMITER_RULES) {
    if (mode === 'static') {
      if (r.phase === 'first_movement' && r.metric === 'torso_angle') check(r, m.firstTouchdownTorso, 'at first touchdown');
      if (r.phase === 'first_movement' && r.metric === 'shin_angle') check(r, m.firstTouchdownShin, 'at first touchdown');
      if (r.phase === 'step_1' && r.metric === 'stride_length_m') check(r, m.firstStepLength, 'step 1');
    } else {
      if (r.phase === 'max_velocity' && r.metric === 'contact_time_ms') check(r, m.zoneContactMs, 'average in the fly zone');
      if (r.phase === 'max_velocity' && r.metric === 'torso_angle') check(r, m.zoneTorso, 'average in the fly zone');
      if (r.phase === 'max_velocity' && r.metric === 'step_frequency') check(r, m.zoneStepFreq, 'average in the fly zone');
    }
  }
  return out;
}
