import { describe, it, expect } from 'vitest';
import { QUALITIES, qualityValues, workByWeek } from '../Overview';
import { readiness } from '../BioBuilder';

describe('Athlete Overview', () => {
  it('reads the latest and previous result of a quality', () => {
    const accel = QUALITIES.find((q) => q.key === 'accel')!;
    const rows = [
      { exercise_key: 'start10', metric: 'gate_split0_10', value: 1.68, measured_at: '2026-10-16T10:00:00Z' },
      { exercise_key: 'start10', metric: 'gate_split0_10', value: 1.74, measured_at: '2026-09-18T10:00:00Z' },
    ];
    expect(qualityValues(accel, rows)).toMatchObject({ now: 1.68, prev: 1.74 });
    expect(qualityValues(QUALITIES.find((q) => q.key === 'cod')!, rows)).toBeNull();
  });
  it('counts work done against work to do per week', () => {
    const p = { id: 'p', athlete_id: 'a', start_date: '2026-11-01', weeks: 2, status: 'active', focus: null, plan: { weeks: [
      { week: 1, sessions: [{ key: 'a', day: 'monday', kind: 'training', title: '', blocks: [] }, { key: 'b', day: 'wednesday', kind: 'training', title: '', blocks: [] }, { key: 't', day: 'friday', kind: 'assessment', title: '', blocks: [] }] },
      { week: 2, sessions: [{ key: 'a', day: 'monday', kind: 'training', title: '', blocks: [] }] },
    ] } };
    const logs = [{ week: 1, session_key: 'a', rpe: null, notes: null, completed_at: '2026-11-02' }];
    expect(workByWeek(p, logs)).toEqual([{ week: 1, planned: 2, done: 1 }, { week: 2, planned: 1, done: 0 }]);
  });
  it('is ready for assessment when intake and Bio Scans are done, ready for training when all is done', () => {
    expect(readiness([{ kind: 'intake', done: true }, { kind: 'bio_scan', done: false }])).toBe('building');
    expect(readiness([{ kind: 'intake', done: true }, { kind: 'assessment', done: false }])).toBe('assessment');
    expect(readiness([{ kind: 'intake', done: true }, { kind: 'assessment', done: true }])).toBe('training');
  });
});
