import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { shiftMarks, viewMatch, packGrey, unpackGrey, type Station } from '../station';

const IMG = new Uint8Array(readFileSync(resolve(__dirname, 'fixtures/track_400x171.gray')));
const win = (ox: number, oy: number, w = 192, h = 108) => { const o = new Float32Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) o[y * w + x] = IMG[(oy + y) * 400 + ox + x]; return o; };

describe('stations: recognising the same camera setup', () => {
  it('same tripod spot, nudged a little → matched, with the nudge measured', () => {
    const ref = win(100, 30), cur = win(100 - 6, 30 - 2); // view moved: content +6, +2 px
    const m = viewMatch(ref, cur, 192, 108, null);
    expect(m.score).toBeGreaterThan(0.8);
    expect(m.dx).toBe(6); expect(m.dy).toBe(2);
  });
  it('a different view is not matched', () => {
    const ref = win(10, 0), cur = win(205, 60);
    expect(viewMatch(ref, cur, 192, 108, null).score).toBeLessThan(0.6);
  });
  it('cones move with the nudge', () => {
    const st = { marks: [{ x: 0.2, y: 0.7, m: 0 }, { x: 0.8, y: 0.7, m: 9.144 }], ref: { w: 192, h: 108, data: '' } } as unknown as Station;
    const m = shiftMarks(st, 6, 2);
    expect(m[0].x).toBeCloseTo(0.2 + 6 / 192, 3); expect(m[1].y).toBeCloseTo(0.7 + 2 / 108, 3);
  });
  it('reference picture survives saving', () => {
    const g = win(50, 20);
    const back = unpackGrey(packGrey(g));
    expect(back.length).toBe(g.length);
    expect(Math.max(...Array.from(back).map((v, i) => Math.abs(v - g[i])))).toBeLessThan(1);
  });
});
