import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { frameShift, groundTrack, shiftAt, toGround, toScreen } from '../camera';
import type { PoseTrack } from '../pose';

// A real frame of OZ's clip (track, fence, grass), 400×171 grey.
const IMG = new Uint8Array(readFileSync(resolve(__dirname, 'fixtures/track_400x171.gray')));
const IW = 400;
const win = (ox: number, oy: number, w = 192, h = 108) => {
  const o = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) o[y * w + x] = IMG[(oy + y) * IW + ox + x];
  return o;
};

describe('following a panning camera', () => {
  it('measures how far the ground slid between two frames (real footage)', () => {
    for (const [dx, dy] of [[7, 2], [-12, 0], [3, -3], [18, 1], [0, 0]]) {
      const a = win(100, 30), b = win(100 - dx, 30 - dy); // content moves +dx, +dy
      const s = frameShift(a, b, 192, 108, null);
      expect(Math.abs(s.dx - dx)).toBeLessThan(0.6);
      expect(s.dy).toBe(dy);
    }
  });

  it('ignores the athlete moving when the camera is still', () => {
    const a = win(100, 30), b = win(100, 30);
    // paste a moving "person" block into b only, and mask it
    const mask = new Uint8Array(192 * 108);
    for (let y = 20; y < 90; y++) for (let x = 80; x < 120; x++) { b[y * 192 + x] = 255 - b[y * 192 + x + 1]; mask[y * 192 + x] = 1; }
    const s = frameShift(a, b, 192, 108, mask);
    expect(Math.abs(s.dx)).toBeLessThan(0.6); expect(s.dy).toBe(0);
  });

  it('keeps a mark on the ground as the camera pans', () => {
    const tr: PoseTrack = { fps: 10, w: 1000, h: 500, model: 't', frames: [0, 1, 2].map((i) => ({ t: i / 10, k: null })), camera: { moving: true, x: [0, -0.1, -0.25], y: [0, 0, 0.01] } };
    // coach taps the finish cone at frame 2 where it shows at x 0.6 → on the ground at 0.85
    const g = toGround(tr, 0.2, [0.6, 0.7]);
    expect(g[0]).toBeCloseTo(0.85); expect(g[1]).toBeCloseTo(0.69);
    // at frame 0 the same cone shows at 0.85, at frame 1 at 0.75
    expect(toScreen(tr, 0, g)[0]).toBeCloseTo(0.85);
    expect(toScreen(tr, 0.1, g)[0]).toBeCloseTo(0.75);
    expect(shiftAt(tr, 0.15).x).toBeCloseTo(-0.175);
  });

  it('measures the pose on the ground (a foot planted while the camera pans stays put)', () => {
    const k = (x: number) => { const a = new Array(99).fill(0); a[27 * 3] = x; a[27 * 3 + 1] = 0.8; a[27 * 3 + 2] = 1; return a; };
    // camera pans right: the planted foot slides left in the picture by exactly the pan
    const tr: PoseTrack = { fps: 10, w: 1000, h: 500, model: 't', frames: [0, 1, 2].map((i) => ({ t: i / 10, k: k(0.5 - 0.1 * i) })), camera: { moving: true, x: [0, -0.1, -0.2], y: [0, 0, 0] } };
    const g = groundTrack(tr);
    g.frames.forEach((f) => expect(f.k![27 * 3]).toBeCloseTo(0.5));
  });
});
