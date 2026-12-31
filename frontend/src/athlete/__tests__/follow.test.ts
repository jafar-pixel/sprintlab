import { describe, expect, it } from 'vitest';
import { followCrop, followPath, followZoom } from '../follow';
import type { PoseTrack } from '../pose';

// A small athlete (12% of the picture tall) running left to right across a wide shot.
function track(n = 60, h = 0.12): PoseTrack {
  return {
    fps: 30, w: 1920, h: 1080, model: 'test',
    frames: Array.from({ length: n }, (_, i) => {
      if (i < 10) return { t: i / 30, k: null }; // not seen at the start
      const x = 0.1 + (0.8 * i) / n, y = 0.6;
      const k = new Array(33 * 3).fill(0);
      for (let q = 0; q < 33; q++) { k[q * 3] = x; k[q * 3 + 1] = y - h / 2 + (h * q) / 32; k[q * 3 + 2] = 0.9; }
      k[23 * 3 + 1] = y; k[24 * 3 + 1] = y;
      return { t: i / 30, k };
    }),
  };
}

describe('follow zoom', () => {
  it('zooms in on a small athlete and keeps them in the middle', () => {
    const p = followPath(track())!;
    const W = 1000, H = 562;
    const z = followZoom(p, 1.0, W, H);
    expect(z.s).toBeGreaterThan(3);
    // where the athlete ends up on screen: near the centre
    const u = 0.1 + 0.8 * 30 / 60;
    const sx = (u - 0.5) * W * z.s + z.x;
    expect(Math.abs(sx)).toBeLessThan(W * 0.05);
  });
  it('never shows past the edge of the video', () => {
    const p = followPath(track())!;
    const z = followZoom(p, 0.4, 1000, 562); // athlete near the left edge
    expect(Math.abs(z.x)).toBeLessThanOrEqual(((z.s - 1) * 1000) / 2 + 1e-6);
  });
  it('does nothing when the athlete already fills the picture', () => {
    const p = followPath(track(60, 0.7))!;
    expect(followZoom(p, 1, 1000, 562).s).toBe(1);
  });
  it('crops thumbnails around the athlete', () => {
    const p = followPath(track())!;
    const r = followCrop(p, 1.0, 1920, 1080, 4 / 3);
    expect(r.h).toBeLessThan(1080 * 0.5);
    expect(r.x).toBeGreaterThan(0);
  });
  it('no path without a tracked athlete', () => {
    expect(followPath(null)).toBeNull();
  });
});
