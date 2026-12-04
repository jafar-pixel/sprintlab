import { describe, expect, it } from 'vitest';
import { angle, choosePerson, footStrikes, measure } from '../pose';
import type { PoseTrack } from '../pose';

/** A stick runner (normalized coords) moving right; ankles bounce to make foot strikes. */
function runner(n = 60, fps = 30, speed = 0.2): PoseTrack {
  const frames = Array.from({ length: n }, (_, i) => {
    const t = i / fps, x = 0.2 + speed * t;
    const k = new Array(33 * 3).fill(0);
    const put = (j: number, px: number, py: number) => { k[j * 3] = px; k[j * 3 + 1] = py; k[j * 3 + 2] = 0.95; };
    const swing = Math.sin(2 * Math.PI * 2 * t); // 2 strides per second
    put(0, x, 0.2); put(11, x - 0.01, 0.3); put(12, x + 0.01, 0.3);
    put(23, x - 0.01, 0.5); put(24, x + 0.01, 0.5);
    put(25, x + 0.04 * swing, 0.62); put(26, x - 0.04 * swing, 0.62);
    put(27, x + 0.02 * swing, 0.74 + 0.02 * Math.max(0, swing)); put(28, x - 0.02 * swing, 0.74 + 0.02 * Math.max(0, -swing));
    return { t: +t.toFixed(3), k };
  });
  return { fps, w: 1000, h: 1000, frames, model: 'test' };
}

describe('phone pose numbers', () => {
  it('measures a joint angle', () => {
    expect(angle({ x: 0, y: 0 }, { x: 0, y: 1 }, { x: 1, y: 1 })).toBeCloseTo(90);
    expect(angle({ x: 0, y: 0 }, { x: 0, y: 1 }, { x: 0, y: 2 })).toBeCloseTo(180);
  });
  it('follows the same athlete, not a bystander', () => {
    const P = (x: number, h: number) => { const p = Array.from({ length: 33 }, () => ({ x, y: 0.5 })); p[0] = { x, y: 0.5 - h / 2 }; p[27] = p[28] = { x, y: 0.5 + h / 2 }; p[23] = p[24] = { x, y: 0.5 }; return p; };
    expect(choosePerson([P(0.2, 0.3), P(0.7, 0.6)], null)).toBe(1); // biggest first
    expect(choosePerson([P(0.68, 0.3), P(0.2, 0.6)], { x: 0.7, y: 0.5 })).toBe(0); // then nearest
    expect(choosePerson([P(0.1, 0.6)], { x: 0.7, y: 0.5 })).toBe(-1); // nobody near: skip frame
  });
  it('turns a track into speed, step rate and joint ranges', () => {
    const tr = runner();
    const m = measure(tr, 1.8);
    expect(m.tracked_pct).toBe(100);
    // body ≈ 0.55 of frame → 1.8 m; hips move 0.2 frame/s → about 0.62 m/s
    expect(m.speed_ms).toBeGreaterThan(0.5);
    expect(m.speed_ms).toBeLessThan(0.75);
    expect(m.right_knee_range).toBeGreaterThan(5);
    expect(footStrikes(tr).length).toBeGreaterThanOrEqual(3);
    expect(m.step_rate_hz).toBeGreaterThan(2);
    expect(m.step_rate_hz).toBeLessThan(6);
  });
  it('gives no speed without the athlete height', () => {
    expect(measure(runner(), null).speed_ms).toBeUndefined();
  });
});

import { fixSides } from '../pose';
describe('left/right colours stay on one side', () => {
  const body = (shL: number, shR: number) => {
    const k = new Array(99).fill(0);
    const put = (j: number, x: number, y: number) => { k[j * 3] = x; k[j * 3 + 1] = y; k[j * 3 + 2] = 0.9; };
    put(11, shL, 0.3); put(12, shR, 0.3); put(13, shL, 0.4); put(14, shR, 0.4);
    put(23, 0.45, 0.55); put(24, 0.55, 0.55); // hips: left at 0.45, right at 0.55
    return k;
  };
  it('swaps the upper body when the torso lines cross', () => {
    const f = fixSides(body(0.56, 0.44)); // shoulders labelled opposite to hips
    expect(f[11 * 3]).toBeCloseTo(0.44); expect(f[12 * 3]).toBeCloseTo(0.56);
    expect(f[13 * 3]).toBeCloseTo(0.44);
  });
  it('leaves a consistent pose alone', () => {
    const k = body(0.44, 0.56);
    expect(fixSides(k)).toBe(k);
  });
});
