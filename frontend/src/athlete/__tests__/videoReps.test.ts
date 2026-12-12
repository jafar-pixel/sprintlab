import { describe, expect, it } from 'vitest';
import { countVideoReps } from '../videoReps';
import type { PoseTrack } from '../pose';

/** Side-on athlete (normalised coords), squatting `reps` times over `secs` at 30 fps. */
function squatClip(reps: number, secs = 10, kind: 'squat' | 'jump' | 'still' = 'squat'): PoseTrack {
  const fps = 30, n = secs * fps, frames = [];
  for (let i = 0; i < n; i++) {
    const ph = (Math.sin((2 * Math.PI * reps * i) / n - Math.PI / 2) + 1) / 2; // 0 standing → 1 bottom
    const k = new Array(33 * 3).fill(0);
    const jit = () => ((i * 7919 + j0++ * 104729) % 1000) / 1e6; let j0 = 0;
    const set = (j: number, x: number, y: number) => { k[j * 3] = x + jit(); k[j * 3 + 1] = y + jit(); k[j * 3 + 2] = 0.9; };
    const ankY = 0.9, lift = kind === 'jump' ? ph * 0.12 : 0;
    const d = kind === 'squat' ? ph : 0;
    const kneeX = 0.5 + 0.12 * d, kneeY = ankY - 0.2 - lift;
    const hipX = 0.5 - 0.05 * d, hipY = kneeY - 0.22 + 0.15 * d;
    for (const [a, b] of [[27, 28], [25, 26], [23, 24], [11, 12], [13, 14], [15, 16]] as const) {
      const pos: Record<number, [number, number]> = { 27: [0.5, ankY - lift], 25: [kneeX, kneeY], 23: [hipX, hipY], 11: [hipX + 0.03 * d, hipY - 0.28], 13: [hipX + 0.05, hipY - 0.15], 15: [hipX + 0.15, hipY - 0.15] };
      set(a, ...pos[a]); set(b, ...pos[a]);
    }
    frames.push({ t: i / fps, k });
  }
  return { fps, w: 1280, h: 720, frames, model: 'test' };
}

describe('video reps', () => {
  it('counts squats from the knee bend', () => {
    const r = countVideoReps(squatClip(6), 'lift');
    expect(r.reps).toBe(6);
  });
  it('counts jumps from the hips rising', () => {
    expect(countVideoReps(squatClip(5, 10, 'jump'), 'plyo').reps).toBe(5);
  });
  it('gives no reps when nothing moves', () => {
    expect(countVideoReps(squatClip(1, 6, 'still'), 'lift').reps).toBe(0);
  });
  it('times a hold in seconds', () => {
    const r = countVideoReps(squatClip(1, 8, 'still'), 'hold');
    expect(r.unit).toBe('s');
    expect(r.reps).toBeGreaterThanOrEqual(7);
  });
});
