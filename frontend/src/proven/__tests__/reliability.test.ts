import { describe, expect, it } from 'vitest';
import { computeReliability } from '../reliability';
import { verdictOf } from '../../athlete/Reassess';
import type { Trend } from '../../athlete/Reassess';

const row = (session: string, athlete: string, value: number, valid = true) => ({
  session_id: session, athlete_id: athlete, exercise_key: 'start10', metric: 'gate_total', value, unit: 's', source: 'timing_gate', attempt: { is_valid: valid },
});

describe('measurement error from repeated attempts', () => {
  it('pools within-session SD across athletes; invalid attempts and non-attempt rows are ignored', () => {
    const rows = [row('s1', 'a', 5.0), row('s1', 'a', 5.1), row('s2', 'b', 4.8), row('s2', 'b', 4.9), row('s2', 'b', 9.9, false),
      { ...row('s3', 'c', 6), attempt: null }];
    const [r] = computeReliability(rows);
    expect(r.metric_id).toBe('forty_yd');
    expect(r.n_athletes).toBe(2);
    expect(r.te).toBeCloseTo(0.0707, 3); // SD of each pair = 0.0707
    expect(r.mdc95).toBeCloseTo(0.0707 * 1.96 * Math.SQRT2, 3);
  });
  it('needs at least two attempts in a session', () => {
    expect(computeReliability([row('s1', 'a', 5.0)])).toEqual([]);
  });
});

describe('reassessment verdict', () => {
  const t = (base: number, now: number, lowerIsBetter = true) => ({
    key: 'start10.gate_total', q: { lowerIsBetter } as never, points: [{ at: 'a', value: base }, { at: 'b', value: now }], base, now,
    changePct: (100 * (now - base)) / base, better: lowerIsBetter ? now < base : now > base, validated: false,
  }) as Trend;
  it('calls a change inside MDC95 stalling, outside it improving or regressing', () => {
    expect(verdictOf(t(5.0, 4.95), 0.2)).toEqual({ v: 'stalling', real: true });
    expect(verdictOf(t(5.0, 4.7), 0.2)).toEqual({ v: 'improving', real: true });
    expect(verdictOf(t(5.0, 5.3), 0.2)).toEqual({ v: 'regressing', real: true });
  });
  it('falls back to the 2% rule without an error estimate', () => {
    expect(verdictOf(t(5.0, 4.95), undefined)).toEqual({ v: 'stalling', real: false });
    expect(verdictOf(t(5.0, 4.8), undefined)).toEqual({ v: 'improving', real: false });
  });
});
