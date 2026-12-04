import { describe, expect, it } from 'vitest';
import { autoDir, comOf, crossing, firstMovement, speedSeries, timingOf, EMPTY_TIMING } from '../labtools';
import type { PoseTrack } from '../pose';

/** Body that stands still for 0.5 s, then moves right at 0.2 frame-widths per second. */
function sprinter(dir = 1): PoseTrack {
  const fps = 30;
  const frames = Array.from({ length: 90 }, (_, i) => {
    const t = i / fps, x = (dir > 0 ? 0.2 : 0.8) + dir * 0.2 * Math.max(0, t - 0.5);
    const k = new Array(99).fill(0);
    const put = (j: number, px: number, py: number) => { k[j * 3] = px; k[j * 3 + 1] = py; k[j * 3 + 2] = 0.95; };
    put(0, x, 0.2); put(11, x, 0.3); put(12, x, 0.3); put(13, x, 0.4); put(14, x, 0.4); put(15, x, 0.48); put(16, x, 0.48);
    put(23, x, 0.5); put(24, x, 0.5); put(25, x, 0.62); put(26, x, 0.62); put(27, x, 0.74); put(28, x, 0.74);
    return { t: +t.toFixed(3), k };
  });
  return { fps, w: 1000, h: 1000, frames, model: 'test' };
}

describe('SprintLab features in the Studio', () => {
  it('finds the centre of mass between shoulders and hips', () => {
    const c = comOf(sprinter().frames[0].k)!;
    expect(c.x).toBeCloseTo(0.2, 3);
    expect(c.y).toBeGreaterThan(0.3); expect(c.y).toBeLessThan(0.6);
  });
  it('knows direction and when the body crosses a line', () => {
    expect(autoDir(sprinter(1))).toBe('ltr');
    expect(autoDir(sprinter(-1))).toBe('rtl');
    const t = crossing(sprinter(), 0.4, 'ltr')!; // 0.2 → 0.4 at 0.2/s after 0.5 s = 1.5 s
    expect(t).toBeCloseTo(1.5, 1);
  });
  it('times a flying 10 and a static start', () => {
    const tr = sprinter();
    const fly = timingOf(tr, { ...EMPTY_TIMING, mode: 'flying', startX: 0.3, finishX: 0.5, meters: 10 });
    expect(fly.time!).toBeCloseTo(1.0, 1);
    expect(fly.speed!).toBeCloseTo(10, 0);
    expect(firstMovement(tr)!).toBeCloseTo(0.5, 1);
    const st = timingOf(tr, { ...EMPTY_TIMING, mode: 'static', finishX: 0.4, meters: 5 });
    expect(st.time!).toBeCloseTo(1.0, 1);
  });
  it('gives a speed curve that rises after the start', () => {
    const s = speedSeries(sprinter(), 0.01); // 1000 px wide, 0.01 m/px → 0.2 frame/s = 2 m/s
    const late = s.filter((x) => x.t > 1.2 && x.v != null).map((x) => x.v!);
    expect(late.reduce((a, b) => a + b, 0) / late.length).toBeCloseTo(2, 0);
    expect(s.find((x) => x.t > 0.1 && x.t < 0.3)?.v ?? 0).toBeLessThan(0.2);
  });
});
