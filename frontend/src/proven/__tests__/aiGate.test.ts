// The edge functions' shared gate (supabase/functions/_proven/gate.ts): nothing the AI writes reaches an athlete unchecked.
import { describe, expect, it } from 'vitest';
import { checkCards, may } from '../../../../supabase/functions/_proven/gate';
import type { Ctx } from '../../../../supabase/functions/_proven/gate';
import { FAULTS, MUSCLES } from '../../../../supabase/functions/proven-video/shared';

const all = new Set(Object.keys(MUSCLES));
const ctx = (flow: string, findings: Partial<Ctx['findings'][number]>[], drills: string[], sex: 'male' | 'female' = 'female'): Ctx => ({
  athlete: { id: 'a', name: 'T', first_name: 'T', sex, age: 16, stage: 'S3', sport: 'Track', position: null }, profile_gaps: [], art: sex, flow, assessment: null,
  findings: findings.map((f) => ({ id: 'f', limiter: 'coordination', fault_key: 'overstride', decision: 'confirmed', cause: null, label: null, test: null, value: null, muscles: [], ...f })),
  drills: drills.map((name) => ({ name, category: null, cue: null, for_faults: [], dose: null, mistakes: null, progression: null, regression: null, safety: null, coach_approved: true })),
  program: null,
  allowed: { result_maps: [], findings: true, training_guides: findings.some((f) => (f.decision ?? 'confirmed') === 'confirmed'), workout_cards: flow === 'in_training', reassess_compare: false },
});
const card = (o: Record<string, unknown> = {}) => ({ title: 'T', fault_key: 'overstride', drills: ['Wicket Runs'], target_muscles: ['biceps_femoris', 'deltoids'], support_muscles: [], ...o });

describe('AI card gate (edge functions)', () => {
  it('no athlete, or findings not confirmed: no cards', () => {
    expect(may(null, 'training_guide').ok).toBe(false);
    expect(may(ctx('needs_review', [{ decision: 'pending' }], []), 'training_guide').why).toBe('Confirm the findings first.');
    expect(may(ctx('reviewed', [{}], []), 'workout_card').ok).toBe(false);
  });
  it('keeps only confirmed faults with a library drill; muscles of the fault; map from the fault; art from sex', () => {
    const r = checkCards([card(), card({ fault_key: 'popping_up', title: 'P' }), card({ drills: ['Made Up Drill'], title: 'X' }), card({ fault_key: 'other', title: 'O' })],
      ctx('reviewed', [{}], ['Wicket Runs']), 'training_guide', FAULTS, all);
    expect(r.kept).toHaveLength(1);
    expect(r.dropped.map((d) => d.title)).toEqual(['P', 'X', 'O']);
    expect(r.kept[0].target_muscles).toEqual(['biceps_femoris']);
    expect([r.kept[0].map_key, r.kept[0].map_phase, r.kept[0].art]).toEqual(['sprint-40yd', 'Max velocity (20–30 yd)', 'female']);
  });
  it('a screen finding (bucket only) reaches the faults in its bucket; drill names normalised', () => {
    const r = checkCards([card({ fault_key: 'long_contact', drills: ['pogo'] })], ctx('reviewed', [{ fault_key: 'scr_sls:stability', limiter: 'strength_power' }], ['Pogo'], 'male'), 'training_guide', FAULTS, all);
    expect(r.kept[0].drills).toEqual(['Pogo']);
    expect(r.kept[0].art).toBe('male');
  });
});
