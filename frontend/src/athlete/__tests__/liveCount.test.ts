import { describe, expect, it } from 'vitest';
import { LiveTrack } from '../workout/liveCount';

/** A side-on squat: knees and hips bend and straighten once every `period` seconds. */
function squatFrame(t: number, period: number): number[] {
  const k = new Array(99).fill(0);
  const put = (i: number, x: number, y: number) => { k[i * 3] = x; k[i * 3 + 1] = y; k[i * 3 + 2] = 0.99; };
  const d = (1 - Math.cos((2 * Math.PI * t) / period)) / 2; // 0 standing … 1 bottom
  const hipY = 0.45 + 0.15 * d, hipX = 0.5 - 0.08 * d, kneeX = 0.5 + 0.1 * d, kneeY = 0.65 + 0.03 * d;
  for (const s of [0, 1]) {
    put(11 + s, 0.5 + 0.05 * d, 0.2 + 0.12 * d); put(13 + s, 0.52, 0.32 + 0.1 * d); put(15 + s, 0.54, 0.42 + 0.1 * d);
    put(23 + s, hipX, hipY); put(25 + s, kneeX, kneeY); put(27 + s, 0.5, 0.88); put(29 + s, 0.48, 0.9); put(31 + s, 0.56, 0.9);
  }
  put(0, 0.5 + 0.05 * d, 0.1 + 0.12 * d);
  return k;
}

describe('live rep count', () => {
  it('counts reps as they happen, at the athlete\'s pace', () => {
    for (const period of [2, 4]) {
      const lt = new LiveTrack(720, 1280);
      const seen: number[] = [];
      let best = 0;
      for (let t = 0; t <= period * 5 + 0.5; t += 1 / 15) {
        lt.add(t, [squatFrame(t, period)]);
        const c = lt.count('lift');
        if (c.reps > best) { best = c.reps; seen.push(+t.toFixed(1)); }
      }
      expect(best).toBeGreaterThanOrEqual(4);
      expect(best).toBeLessThanOrEqual(5);
      // each new count comes about one rep's time after the last
      const gaps = seen.slice(1).map((x, i) => x - seen[i]);
      for (const g of gaps) expect(Math.abs(g - period)).toBeLessThan(period * 0.5);
    }
  });
  it('counts calf raises from the body rising, with only hips to feet in view', () => {
    const lt = new LiveTrack(720, 1280);
    let best = 0;
    for (let t = 0; t <= 2.5 * 8 + 0.5; t += 1 / 15) {
      const k = new Array(99).fill(0);
      const put = (i: number, x: number, y: number) => { k[i * 3] = x; k[i * 3 + 1] = y; k[i * 3 + 2] = 0.95; };
      const up = (1 - Math.cos((2 * Math.PI * t) / 2.5)) / 2 * 0.05; // the whole body rises onto the toes
      for (const s of [0, 1]) { put(23 + s, 0.5, 0.1 - up); put(25 + s, 0.5, 0.45 - up); put(27 + s, 0.5, 0.82 - up); put(29 + s, 0.47, 0.86 - up * 1.6); put(31 + s, 0.56, 0.86); }
      lt.add(t, [k]);
      best = Math.max(best, lt.count('lift', 'Single Leg Calf Raise').reps);
    }
    expect(best).toBeGreaterThanOrEqual(7);
    expect(best).toBeLessThanOrEqual(8);
  });
  it('counts both sides of alternating work (dead bug)', () => {
    const lt = new LiveTrack(1280, 720);
    let best = 0;
    for (let t = 0; t <= 2 * 5 + 0.6; t += 1 / 15) {
      const k = new Array(99).fill(0);
      const put = (i: number, x: number, y: number) => { k[i * 3] = x; k[i * 3 + 1] = y; k[i * 3 + 2] = 0.95; };
      // lying on the back: one knee straightens while the other stays bent, then they swap
      for (const s of [0, 1]) {
        const ext = Math.max(0, Math.sin((2 * Math.PI * t) / 2 + (s ? Math.PI : 0)));
        put(11 + s, 0.2, 0.7); put(23 + s, 0.5, 0.7); put(25 + s, 0.55, 0.45);
        put(27 + s, 0.55 + 0.25 * (1 - ext) + 0.05 * ext, 0.45 - 0.25 * ext); // shin level when bent, in line with the thigh when straight
        put(13 + s, 0.2, 0.5); put(15 + s, 0.2, 0.35);
      }
      lt.add(t, [k]);
      best = Math.max(best, lt.count('lift').reps);
    }
    expect(best).toBeGreaterThanOrEqual(9);
    expect(best).toBeLessThanOrEqual(10);
  });
});
