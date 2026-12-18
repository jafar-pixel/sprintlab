import { describe, expect, it } from 'vitest';
import { drillKey, pickSession, setsOf, weekOf } from '../training';
import type { Program } from '../training';

const P: Program = {
  id: 'p', athlete_id: 'a', start_date: '2026-11-13', weeks: 4, status: 'active', focus: null,
  plan: { weeks: [1, 2, 3, 4].map((w) => ({ week: w, sessions: [
    ...(w === 1 ? [{ key: 'ASSESS', day: 'Assessment appointment', kind: 'assessment', title: 'Baseline', blocks: [] }] : []),
    { key: 'T0', day: 'Saturday', kind: 'training', title: `W${w} Sat`, blocks: [{ name: 'Wall drives', dose: '3×6 each leg' }] },
    { key: 'T1', day: 'Sunday', kind: 'training', title: `W${w} Sun`, blocks: [{ name: 'Flying 10', dose: '3×1' }] },
  ] })) },
};
const d = (s: string) => { const [y, m, dd] = s.split('-').map(Number); return new Date(y, m - 1, dd, 10); };

describe("today's training", () => {
  it('counts program weeks from the start date', () => {
    expect(weekOf('2026-11-13', 4, d('2026-11-13'))).toBe(1);
    expect(weekOf('2026-11-13', 4, d('2026-11-20'))).toBe(2);
    expect(weekOf('2026-11-13', 4, d('2027-02-01'))).toBe(4);
    expect(weekOf('2026-11-13', 4, d('2026-11-01'))).toBe(1);
  });
  it("picks today's session on a training day", () => {
    const p = pickSession(P, [], d('2026-11-28')); // Saturday, week 3
    expect(p?.isToday).toBe(true);
    expect(p?.session.title).toBe('W3 Sat');
  });
  it('otherwise picks the next session not yet logged', () => {
    const logs = [{ week: 3, session_key: 'T0', rpe: 6, notes: null, completed_at: '2026-11-28T18:00:00Z' }];
    const p = pickSession(P, logs, d('2026-12-01')); // Tuesday, week 3
    expect(p?.isToday).toBe(false);
    expect(p?.session.title).toBe('W3 Sun');
  });
  it('reads sets from the dose', () => {
    expect(setsOf('3×6 each leg')).toBe(3);
    expect(setsOf('4x1, walk back')).toBe(4);
    expect(setsOf('10 min')).toBe(1);
    expect(drillKey('Wall drives (single exchange)')).toBe('plan_wall_drives_single_exchange');
  });
});

describe('sessions with no drills', () => {
  it('are skipped', () => {
    const p = { ...P, plan: { weeks: P.plan.weeks!.map((w) => ({ ...w, sessions: w.sessions.map((s) => s.key === 'T1' ? { ...s, blocks: [] } : s) })) } };
    const logs = [{ week: 3, session_key: 'T0', rpe: 6, notes: null, completed_at: '2026-11-28T18:00:00Z' }];
    expect(pickSession(p as never, logs, d('2026-12-01'))?.session.title).toBe('W4 Sat');
  });
});
