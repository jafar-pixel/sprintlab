import { describe, expect, it } from 'vitest';
import { benchFor, betterOf, cohortFor, place } from '../benchmarks';
import type { Band } from '../benchmarks';

const forty: Band = { p10: 4.4, p25: 4.5, p50: 4.6, p75: 4.7, p90: 4.8, lowerIsBetter: true, source: 'combine', n: 500, label: 'NFL CB' };
const vert: Band = { p10: 30, p25: 33, p50: 36, p75: 39, p90: 42, lowerIsBetter: false, source: 'combine', n: 500, label: 'NFL CB' };

describe('benchmarks', () => {
  it('places a time inside the band, lower is better', () => {
    expect(place(forty, 4.6).beats).toBeCloseTo(50);
    expect(place(forty, 4.45).beats).toBeGreaterThan(75);
    expect(place(forty, 5.2).beats).toBeLessThan(10);
  });
  it('places a jump, higher is better', () => {
    expect(place(vert, 39).beats).toBeCloseTo(75);
    expect(place(vert, 20).beats).toBeLessThan(10);
  });
  it('maps tests to bands for the athlete cohort', () => {
    const cache = { sprint: {}, nfl: { forty_yard_dash: { CB: forty }, vertical_jump_in: { CB: vert } } } as never;
    const rows = benchFor(cache, 'start10', { gate_total: 4.6 }, 'football_DB');
    expect(rows).toHaveLength(1);
    expect(rows[0].what).toBe('40 yd');
    expect(benchFor(cache, 'cmj', { heightCm: 36 * 2.54 }, 'football_DB')[0].beats).toBeCloseTo(50);
    expect(benchFor(cache, 'cmj', { heightCm: 90 }, 'overall_public_seed')).toHaveLength(0);
  });
  it('knows which way is better', () => {
    expect(betterOf('gate_total')).toBe('lower');
    expect(betterOf('heightCm')).toBe('higher');
    expect(typeof cohortFor('football', 'WR')).toBe('string');
  });
});
