import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fpsOfFile, trackingFps } from '../fps';

const reader = (b: Uint8Array) => async (a: number, e: number) => b.slice(a, e);
const file = (n: string) => new Uint8Array(readFileSync(resolve(__dirname, 'fixtures', n)));

describe('reading the real frame rate from the file', () => {
  it('240 fps (moov at the end, like many phone files)', async () => {
    const b = file('t240.mp4');
    expect(await fpsOfFile(reader(b), b.length)).toBeCloseTo(240, 0);
  });
  it('60 fps (moov at the start)', async () => {
    const b = file('t60.mp4');
    expect(await fpsOfFile(reader(b), b.length)).toBeCloseTo(60, 0);
  });
  const phoneClip = '/mnt/user-data/uploads/31e33136-20261208_205708.MOV';
  it.skipIf(!existsSync(phoneClip))('a real phone clip from the track', async () => {
    const b = new Uint8Array(readFileSync(phoneClip));
    expect(await fpsOfFile(reader(b), b.length)).toBeCloseTo(30, 0);
  });
  it('tracks every frame unless the clip is very long', () => {
    expect(trackingFps(240, 4)).toBe(240);
    expect(trackingFps(60, 12)).toBe(60);
    expect(trackingFps(60, 120)).toBe(25);
    expect(trackingFps(null, 10)).toBe(30);
  });
});
