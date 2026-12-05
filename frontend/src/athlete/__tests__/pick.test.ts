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

describe('joining a broken track', () => {
  it('keeps following the sprinter through a gap where she was not detected', () => {
    const fps = 30;
    const all: PeopleFrame[] = Array.from({ length: 90 }, (_, i) => {
      const sprinter = person(0.1 + i * 0.008, 0.6, i > 20);
      const hidden = i >= 40 && i < 52; // behind a team-mate for 12 frames
      return { t: i / fps, people: [person(0.85, 0.4, true), ...(hidden ? [] : [sprinter])] };
    });
    const ks = pickAthlete(all, fps);
    const hx = (k: number[] | null) => (k ? (k[69] + k[72]) / 2 : null);
    expect(hx(ks[10])!).toBeLessThan(0.25);
    expect(hx(ks[80])!).toBeGreaterThan(0.7);
    expect(ks.filter(Boolean).length).toBe(78);
  });
});

import { numberPeople, personAt } from '../people';
describe('everyone in the clip', () => {
  it('numbers everyone left to right and finds who was tapped', () => {
    const fps = 30;
    const all: PeopleFrame[] = Array.from({ length: 60 }, (_, i) => ({
      t: i / fps,
      people: [person(0.75, 0.4, true), person(0.2 + i * 0.004, 0.6, true), person(0.45, 0.5, true)],
    }));
    const ps = numberPeople(all, fps, 1920, 1080, 'x');
    expect(ps.map((p) => p.no)).toEqual([1, 2, 3]);
    const hx = (p: (typeof ps)[number]) => (p.track.frames[0].k![69] + p.track.frames[0].k![72]) / 2;
    expect(hx(ps[0])).toBeLessThan(hx(ps[1]));
    expect(hx(ps[1])).toBeLessThan(hx(ps[2]));
    expect(personAt(ps, 1, 0.75, 0.4)?.no).toBe(3);
    expect(ps.every((p) => p.coverage === 1)).toBe(true);
  });
});
