import { describe, expect, it } from 'vitest';
import { implausible, laneChecks, laneDefault, laneMPerPx, levelLane, onLane } from '../lane';
import type { PoseTrack } from '../pose';

/** A 1920×1080 clip of one athlete (~1.75 m) moving from x0 to x1 (normalised), y fixed unless `toward`. */
function clip(x0: number, x1: number, toward = false, heightPx = 400): PoseTrack {
  const frames = Array.from({ length: 30 }, (_, i) => {
    const t = i / 29;
    const x = toward ? 0.5 : x0 + (x1 - x0) * t;
    const hipY = toward ? 0.3 + 0.5 * t : 0.6;
    const k = new Array(33 * 3).fill(0);
    const set = (j: number, px: number, py: number) => { k[j * 3] = px; k[j * 3 + 1] = py; k[j * 3 + 2] = 0.9; };
    const h = heightPx / 1080;
    set(0, x, hipY - h * 0.5); set(23, x - 0.01, hipY); set(24, x + 0.01, hipY); set(27, x, hipY + h * 0.45); set(28, x, hipY + h * 0.45);
    return { t: t * 3, k };
  });
  return { fps: 30, w: 1920, h: 1080, frames, model: 't' };
}

describe('the lane: two marks, a level line, real foot positions', () => {
  it('levels the finish mark to the start mark and scales horizontally', () => {
    const { lane, tilt } = levelLane([0.1, 0.70], [0.9, 0.74], 9.144);
    expect(lane.finish[1]).toBe(0.70);
    expect(tilt).toBeCloseTo(0.04);
    expect(laneMPerPx({ w: 1920 }, lane)).toBeCloseTo(9.144 / (0.8 * 1920));
    expect(onLane(0.5, lane)).toBeCloseTo(4.572); // halfway = 5 yd
  });
  it('reads the test distance from the clip name', () => {
    expect(laneDefault('10-yd accel to decel (stop within 5)')).toEqual({ value: 10, unit: 'yd' });
    expect(laneDefault('30 m fly')).toEqual({ value: 30, unit: 'm' });
    expect(laneDefault('Pogo')).toEqual({ value: 10, unit: 'yd' });
  });
  it('a side-on clip with a sensible lane passes', () => {
    // 10 yd across 80 % of a 1920 px frame → 0.006 m/px; a 300 px athlete ≈ 1.9 m
    const { lane, tilt } = levelLane([0.1, 0.7], [0.9, 0.7], 9.144);
    expect(laneChecks(clip(0.1, 0.9, false, 270), lane, tilt, 1.75).filter((c) => c.level === 'error')).toEqual([]);
  });
  it('an athlete running toward the camera is refused', () => {
    const { lane, tilt } = levelLane([0.4, 0.7], [0.6, 0.7], 9.144);
    expect(laneChecks(clip(0, 0, true), lane, tilt, null).map((c) => c.message).join(' ')).toMatch(/toward or away/);
  });
  it('a lane that makes the athlete a giant is refused (the 32.8 m case)', () => {
    const { lane, tilt } = levelLane([0.45, 0.6], [0.55, 0.6], 32.8084);
    const msgs = laneChecks(clip(0.2, 0.8), lane, tilt, null).map((c) => c.message).join(' ');
    expect(msgs).toMatch(/would be \d+\.\d m tall/);
  });
  it('impossible results are never shown as results', () => {
    expect(implausible({ stepM: 6.29, strideM: 7.31, speedMs: 17.67 })).toMatch(/faster than any human/);
    expect(implausible({ stepM: 2.1, strideM: 4.2, speedMs: 9.4 })).toBeNull();
  });
});
