import { beforeEach, describe, expect, it } from 'vitest';
import { session } from '../session';
import { dose } from '../protocols';
import type { FlowReport } from '../analysis';

const r = (id: string, data: Record<string, number> = {}) => ({ testId: id, metrics: [], flags: [], limiters: [], steps: [], data }) as unknown as FlowReport;
/** Run every attempt the protocol asks for. */
const allAttempts = (id: string) => { const n = dose(id).target; for (let i = 0; i < n; i++) session.accept(id, r(id), null); };

describe('assessment session', () => {
  beforeEach(() => session.reset());

  it('runs the plan in battery order, then goes to review', () => {
    session.setAthlete('A');
    session.setHeight("5'10");
    const plan = session.get().plan;
    expect(plan.slice(0, 4)).toEqual(['cmj', 'broad', 'hops', 'drop12']);
    session.begin();
    expect(session.get().stage).toBe('screening');
    session.toTesting();
    expect(session.get().stage).toBe('testing');
    session.accept(plan[0], r(plan[0]), 'a.mp4');
    // the station holds for its attempts, with a rest
    expect(session.get().current).toBe(0);
    expect(session.get().restUntil).not.toBeNull();
    session.accept(plan[0], r(plan[0]), 'b.mp4');
    session.accept(plan[0], r(plan[0]), 'c.mp4');
    expect(session.get().current).toBe(1);
    expect(session.get().attempts[plan[0]]).toHaveLength(3);
    session.skip(plan[1]);
    expect(session.get().current).toBe(2);
    for (const id of plan.slice(2)) allAttempts(id);
    // skipped tests are listed in Review (with a way back), not forced
    expect(session.get().stage).toBe('review');
    expect(session.get().skipped).toEqual([plan[1]]);
  });

  it('keeps battery order when a test is added back', () => {
    const first = session.get().plan[0];
    session.togglePlan(first);
    expect(session.get().plan).not.toContain(first);
    session.togglePlan(first);
    expect(session.get().plan[0]).toBe(first);
  });

  it('keeps every attempt and picks the best valid one by the protocol rule', () => {
    session.toTesting();
    session.accept('cmj', r('cmj', { heightCm: 40 }), null);
    session.accept('cmj', r('cmj', { heightCm: 46 }), null);
    session.accept('cmj', r('cmj', { heightCm: 43 }), null);
    expect(session.get().results.cmj.report.data).toEqual({ heightCm: 46 });
    session.setValid('cmj', 2, false); // the 46 was a bad landing
    expect(session.get().results.cmj.report.data).toEqual({ heightCm: 43 });
    // 40 yd: lowest time wins
    session.accept('start10', r('start10', { gate_total: 5.1 }), null);
    session.accept('start10', r('start10', { gate_total: 4.95 }), null);
    expect(session.get().results.start10.report.data).toEqual({ gate_total: 4.95 });
  });

  it('records readiness, the gate and screen scores', () => {
    session.setReadiness({ sleep: 0, pain: 2 });
    session.setGate('modify');
    session.setScreen('scr_ohs', { scores: { stability: 0 } });
    session.setScreen('scr_ohs', { scores: { symmetry: 2 } });
    const s = session.get();
    expect(s.readiness.pain).toBe(2);
    expect(s.gate).toBe('modify');
    expect(s.screens.scr_ohs.scores).toEqual({ stability: 0, symmetry: 2 });
  });
});
