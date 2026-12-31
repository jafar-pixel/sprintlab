import { describe, expect, it } from 'vitest';
import { epley, nextLoad, parseLoad, tracksOf } from '../progressData';
import type { TrainingRecord } from '../trainingData';

const rec = (sets: Partial<TrainingRecord['sets'][number]>[]): TrainingRecord => ({ source: 'program', key: 'k', title: 't', week: 1, exercises: [], rpe: null, notes: '', started_at: '', ended_at: '',
  sets: sets.map((s) => ({ exercise: 'x', set: 1, target: 0, unit: 'reps', done: null, video: null, sensor: null, started_at: '', ended_at: '', ...s })) as TrainingRecord['sets'] });

describe('progress', () => {
  it('reads whole-weight loads only', () => {
    expect(parseLoad('185 lb')).toEqual({ value: 185, unit: 'lb' });
    expect(parseLoad('40 kg')).toEqual({ value: 40, unit: 'kg' });
    expect(parseLoad('BW + 20 lb')).toBeNull();
    expect(parseLoad('red band')).toBeNull();
  });
  it('estimates max with Epley from 10 reps or fewer', () => {
    expect(epley(150, 10)).toBe(200);
  });
  it('tracks best sprint time and estimated max by day, with PRs', () => {
    const t = tracksOf([
      { date: '2027-01-04T10:00:00Z', rec: rec([{ exercise: 'Flying 10', unit: 'm', time_s: 1.27 }, { exercise: 'Trap Bar Deadlift', done: 8, load: '200 lb' }]) },
      { date: '2027-01-11T10:00:00Z', rec: rec([{ exercise: 'Flying 10', unit: 'm', time_s: 1.22 }, { exercise: 'Flying 10', unit: 'm', time_s: 1.25 }, { exercise: 'Trap Bar Deadlift', done: 12, load: '220 lb' }]) },
    ]);
    const fly = t.find((x) => x.name === 'Flying 10')!;
    expect(fly.points.map((p) => p.value)).toEqual([1.27, 1.22]);
    expect(fly.pr).toBe(true);
    const tb = t.find((x) => x.name === 'Trap Bar Deadlift')!;
    expect(tb.points).toHaveLength(1); // the 12-rep set is too long to estimate from
  });
  it('suggests the next load from how the set felt', () => {
    expect(nextLoad('BW + 20 lb', 'easy')).toBe('BW + 25 lb');
    expect(nextLoad('100 kg', 'easy')).toBe('102.5 kg');
    expect(nextLoad('185 lb', 'hard')).toBeNull();
    expect(nextLoad('red band', 'easy')).toBeNull();
  });
});
