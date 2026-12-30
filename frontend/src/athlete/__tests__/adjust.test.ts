import { describe, expect, it } from 'vitest';
import { allowed, coachDays, NONE, programWeek } from '../train/adjust';

const g = (name: string, category: string) => ({ name, category });
describe('restrictions', () => {
  it('takes running, jumping and cutting out of the week', () => {
    const r = { ...NONE, noRun: true, noJump: true, noCut: true };
    expect(allowed(r, g('Flying 10', 'sprint_drill'))).toBe(false);
    expect(allowed(r, g('Falling Starts', 'acceleration_drill'))).toBe(false);
    expect(allowed(r, g('A-Skip', 'sprint_drill'))).toBe(false);
    expect(allowed(r, g('Pogo Hops', 'plyometric'))).toBe(false);
    expect(allowed(r, g('505 Turn', 'agility_drill'))).toBe(false);
    expect(allowed(r, g('Trap Bar Deadlift', 'strength'))).toBe(true);
  });
  it('keeps only seated and lying work when the feet take no weight', () => {
    const r = { ...NONE, noFootLoad: true };
    expect(allowed(r, g('Trap Bar Deadlift', 'strength'))).toBe(false);
    expect(allowed(r, g('Dead Bug (anti-extension)', 'strength'))).toBe(true);
  });
  it('changes nothing without restrictions', () => {
    expect(allowed(NONE, g('Flying 10', 'sprint_drill'))).toBe(true);
  });
});

describe('coach days', () => {
  const p = { id: 'p', athlete_id: 'a', start_date: '2026-12-28', weeks: 1, status: 'active', focus: [],
    plan: { weeks: [{ week: 1, sessions: [{ key: 'k', day: 'Wednesday', kind: 'training', title: 'Upper body · strength', blocks: [{ name: 'Bench press', dose: '4 × 4' }] }] }] } };
  it('finds the week a date falls in', () => {
    expect(programWeek(p, new Date(2026, 11, 30))).toBe(1);
    expect(programWeek(p, new Date(2027, 0, 4))).toBeNull();
    expect(programWeek(p, new Date(2026, 11, 27))).toBeNull();
  });
  it('puts the coach session on its day of the week', () => {
    const d = coachDays(p, new Date(2026, 11, 28));
    expect(Object.keys(d)).toEqual(['3']);
    expect(d[3].title).toBe('Upper body · strength');
    expect(coachDays(p, new Date(2027, 0, 4))).toEqual({});
  });
});
