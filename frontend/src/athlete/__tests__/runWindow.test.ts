import { describe, it, expect } from 'vitest';
import { runWindow, followsInWindow } from '../steps';

const seq = (t0: number, n: number, dt: number, c: number) => Array.from({ length: n }, (_, i) => ({ t: +(t0 + i * dt).toFixed(3), contactMs: c }));

describe('runWindow', () => {
  it('finds the run between standing and walking, braking steps included', () => {
    const steps = [...seq(0.5, 2, 0.6, 550), ...seq(2, 12, 0.24, 150), ...seq(4.88, 2, 0.4, 380), ...seq(6.5, 8, 0.55, 500)];
    expect(runWindow(steps)).toEqual([2, 5.28]);
  });
  it('is null for walking only', () => {
    expect(runWindow(seq(0, 10, 0.55, 520))).toBeNull();
  });
  it('a pause splits the chain and the longer run wins', () => {
    const steps = [...seq(0, 5, 0.25, 140), ...seq(3, 8, 0.25, 140)];
    expect(runWindow(steps)).toEqual([3, 4.75]);
  });
});

describe('followsInWindow', () => {
  const fr = (t: number, x: number) => { const k = new Array(99).fill(0); k[69] = x; k[72] = x; k[71] = 1; k[74] = 1; return { t, k }; };
  it('true when the hips stay put on screen', () => {
    expect(followsInWindow({ w: 1280, frames: Array.from({ length: 30 }, (_, i) => fr(i / 30, 0.62 + 0.01 * Math.sin(i))) }, 0, 1)).toBe(true);
  });
  it('false when the athlete crosses the picture', () => {
    expect(followsInWindow({ w: 1280, frames: Array.from({ length: 30 }, (_, i) => fr(i / 30, 0.1 + i * 0.025)) }, 0, 1)).toBe(false);
  });
});
