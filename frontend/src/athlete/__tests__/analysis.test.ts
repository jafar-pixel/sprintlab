import { describe, expect, it } from 'vitest';
import { analyzeClip, stepsOf, travelDirection } from '../analysis';
import { measure } from '../pose';
import type { PoseTrack } from '../pose';

/** Stick runner moving right; `reach` puts the landing foot ahead of the hip. */
function runner({ n = 90, fps = 30, speed = 0.2, reach = 0, dir = 1 } = {}): PoseTrack {
  const frames = Array.from({ length: n }, (_, i) => {
    const t = i / fps, x = 0.2 + dir * speed * t + (dir < 0 ? 0.6 : 0);
    const k = new Array(33 * 3).fill(0);
    const put = (j: number, px: number, py: number) => { k[j * 3] = px; k[j * 3 + 1] = py; k[j * 3 + 2] = 0.95; };
    const s = Math.sin(2 * Math.PI * 2 * t);
    put(0, x, 0.2); put(11, x - 0.01, 0.3); put(12, x + 0.01, 0.3);
    put(23, x - 0.01, 0.5); put(24, x + 0.01, 0.5);
    put(25, x + dir * 0.04 * s, 0.62); put(26, x - dir * 0.04 * s, 0.62);
    put(27, x + dir * (0.02 + reach) * s, 0.74 + 0.02 * Math.max(0, s)); put(28, x - dir * (0.02 + reach) * s, 0.74 + 0.02 * Math.max(0, -s));
    return { t: +t.toFixed(3), k };
  });
  return { fps, w: 1000, h: 1000, frames, model: 'test' };
}

describe('clip analysis (no assessment needed)', () => {
  it('knows which way the athlete runs', () => {
    expect(travelDirection(runner())).toBe(1);
    expect(travelDirection(runner({ dir: -1 }))).toBe(-1);
  });
  it('finds steps with side, contact time and foot placement', () => {
    const st = stepsOf(runner());
    expect(st.length).toBeGreaterThanOrEqual(4);
    expect(new Set(st.map((s) => s.side)).size).toBe(2);
    expect(st.every((s) => s.contactMs == null || s.contactMs >= 33)).toBe(true);
  });
  it('flags overstriding with the times to look at', () => {
    const tr = runner({ reach: 0.12 });
    const a = analyzeClip(tr, measure(tr, 1.8));
    const f = a.findings.find((x) => x.key === 'overstride');
    expect(f).toBeTruthy();
    expect(f!.times.length).toBeGreaterThan(0);
    expect(a.numbers.foot_ahead_pct).toBeGreaterThan(18);
  });
  it('does not flag a foot landing under the hip', () => {
    const tr = runner({ reach: 0 });
    expect(analyzeClip(tr, measure(tr, 1.8)).findings.find((x) => x.key === 'overstride')).toBeUndefined();
  });
});

import { manualStep, mergeSteps, scaleFrom, strideOf } from '../analysis';
describe('step count and stride', () => {
  const tr = runner({ n: 90 });
  const cal = { pts: [[0.1, 0.9], [0.6, 0.9]] as [[number, number], [number, number]], meters: 5 }; // 500 px = 5 m
  it('measures step and stride length from a calibration line', () => {
    const sc = scaleFrom(tr, cal, null)!;
    expect(sc.source).toBe('calibration');
    expect(sc.mPerPx).toBeCloseTo(0.01);
    const s = strideOf(tr, stepsOf(tr), sc);
    expect(s.count).toBeGreaterThanOrEqual(6);
    expect(s.left).toBeGreaterThan(0); expect(s.right).toBeGreaterThan(0);
    // this stick runner's feet never stand still on the ground, so steps and rate are timed but no length is
    // invented (real planted-foot lengths are tested in steps.test.ts)
    expect(s.stepRateHz).not.toBeNull();
    expect(s.stepM).toBeNull();
    expect(s.measured).toBe(0);
  });
  it('falls back to athlete height when there is no calibration', () => {
    expect(scaleFrom(tr, null, 1.8)?.source).toBe('height');
    expect(scaleFrom(tr, null, null)).toBeNull();
  });
  it('lets the coach add and remove steps', () => {
    const auto = stepsOf(tr);
    const merged = mergeSteps(auto, [manualStep(tr, 2.9, 'L')], [auto[0].t]);
    expect(merged.length).toBe(auto.length);
    expect(merged[merged.length - 1].manual).toBe(true);
    expect(merged.some((x) => x.t === auto[0].t)).toBe(false);
  });
});

import { separationStrikes } from '../analysis';
describe('step count with a camera that follows the runner', () => {
  // Runner stays in the middle of the frame (camera pans), legs scissor 2 strides/s for 3 s → 12 steps.
  function panned(): PoseTrack {
    const fps = 30;
    const frames = Array.from({ length: 90 }, (_, i) => {
      const t = i / fps, x = 0.5, s = Math.sin(2 * Math.PI * 2 * t);
      const k = new Array(99).fill(0);
      const put = (j: number, px: number, py: number) => { k[j * 3] = px; k[j * 3 + 1] = py; k[j * 3 + 2] = 0.95; };
      put(0, x + 0.03, 0.2); put(7, x - 0.01, 0.19); put(8, x - 0.01, 0.19); // facing right
      put(11, x, 0.3); put(12, x, 0.3); put(23, x, 0.5); put(24, x, 0.5);
      put(25, x + 0.05 * s, 0.62); put(26, x - 0.05 * s, 0.62);
      put(27, x + 0.12 * s, 0.75 + 0.02 * Math.max(0, s)); put(28, x - 0.12 * s, 0.75 + 0.02 * Math.max(0, -s));
      return { t: +t.toFixed(3), k };
    });
    return { fps, w: 1080, h: 1920, frames, model: 'test' };
  }
  it('counts every step, alternating left and right', () => {
    const st = separationStrikes(panned());
    expect(st.length).toBeGreaterThanOrEqual(11);
    expect(st.length).toBeLessThanOrEqual(12);
    for (let i = 1; i < st.length; i++) expect(st[i].side).not.toBe(st[i - 1].side);
    expect(stepsOf(panned()).length).toBe(st.length);
  });
});
