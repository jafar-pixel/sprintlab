import { describe, expect, it } from 'vitest';
import { loadNum, newBests, stepLoad } from '../workout/sets';
import { liftHistory, sprintHistory } from '../progressData';
import type { SetRecord, TrainingRecord } from '../trainingData';

const set = (exercise: string, done: number, load: string | null, unit: SetRecord['unit'] = 'reps', time_s: number | null = null): SetRecord =>
  ({ exercise, set: 1, target: done, unit, done, load, time_s, video: null, sensor: null, started_at: '', ended_at: '' });
const rec = (sets: SetRecord[]): TrainingRecord => ({ source: 'self_guided', key: 'k', title: 'Thu · Lower', week: 1, exercises: [], sets, rpe: 7, notes: '', started_at: '', ended_at: '' });

describe('athlete workout', () => {
  it('steps the weight in the athlete\'s unit', () => {
    expect(loadNum('65 lb')).toEqual({ v: 65, unit: 'lb' });
    expect(loadNum('BW')).toBeNull();
    expect(stepLoad('65 lb', 1)).toBe('70 lb');
    expect(stepLoad('20 kg', -1)).toBe('17.5 kg');
    expect(stepLoad('', 1)).toBe('5 lb');
    expect(stepLoad('5 lb', -1)).toBe('');
  });
  it('calls a new best only when it beats every earlier workout', () => {
    const logs = [set('Romanian deadlift', 8, '65 lb'), set('Romanian deadlift', 8, '70 lb'), set('Hip thrust', 10, '95 lb')];
    expect(newBests(logs, { 'romanian deadlift': 65, 'hip thrust': 95 })).toEqual([{ exercise: 'Romanian deadlift', load: '70 lb', reps: 8, was: 65, unit: 'lb' }]);
    expect(newBests(logs, {})).toEqual([]);
  });
  it('keeps each lift\'s top set per workout and marks bests', () => {
    const h = liftHistory([{ date: '2026-12-29', rec: rec([set('RDL', 8, '65 lb')]) }, { date: '2027-01-01', rec: rec([set('RDL', 8, '60 lb'), set('RDL', 6, '70 lb')]) }]);
    expect(h.get('RDL')!.map((x) => [x.value, x.reps, x.best, x.was])).toEqual([[65, 8, false, null], [70, 6, true, 65]]);
  });
  it('keeps each sprint\'s best time per workout, faster is better', () => {
    const h = sprintHistory([{ date: 'a', rec: rec([set('Flying 10', 1, null, 'm', 1.31)]) }, { date: 'b', rec: rec([set('Flying 10', 1, null, 'm', 1.28), set('Flying 10', 1, null, 'm', 1.35)]) }]);
    expect(h.get('Flying 10')!.map((x) => [x.value, x.best])).toEqual([[1.31, false], [1.28, true]]);
  });
});
