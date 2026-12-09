import { describe, expect, it } from 'vitest';
import { fitLane } from '../lanecal';
import { setupById } from '../testSetups';
import { joinRun } from '../testMeasure';
import type { PoseTrack } from '../pose';

const YD = 0.9144;
/** One camera: sees lane metres [m0, m0 + 11 yd] across the frame; its clock starts `late` s after camera 1. */
function camera(m0: number, late: number, hm: (t: number) => number, dur = 6) {
  const X = (m: number) => 0.05 + ((m - m0) / (11 * YD)) * 0.9;
  const fit = fitLane(Array.from({ length: 11 }, (_, i) => ({ x: X(m0 + i * YD), y: 0.8, m: m0 + i * YD })))!;
  const fps = 60;
  const frames = Array.from({ length: Math.round(fps * dur) }, (_, i) => {
    const t = i / fps, x = X(hm(t + late)), k = new Array(99).fill(0);
    const put = (j: number, px: number, py: number) => { k[j * 3] = px; k[j * 3 + 1] = py; k[j * 3 + 2] = 0.95; };
    put(0, x, 0.5); put(11, x, 0.56); put(12, x, 0.56); put(23, x, 0.66); put(24, x, 0.66); put(27, x, 0.79); put(28, x, 0.79);
    return { t: +t.toFixed(4), k };
  });
  const tr: PoseTrack = { fps, w: 1920, h: 1080, frames, model: 'test' };
  return { tr, fit, steps: [], label: `camera at ${m0 / YD} yd` };
}

describe('several cameras, one run', () => {
  it('40 yd: four cameras on four clocks give the right splits end to end', () => {
    const s = setupById('yd40')!;
    const hm = (t: number) => (t < 1 ? 0 : (t - 1) * 7); // still 1 s, then 7 m/s
    const parts = [camera(0, 0, hm), camera(10 * YD, 0.7, hm), camera(20 * YD, 1.9, hm), camera(30 * YD, 2.4, hm)];
    const r = joinRun(parts, s);
    expect(r.issues).toEqual([]);
    expect(r.offsets[1]).toBeCloseTo(0.7, 1);
    const total = r.results.find((x) => x.label === 'Time to 40 yd')!.raw!;
    expect(total).toBeCloseTo((40 * YD) / 7, 1);
    for (const lab of ['10 → 20 yd', '20 → 30 yd', '30 → 40 yd']) expect(r.results.find((x) => x.label === lab)!.raw!).toBeCloseTo((10 * YD) / 7, 1);
  });
  it('cameras that share no mark are refused with the reason', () => {
    const s = setupById('yd40')!;
    const hm = (t: number) => (t < 1 ? 0 : (t - 1) * 7);
    const r = joinRun([camera(0, 0, hm), camera(25 * YD, 0, hm)], s);
    expect(r.issues[0]).toMatch(/shares no mark/);
  });
});
