import { describe, it, expect } from 'vitest';
import { trendOf } from '../Reassess';
import { QUALITIES } from '../Overview';

describe('Reassess', () => {
  const accel = QUALITIES.find((q) => q.key === 'accel')!;
  it('validates a real improvement from baseline to current', () => {
    const t = trendOf(accel, [
      { exercise_key: 'start10', metric: 'gate_split0_10', value: 1.81, measured_at: '2026-09-01T10:00:00Z' },
      { exercise_key: 'start10', metric: 'gate_split0_10', value: 1.74, measured_at: '2026-10-01T10:00:00Z' },
      { exercise_key: 'start10', metric: 'gate_split0_10', value: 1.68, measured_at: '2026-11-01T10:00:00Z' },
    ])!;
    expect(t.points.length).toBe(3);
    expect(t.better).toBe(true);
    expect(t.validated).toBe(true);
  });
  it('does not validate from a single test or a tiny change', () => {
    expect(trendOf(accel, [{ exercise_key: 'start10', metric: 'gate_split0_10', value: 1.7, measured_at: '2026-11-01' }])!.validated).toBe(false);
    expect(trendOf(accel, [
      { exercise_key: 'start10', metric: 'gate_split0_10', value: 1.70, measured_at: '2026-10-01' },
      { exercise_key: 'start10', metric: 'gate_split0_10', value: 1.69, measured_at: '2026-11-01' },
    ])!.validated).toBe(false);
  });
});
