import { describe, it, expect } from 'vitest';
import { buildPlan, loadOf, progress } from '../Prescribe';

describe('Prescribe → 4-week plan', () => {
  it('progresses a drill each week and backs off in week 4', () => {
    expect(progress('3×20 m', 1)).toBe('3×20 m');
    expect(progress('3×20 m', 3)).toBe('5×20 m');
    expect(progress('3×20 m', 4)).toBe('2×20 m');
    expect(progress('Bodyweight only', 2)).toBe('Bodyweight only');
  });
  it('builds Foundation → Develop → Integrate → Validate with a retest at the end', () => {
    const w = buildPlan([{ name: 'Wall drill', dose: '3×10', why: 'posture' }, { name: 'Sled', dose: '4×15 yd', why: 'force' }], [{ name: 'Flying 20s', dose: '3 × 20 yd fly', why: 'top speed' }]);
    expect(w.map((x) => x.theme?.split(' ')[0])).toEqual(['Foundation', 'Develop', 'Integrate', 'Validate']);
    expect(w[3].sessions.some((s) => s.kind === 'assessment')).toBe(true);
    expect(w[0].sessions[0].blocks.some((b) => b.name === 'Wall drill')).toBe(true);
    const loads = w.map(loadOf);
    expect(loads[2]).toBeGreaterThan(loads[0]);
    expect(loads[3]).toBeLessThan(loads[2]);
  });
});
