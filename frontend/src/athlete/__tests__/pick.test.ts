import { describe, it, expect } from 'vitest';
import { pickAthlete, repick } from '../pose';
import type { PeopleFrame, PoseTrack } from '../pose';

// a person as 33 keypoints around a hip point; tall = standing, short = crouched in blocks
const person = (hx: number, hy: number, tall: boolean) => {
  const k: number[] = [];
  for (let i = 0; i < 33; i++) {
    const y = i < 11 ? hy - (tall ? 0.3 : 0.08) : i >= 25 ? hy + (tall ? 0.3 : 0.12) : hy;
    k.push(hx + (i % 3) * 0.005, y, 0.9);
  }
  return k;
};

describe('following the right athlete', () => {
  const fps = 30;
  // sprinter starts crouched at x 0.2 and runs to 0.9; a tall bystander stands at 0.7 the whole time
  const all: PeopleFrame[] = Array.from({ length: 60 }, (_, i) => ({
    t: i / fps,
    people: [person(0.7, 0.4, true), person(0.2 + (0.7 * i) / 59, 0.6, i > 10)],
  }));
  it('follows the sprinter, not the tallest bystander', () => {
    const ks = pickAthlete(all, fps);
    expect((ks[0]![69] + ks[0]![72]) / 2).toBeLessThan(0.3);
    expect((ks[59]![69] + ks[59]![72]) / 2).toBeGreaterThan(0.85);
  });
  it('follows whoever the coach taps', () => {
    const ks = pickAthlete(all, fps, { t: 0.2, x: 0.7, y: 0.35 });
    expect(ks.every((k) => k && Math.abs((k[69] + k[72]) / 2 - 0.7) < 0.02)).toBe(true);
  });
  it('re-picks instantly while everyone is still in memory', () => {
    const tr: PoseTrack = { fps, w: 1920, h: 1080, model: 'x', frames: [], people: all };
    const back = repick(tr, { t: 1, x: 0.7, y: 0.4 })!;
    expect(back.frames.length).toBe(60);
    expect(repick({ ...tr, people: undefined }, { t: 1, x: 0.7, y: 0.4 })).toBeNull();
  });
});
