import { describe, expect, it } from 'vitest';
import { WEEKS, buildSession, levelOf, pickDrills, type Kind, type Level } from '../selfGuided';

const LEVELS: Level[] = ['foundation', 'developing', 'performance'];
const KINDS: Kind[] = ['strength', 'plyo'];

describe('self-guided programs', () => {
  it('finds a library drill for every slot, at every level', () => {
    for (const k of KINDS) for (const l of LEVELS) for (const d of ['A', 'B'] as const) {
      // the youngest have no carry (every carry in the library is loaded)
      const n = k === 'strength' ? (l === 'foundation' && d === 'B' ? 4 : 5) : 4;
      expect(pickDrills(k, d, l).length, `${k} ${l} ${d}`).toBe(n);
    }
  });
  it('keeps barbells and shock jumps away from the youngest athletes', () => {
    for (const k of KINDS) for (const d of ['A', 'B'] as const) {
      for (const x of pickDrills(k, d, 'foundation')) expect(x.drill.name).not.toMatch(/barbell|trap bar|back squat|depth|drop jump|bench|rows/i);
    }
  });
  it('picks drills that train the athlete’s limiters first', () => {
    const plain = pickDrills('strength', 'B', 'performance').map((x) => x.drill.name);
    const adductors = pickDrills('strength', 'B', 'performance', ['adductors']).map((x) => x.drill.name);
    expect(adductors).toContain('Copenhagen Plank');
    expect(plain.length).toBe(adductors.length);
  });
  it('keeps barbell lifts out of self-guided work below Performance', () => {
    for (const d of ['A', 'B'] as const) for (const x of pickDrills('strength', d, 'developing')) expect(x.drill.name).not.toMatch(/barbell|back squat|bench/i);
  });
  it('progresses the dose over the weeks and backs off in the last week', () => {
    const w = (n: number) => buildSession('strength', 'developing', n, 'A').exercises[0];
    expect(w(1).dose).toBe('3 × 8');
    expect(w(3).dose).toBe('4 × 6');
    const p = (n: number) => buildSession('plyo', 'performance', n, 'A').exercises[0];
    expect(p(3).sets * p(3).target).toBeGreaterThan(p(1).sets * p(1).target);
    expect(p(WEEKS).sets * p(WEEKS).target).toBeLessThan(p(3).sets * p(3).target);
  });
  it('sets the level from age', () => {
    expect(levelOf(9)).toBe('foundation');
    expect(levelOf(12)).toBe('developing');
    expect(levelOf(17)).toBe('performance');
  });
});
