import { describe, expect, it } from 'vitest';
import { coverage, crossingTime, fortyMetrics, splits, TRIGGER } from '../gates';

describe('camera gates', () => {
  it('coverage counts rows that changed from the empty lane', () => {
    const base = new Float32Array(10).fill(100);
    const rows = new Float32Array(10).fill(100);
    rows.fill(30, 0, 4);
    expect(coverage(rows, base)).toBeCloseTo(0.4);
  });

  it('crossing time is interpolated between frames', () => {
    // 200 fps: coverage 0.1 then 0.5 → threshold reached halfway
    const t = crossingTime(1.0, 0.1, 1.005, 0.5);
    expect(t).toBeCloseTo(1.0 + 0.005 * ((TRIGGER - 0.1) / 0.4), 6);
  });

  it('splits and the 40 report', () => {
    const run = { source: 'gates' as const, times: { 10: 5.0, 20: 6.2, 30: 7.25, 40: 8.3 }, fps: {}, at: '' };
    expect(splits(run).map((x) => +x.s.toFixed(2))).toEqual([1.2, 1.05, 1.05]);
    const { metrics, data } = fortyMetrics(1.85, run);
    expect(data.forty).toBeCloseTo(1.85 + 3.3, 3);
    expect(data.fly20).toBeCloseTo(2.25, 3);
    expect(metrics.find((m) => m.label === 'Fastest segment')?.value).toBe('20–30 yd');
  });
});
