import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { repCue } from '../workout/liveCount';
import { introParts, restParts, slugOf } from '../workout/voice';
import { repGaps } from '../workout/hooks';
import { exerciseFrom } from '../trainingPlan';

const clip = (k: string) => existsSync(`public/voice/joe/${k}.mp3`);

describe('count voice', () => {
  it('says the number for each rep, "target reached" at the target, and keeps counting past it', () => {
    expect(repCue(1, 8)).toEqual(['n1']);
    expect(repCue(7, 8)).toEqual(['n7']);
    expect(repCue(8, 8)).toEqual(['n8', 'target-reached']);
    expect(repCue(9, 8)).toEqual(['n9']);
  });
  it('introduces a set: exercise, set of sets, reps, each side', () => {
    const e = { ...exerciseFrom('Romanian deadlift', '3 × 8'), perSide: false };
    expect(introParts(e, 1).map((p) => p.key)).toEqual(['x-romanian-deadlift', 'set-1-of-3', 'reps-8']);
    const s = exerciseFrom('Split squat', '3 × 8 each side');
    expect(introParts(s, 2).map((p) => p.key)).toEqual(['x-split-squat', 'set-2-of-3', 'reps-8', 'each-side']);
  });
  it('has a recorded clip for the numbers, sets, rests and cues it uses', () => {
    for (const k of ['target-reached', 'n1', 'n30', 'set-1-of-3', 'run-4-of-6', 'reps-8', 'rest-90', 'rest-120', 'last-rep', 'good-work', 'ten-seconds', 'session-done', 'each-side', 'go']) expect(clip(k), k).toBe(true);
    expect(restParts(90)[0].key).toBe('rest-90');
  });
  it('has a recorded name for every Training Intelligence exercise', () => {
    const names = new Set<string>(JSON.parse(readFileSync('public/voice/joe/names.json', 'utf8')));
    for (const f of ['db.json', 'ext-v1.1.json']) {
      const db = JSON.parse(readFileSync(`src/proven/trainingdb/${f}`, 'utf8')) as { exercises: { name: string }[] };
      for (const e of db.exercises) { expect(names.has(slugOf(e.name)), e.name).toBe(true); expect(clip(`x-${slugOf(e.name)}`), e.name).toBe(true); }
    }
  });
  it('keeps the time between reps so slowing shows', () => {
    expect(repGaps([1.2, 3.4, 5.9, 8.9])).toEqual([2.2, 2.5, 3]);
  });
});
