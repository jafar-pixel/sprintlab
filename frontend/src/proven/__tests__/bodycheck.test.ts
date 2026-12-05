import { describe, it, expect } from 'vitest';
import { buildBodyReport, segment } from '../bodycheck';
import type { KP } from '../bodycheck';

// A side-on athlete, 600 px tall, doing the whole Body Check in one take.
const H = 600, GROUND = 900, FPS = 30, LEG = 0.49 * H, L = LEG / 2;
function pose(hx: number, drop: number, liftLeft: number, liftRight: number, stepSep: number): KP[] {
  const k: KP[] = Array.from({ length: 133 }, () => ({ x: 0, y: 0, score: 0 }));
  const set = (i: number, x: number, y: number) => { k[i] = { x, y, score: 0.9 }; };
  const hy = GROUND - LEG + drop;
  const leg = (ankX: number, ankY: number) => {
    const d = Math.hypot(ankX - hx, ankY - hy), half = Math.min(d / 2, L - 0.01);
    const off = Math.sqrt(Math.max(0, L * L - half * half));
    return { kx: (hx + ankX) / 2 + off, ky: (hy + ankY) / 2 };
  };
  const la = { x: hx + stepSep / 2, y: GROUND - liftLeft }, ra = { x: hx - stepSep / 2 + 4, y: GROUND - liftRight };
  const lk = leg(la.x, la.y), rk = leg(ra.x, ra.y);
  set(11, hx, hy); set(12, hx + 4, hy); set(13, lk.kx, lk.ky); set(14, rk.kx + 4, rk.ky); set(15, la.x, la.y); set(16, ra.x, ra.y);
  const sy = hy - 0.3 * H, ey = GROUND - 0.897 * H + drop;
  set(5, hx, sy); set(6, hx + 6, sy); set(9, hx + 5, sy + 0.33 * H); set(10, hx + 9, sy + 0.33 * H);
  set(0, hx + 12, ey + 4); set(1, hx + 8, ey); set(2, hx + 10, ey); set(3, hx - 6, ey + 2); set(4, hx - 4, ey + 2);
  return k;
}
function clip() {
  const out: KP[][] = [];
  for (let i = 0; i < FPS * 2; i++) out.push(pose(500, 0, 0, 0, 0));                                    // stand 2 s
  for (let i = 0; i < FPS * 6; i++) { const ph = (i / (FPS * 2)) * 2 * Math.PI; out.push(pose(500, (0.22 * H) * (1 - Math.cos(ph)) / 2, 0, 0, 0)); } // 3 squats
  for (let i = 0; i < FPS * 1; i++) out.push(pose(500, 0, 0, 0, 0));
  for (let i = 0; i < FPS * 3; i++) out.push(pose(500 + Math.sin(i / 7) * 3, 0, 0, 70, 0));            // stand on left leg
  for (let i = 0; i < FPS * 1; i++) out.push(pose(500, 0, 0, 0, 0));
  for (let i = 0; i < FPS * 3; i++) out.push(pose(500 + Math.sin(i / 5) * 8, 0, 70, 0, 0));            // stand on right leg (more sway)
  for (let i = 0; i < FPS * 4; i++) { const t = i / FPS; out.push(pose(500 + 400 * t, 0, 0, 0, 150 * Math.sin(Math.PI * 1.8 * t))); } // walk
  return out;
}
const PPM = H / 1.75; // calibrated: 600 px = 1.75 m tall

describe('Body Check', () => {
  const frames = clip();
  const get = (f: number) => frames[f];
  it('finds every part of the take on its own', () => {
    const { labels } = segment(get, frames.length, FPS);
    const has = (p: string) => labels.includes(p as never);
    expect(['stand', 'squat', 'single_left', 'single_right', 'gait'].every(has)).toBe(true);
  });
  it('measures height, squats, balance and gait', () => {
    const r = buildBodyReport({ get, frames: frames.length, fps: FPS, ppm: PPM, heightM: 1.8, athlete: 'Mark', testId: 'body', testName: 'Body Check' });
    expect(r.data.videoHeightM).toBeGreaterThan(1.7);
    expect(r.data.videoHeightM).toBeLessThan(1.8);
    expect(r.data.heightDiffCm).toBeLessThan(0);
    expect(r.data.squatReps).toBe(3);
    expect(r.data.balanceLS).toBeGreaterThan(2);
    expect(r.data.balanceRS).toBeGreaterThan(2);
    expect(r.data.swayRPct!).toBeGreaterThan(r.data.swayLPct!);
    expect(r.data.cadence).toBeGreaterThan(80);
    expect(r.signature?.leg).toBeGreaterThan(40);
  });
  it('flags a body that does not match the last check', () => {
    const r = buildBodyReport({ get, frames: frames.length, fps: FPS, ppm: PPM, heightM: 1.75, athlete: 'Mark', testId: 'body', testName: 'Body Check',
      previous: { leg: 40, thighShin: 1.3, torsoLeg: 0.4, arm: 30 } });
    expect(r.data.identityDiffPct!).toBeGreaterThan(6);
    expect(r.flags.some((f) => /Confirm this is the right athlete/.test(f.message))).toBe(true);
  });
});
