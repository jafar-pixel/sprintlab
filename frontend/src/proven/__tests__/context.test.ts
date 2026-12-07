// The gate, checked against the card rules sheet for every flow state.
import { describe, expect, it } from 'vitest';
import { may } from '../context';
import type { AthleteContext, Flow } from '../context';

const ctx = (flow: Flow, over: Partial<AthleteContext> = {}): AthleteContext => ({
  athlete: { id: 'a', name: 'Liz Loving', first_name: 'Liz', sex: 'female', age: 16, stage: 'S3', sport: 'Track', position: '400m', level: null },
  profile_gaps: [], body: null, art: 'female', readiness: null, flow, open_session: null, assessment: null, assessments_closed: 0,
  findings: [], drills: [], program: null,
  allowed: { result_maps: [], findings: false, training_guides: false, workout_cards: false, reassess_compare: false },
  ...over,
});
const confirmed = { id: 'f', limiter: 'coordination', fault_key: 'overstride', decision: 'confirmed' as const, primary: true, cause: null, label: null, test: 'fly20', value: null, confidence: 0.8, note: null, muscles: [] };

describe('card rules by flow step', () => {
  it('not assessed: nothing but the clip itself', () => {
    const c = ctx('not_assessed');
    for (const out of [{ kind: 'result_map', test: 'start10' }, { kind: 'findings' }, { kind: 'training_guide' }, { kind: 'workout_card' }, { kind: 'reassess_compare' }] as const)
      expect(may(c, out).ok).toBe(false);
  });
  it('a clip that matches no test gets no card (the shoulder-screen case)', () => {
    expect(may(ctx('not_assessed'), { kind: 'clip_card', matchedTest: null })).toEqual({ ok: false, why: expect.stringContaining('does not match') });
    expect(may(ctx('not_assessed'), { kind: 'clip_card', matchedTest: 'start10' }).ok).toBe(true);
  });
  it('assessed, not reviewed: result maps and findings, no training guides', () => {
    const c = ctx('needs_review', { allowed: { result_maps: ['start10'], findings: true, training_guides: false, workout_cards: false, reassess_compare: false } });
    expect(may(c, { kind: 'result_map', test: 'start10' }).ok).toBe(true);
    expect(may(c, { kind: 'result_map', test: 'cmj' }).ok).toBe(false); // not tested
    expect(may(c, { kind: 'findings' }).ok).toBe(true);
    expect(may(c, { kind: 'training_guide' })).toEqual({ ok: false, why: 'Confirm the findings first.' });
  });
  it('reviewed: guides only for faults the coach confirmed', () => {
    const c = ctx('reviewed', { findings: [confirmed], allowed: { result_maps: ['fly20'], findings: true, training_guides: true, workout_cards: false, reassess_compare: false } });
    expect(may(c, { kind: 'training_guide', fault: 'overstride' }).ok).toBe(true);
    expect(may(c, { kind: 'training_guide', fault: 'popping_up' }).ok).toBe(false);
    expect(may(c, { kind: 'workout_card' }).ok).toBe(false);
  });
  it('in training with a retest: workout cards and before/after', () => {
    const c = ctx('in_training', { assessments_closed: 2, allowed: { result_maps: ['fly20'], findings: true, training_guides: true, workout_cards: true, reassess_compare: true } });
    expect(may(c, { kind: 'workout_card' }).ok).toBe(true);
    expect(may(c, { kind: 'reassess_compare' }).ok).toBe(true);
  });
  it('no athlete: nothing', () => {
    expect(may(null, { kind: 'findings' }).ok).toBe(false);
  });
});
