import { beforeEach, describe, expect, it } from 'vitest';
import { session } from '../session';
import type { FlowReport } from '../analysis';

const r = (id: string) => ({ testId: id, metrics: [], flags: [], limiters: [], steps: [], data: {} }) as unknown as FlowReport;

describe('assessment session', () => {
  beforeEach(() => session.reset());

  it('runs the plan in battery order, then goes to review', () => {
    session.setAthlete('A');
    session.setHeight("5'10");
    const plan = session.get().plan;
    expect(plan[0]).toBe('cmj');
    session.begin();
    expect(session.get().stage).toBe('testing');
    session.accept(plan[0], r(plan[0]), 'a.mp4');
    expect(session.get().current).toBe(1);
    session.skip(plan[1]);
    expect(session.get().current).toBe(2);
    for (const id of plan.slice(2)) session.accept(id, r(id), null);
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
});
