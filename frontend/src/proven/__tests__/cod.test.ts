import { describe, expect, it } from 'vitest';
import { analyzeAgility, analyzeDecel, agilityReport, YD } from '../cod';

const FPS = 120;
const PPM = 100; // px per metre
const W = 1280;

type KP = { x: number; y: number; score: number };
function kpsFrom(xs: number[]) {
  return (f: number): KP[] => {
    const x = xs[Math.min(f, xs.length - 1)];
    const k: KP[] = Array.from({ length: 23 }, () => ({ x: 0, y: 0, score: 0 }));
    k[11] = { x: x - 2, y: 500, score: 0.9 };
    k[12] = { x: x + 2, y: 500, score: 0.9 };
    for (const i of [15, 16, 17, 19, 20, 22]) k[i] = { x, y: 700, score: 0.9 };
    return k;
  };
}
const leg = (from: number, to: number, sec: number) => {
  const n = Math.round(sec * FPS);
  return Array.from({ length: n }, (_, i) => from + ((to - from) * (1 - Math.cos((Math.PI * (i + 1)) / n))) / 2);
};

describe('5-10-5', () => {
  it('finds both turns, the finish and the leg times', () => {
    const mid = 640;
    const yd = YD * PPM;
    const still = Array(60).fill(mid);
    const l1 = leg(mid, mid + 5 * yd, 1.4);
    const l2 = leg(mid + 5 * yd, mid - 5 * yd, 1.9);
    const l3 = leg(mid - 5 * yd, mid + 5 * yd, 2.0); // runs on through the middle
    const xs = [...still, ...l1, ...l2, ...l3];
    const r = analyzeAgility({ com: xs.map((x) => ({ x, y: 500 })), getKeypoints: kpsFrom(xs), fps: FPS, frameW: W, ppm: PPM });
    expect(r).not.toBeNull();
    expect(r!.firstSign).toBe(1);
    expect(r!.turn1).toBeCloseTo(60 + l1.length - 1, -1);
    expect(r!.turn2).toBeCloseTo(60 + l1.length + l2.length - 1, -1);
    const leg2 = (r!.turn2! - r!.turn1!) / FPS;
    expect(leg2).toBeCloseTo(1.9, 1);
    // finish = hips back through the middle, halfway through leg 3 by symmetry
    expect((r!.finish! - r!.turn2!) / FPS).toBeCloseTo(1.0, 1);
    const rep = agilityReport({ id: 'agility5105', name: '5-10-5' }, 'A', FPS, r);
    expect(rep.metrics.find((m) => m.label === 'Total time')).toBeTruthy();
    expect(r!.plants[0]?.ms).toBeGreaterThan(0);
  });
});

describe('accel to decel', () => {
  it('measures speed at the 20, stopping distance and time to stop', () => {
    const line20 = 640;
    const v0 = 7; // m/s
    const a = 9; // m/s² braking
    const xs: number[] = [];
    // constant 7 m/s up to the line (from 3 m before), then constant braking
    for (let t = 0; t < 3 / v0; t += 1 / FPS) xs.push(line20 - (3 - v0 * t) * PPM);
    const tStop = v0 / a;
    for (let t = 1 / FPS; t <= tStop; t += 1 / FPS) xs.push(line20 + (v0 * t - (a * t * t) / 2) * PPM);
    const end = xs[xs.length - 1];
    for (let i = 0; i < 60; i++) xs.push(end);
    const r = analyzeDecel({ com: xs.map((x) => ({ x, y: 500 })), getKeypoints: kpsFrom(xs), fps: FPS, ppm: PPM, dir: 'ltr', line20 });
    expect(r.entrySpeed!).toBeCloseTo(7, 0);
    expect(r.stopDistance!).toBeCloseTo((v0 * v0) / (2 * a), 1); // 2.72 m
    expect(r.timeToStop!).toBeGreaterThan(0.6);
    expect(r.timeToStop!).toBeLessThan(0.85);
  });
});
