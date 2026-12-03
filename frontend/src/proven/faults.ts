// Limiter rule → coaching tag → fault → muscles, from the PROVEN database
// (Coaches Dashboard: metric_rule, coaching_tag, proven_fault_muscles).
// Snapshot 2026-12-03; the Bio-diagnostic map uses the same table.

export type LimiterKind = 'strength_power' | 'coordination' | 'asymmetry' | 'rhythm';

export const RULE_TAG: Record<string, string> = {
  '7fec9b7e-46be-4b9b-b35a-93e9e5c0aa9c': 'hips_rise_early',
  '4b52c51a-c3ff-403f-aaec-00cd91339b24': 'short_first_step',
  'd4aaec4e-c3aa-4f2f-b3f5-0b8bd977e61c': 'shin_angle_vertical',
  '570162a5-f92e-4a75-aa7d-b2e029c99253': 'overstride',
  'c8c0aa39-b3ea-4392-9764-067a2cabb228': 'posture_drop',
  '5d16131e-44b0-4713-ad32-6f7bb9c1d5bb': 'heavy_landing',
  'b1429ca1-8220-4507-9097-e6db927e7aa4': 'cadence_drop',
  'ac449581-85b3-4dec-a851-3e026d1d12d9': 'asymmetry',
};

export const TAG_FAULT: Record<string, string> = {
  hips_rise_early: 'popping_up', short_first_step: 'popping_up', shin_angle_vertical: 'popping_up',
  overstride: 'overstride', posture_drop: 'trunk_control', heavy_landing: 'long_contact',
  cadence_drop: 'low_knee_drive', asymmetry: 'left_right',
};

/** role: 1 primary, 2 secondary, 3 stabilizer */
export const FAULTS: Record<string, { name: string; limiter: LimiterKind; muscles: [string, 1 | 2 | 3][] }> = {
  popping_up: { name: 'Popping up in acceleration', limiter: 'strength_power', muscles: [['gluteus_maximus', 1], ['vastus_lateralis', 1], ['vastus_medialis', 1], ['gastrocnemius', 2], ['soleus', 2]] },
  long_contact: { name: 'Long ground contact, low reactivity', limiter: 'strength_power', muscles: [['gastrocnemius', 1], ['soleus', 1], ['extensor_digitorum_longus', 2], ['gluteus_maximus', 3]] },
  overstride: { name: 'Overstriding, foot lands ahead of the hip', limiter: 'coordination', muscles: [['biceps_femoris', 1], ['gluteus_maximus', 1], ['semitendinosus', 1], ['rectus_femoris', 2], ['rectus_abdominis', 3]] },
  trunk_control: { name: 'Trunk control, lean or collapse at speed', limiter: 'coordination', muscles: [['external_obliques', 1], ['rectus_abdominis', 1], ['thoracolumbar_fascia', 1], ['gluteus_maximus', 2]] },
  low_knee_drive: { name: 'Low knee drive, slow switch', limiter: 'coordination', muscles: [['rectus_femoris', 1], ['sartorius', 1], ['tensor_fasciae_latae', 1], ['adductor_longus_pectineus', 2], ['rectus_abdominis', 3]] },
  left_right: { name: 'Left–right difference', limiter: 'asymmetry', muscles: [['adductor_longus_pectineus', 1], ['gluteus_medius', 1], ['tensor_fasciae_latae', 1], ['external_obliques', 2]] },
};

export interface Finding { fault: string; hit: boolean; test: string; testName: string; evidence: Record<string, unknown> }

/** Every limiter check in one test's report, as a fault that was hit or passed. */
export function findingsOf(testId: string, testName: string, report: { limiters?: { ruleId: string; hit: boolean; label: string; value: string; rule: string }[]; data?: Record<string, number | null> }): Finding[] {
  const out: Finding[] = [];
  for (const l of report.limiters ?? []) {
    const fault = TAG_FAULT[RULE_TAG[l.ruleId]];
    if (fault) out.push({ fault, hit: l.hit, test: testId, testName, evidence: { ruleId: l.ruleId, tag: RULE_TAG[l.ruleId], label: l.label, value: l.value, rule: l.rule } });
  }
  const d = report.data ?? {};
  const ct = testId === 'drop12' ? d.contactMs : testId === 'hops' ? d.avgContactMs : null;
  if (ct != null) {
    out.push({ fault: 'long_contact', hit: ct > 250, test: testId, testName, evidence: { ruleId: '5d16131e-44b0-4713-ad32-6f7bb9c1d5bb', tag: 'heavy_landing', label: 'Contact time', value: `${Math.round(ct)} ms`, rule: '> 250 ms' } });
  }
  return out;
}

/** Weak = primary or secondary muscle of a fault that was hit. */
export function weakMuscles(findings: Finding[]): string[] {
  const s = new Set<string>();
  for (const f of findings) if (f.hit) for (const [m, r] of FAULTS[f.fault]?.muscles ?? []) if (r <= 2) s.add(m);
  return [...s];
}
