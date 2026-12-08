import { describe, expect, it } from 'vitest';
import { fitLane } from '../lanecal';
import { setupById } from '../testSetups';
import { measureAccelDecel, measureBroad, measureSprint, measureTest } from '../testMeasure';
import type { PoseTrack } from '../pose';

// Lane: 20 m across the picture (x 0.05 → 1.05 would be off-frame; use 0.05 + m/25)
const X = (m: number) => 0.05 + m / 25;
const fit = fitLane([0, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20].map((m) => ({ x: X(m), y: 0.8, m })))!;

/** A body at hip position hm(t) (metres), feet at ground unless lifted by lift(t) (0..1). */
function body(fps: number, dur: number, hm: (t: number) => number, lift: (t: number) => number = () => 0, toeAhead = 0.1): PoseTrack {
  const frames = Array.from({ length: Math.round(fps * dur) }, (_, i) => {
    const t = i / fps, x = X(hm(t)), up = lift(t) * 0.06;
    const k = new Array(99).fill(0);
    const put = (j: number, px: number, py: number) => { k[j * 3] = px; k[j * 3 + 1] = py; k[j * 3 + 2] = 0.95; };
    put(0, x, 0.5 - up); put(11, x, 0.56 - up); put(12, x, 0.56 - up); put(23, x, 0.66 - up); put(24, x, 0.66 - up);
    put(25, x, 0.73 - up); put(26, x, 0.73 - up);
    put(27, x - 0.002, 0.79 - up); put(28, x - 0.002, 0.79 - up);
    put(29, x - 0.006, 0.8 - up); put(30, x - 0.006, 0.8 - up); put(31, x + toeAhead / 25, 0.8 - up); put(32, x + toeAhead / 25, 0.8 - up);
    return { t: +t.toFixed(4), k };
  });
  return { fps, w: 1920, h: 1080, frames, model: 'test' };
}

describe('measuring against the test rules', () => {
  it('40 yd: splits from first movement at the real crossing times', () => {
    const s = setupById('yd40')!;
    // still for 1 s, then constant 6 m/s from 0 (hips start at the line)
    const tr = body(60, 4.4, (t) => (t < 1 ? 0 : (t - 1) * 6));
    const r = measureSprint(tr, fit, s, []);
    const tenYd = r.results.find((x) => x.label === 'Start → 10 yd')!;
    expect(tenYd.raw!).toBeCloseTo((10 * 0.9144) / 6, 1);
    expect(r.results.find((x) => x.label === 'Start → 10 m')!.raw!).toBeCloseTo(10 / 6, 1);
    expect(r.results.find((x) => x.label === '10 → 20 yd')!.raw!).toBeCloseTo((10 * 0.9144) / 6, 2);
  });

  it('a clip that does not see the start times the splits it does see', () => {
    const s = setupById('yd40')!;
    const tr = body(60, 2, (t) => 8 + t * 6); // hips already moving at 8 m (8.75 yd)
    const r = measureSprint(tr, fit, s, []);
    expect(r.results.some((x) => x.label.startsWith('Start'))).toBe(false);
    expect(r.results.find((x) => x.label === '10 → 20 yd')!.raw!).toBeCloseTo((10 * 0.9144) / 6, 2);
  });

  it('accel to decel: entry speed, stop point and validity', () => {
    const s = setupById('accelDecel')!;
    const brake = 10 * 0.9144;
    // 6 m/s through the brake line, then constant braking to a stop 2.5 m later
    const a = 6 * 6 / (2 * 2.5);
    const tB = 0.5 + brake / 6;
    const hm = (t: number) => (t < 0.5 ? 0 : t < tB ? (t - 0.5) * 6 : Math.min(brake + 6 * (t - tB) - 0.5 * a * (t - tB) ** 2, brake + 2.5));
    const r = measureAccelDecel(body(120, 4, hm), fit, s, []);
    expect(r.results.find((x) => x.label.startsWith('Entry speed'))!.raw!).toBeCloseTo(6, 0);
    expect(r.results.find((x) => x.label === 'Stopping distance')!.raw!).toBeGreaterThan(2.2);
    expect(r.results.find((x) => x.label === 'Stopping distance')!.raw!).toBeLessThan(2.6);
    expect(r.issues).toEqual([]);
  });

  it('broad jump: takeoff line to the closest heel', () => {
    const s = setupById('broad')!;
    const line = 3 * 0.9144, dist = 2.2; // a 2.2 m jump
    // toes on the line: hips 0.1 m behind; flight 0.5 s from t = 1
    const hm = (t: number) => (t < 1 ? line - 0.1 : t < 1.5 ? line - 0.1 + ((t - 1) / 0.5) * (dist + 0.006 * 25 - 0.0 + 0.1 - 0.1) : line - 0.1 + dist + 0.15);
    const lift = (t: number) => (t > 1 && t < 1.5 ? Math.sin(((t - 1) / 0.5) * Math.PI) : 0);
    const r = measureBroad(body(240, 2.5, hm, lift), fit, s);
    const d = r.results.find((x) => x.label === 'Distance')!.raw!;
    expect(Math.abs(d - (dist + 0.15 - 0.1 - 0.006 * 25))).toBeLessThan(0.08);
    expect(r.results.find((x) => x.label === 'Flight time')).toBeTruthy();
  });

  it('refuses results with fewer than 5 cones', () => {
    const two = fitLane([{ x: X(0), y: 0.8, m: 0 }, { x: X(10), y: 0.8, m: 10 }]);
    const r = measureTest(body(60, 1, () => 0), two, setupById('yd40'), [])!;
    expect(r.results).toEqual([]);
    expect(r.issues[0]).toMatch(/at least 5/);
  });
});
