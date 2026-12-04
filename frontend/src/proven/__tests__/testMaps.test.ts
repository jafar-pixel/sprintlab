import { describe, expect, it } from 'vitest';
import { limiterGroups, liveFocus } from '../testMaps';

describe('live muscle-map bars and tiles', () => {
  it('scores a vertical jump from its own numbers', () => {
    const b = liveFocus('cmj', { heightCm: 85.2, concentricMs: 300, eccentricMs: 700, depthCm: 22 });
    expect(b.map((x) => x.label)).toEqual(['Power production', 'Vertical force', 'Stretch-shortening cycle']);
    expect(b[0].value).toBe(1);                 // 85 cm is off the chart
    expect(b[1].value).toBeGreaterThan(0.4);
    expect(b[0].detail).toContain('85.2 cm');
  });
  it('reads 40 yd splits from the gates', () => {
    const b = liveFocus('start10', { gate_split0_10: 1.7, gate_split10_20: 1.1, gate_split20_30: 1.0, gate_split30_40: 1.05 });
    expect(b).toHaveLength(4);
    expect(b[3].detail).toContain('lost');
    expect(b[0].value).toBeGreaterThan(b[3].value - 1); // all present and in range
    b.forEach((x) => { expect(x.value).toBeGreaterThan(0); expect(x.value).toBeLessThanOrEqual(1); });
  });
  it('turns limiters into muscle groups', () => {
    const g = limiterGroups(['long_contact', 'trunk_control']);
    expect(g.has('Calves')).toBe(true);
    expect(g.has('Core')).toBe(true);
  });
  it('shows nothing live without data', () => {
    expect(liveFocus('cmj', {})).toEqual([]);
  });
});
