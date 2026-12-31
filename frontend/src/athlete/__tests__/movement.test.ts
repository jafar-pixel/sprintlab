import { describe, expect, it } from 'vitest';
import { recognize } from '../movement';
import type { PoseTrack } from '../pose';

// Build a 33-point pose (x, y, visibility, normalised 0–1) for a person facing the camera.
function body(o: { lKnee?: number; rKnee?: number; lArm?: number; rArm?: number; dx?: number }) {
  const k = new Array(33 * 3).fill(0);
  const set = (i: number, x: number, y: number) => { k[i * 3] = x + (o.dx ?? 0); k[i * 3 + 1] = y; k[i * 3 + 2] = 0.9; };
  const rad = (d: number) => (d * Math.PI) / 180;
  set(0, 0.5, 0.15);
  set(11, 0.4, 0.25); set(12, 0.6, 0.25); // shoulders
  set(23, 0.46, 0.5); set(24, 0.54, 0.5); // hips
  // upper arm 0.12 long, angle from straight down, outward
  const la = rad(o.lArm ?? 5), ra = rad(o.rArm ?? 5);
  set(13, 0.4 - 0.12 * Math.sin(la), 0.25 + 0.12 * Math.cos(la));
  set(14, 0.6 + 0.12 * Math.sin(ra), 0.25 + 0.12 * Math.cos(ra));
  set(15, k[13 * 3], k[13 * 3 + 1] + 0.05); set(16, k[14 * 3], k[14 * 3 + 1] + 0.05);
  // thigh straight down, shin bent backwards by knee flexion (drawn forward in x)
  const leg = (hip: number, knee: number, ank: number, x: number, flex: number) => {
    set(hip === 23 ? 23 : 24, x, 0.5);
    set(knee, x, 0.7);
    set(ank, x + 0.2 * Math.sin(rad(flex)), 0.7 + 0.2 * Math.cos(rad(flex)));
  };
  leg(23, 25, 27, 0.46, o.lKnee ?? 2); leg(24, 26, 28, 0.54, o.rKnee ?? 2);
  return k;
}
const track = (fn: (i: number) => number[], n = 60): PoseTrack => ({ fps: 30, w: 1080, h: 1920, model: 'test', frames: Array.from({ length: n }, (_, i) => ({ t: i / 30, k: fn(i) })) });

describe('recognize movement from pose', () => {
  it('a standing arm raise is a shoulder movement, not running', () => {
    const m = recognize(track((i) => body({ rArm: 10 + 110 * Math.abs(Math.sin((i / 60) * Math.PI * 2)) })));
    expect(m.kind).toBe('upper');
    expect(m.shoulder!.right).toBeGreaterThan(110);
    expect(m.shoulder!.left).toBeLessThan(20);
    expect(m.shoulder!.raises).toBe(2);
    expect(m.shoulder!.view).toBe('front');
  });
  it('legs cycling out of phase is running', () => {
    const m = recognize(track((i) => { const p = Math.sin((i / 15) * Math.PI * 2); return body({ lKnee: 60 + 50 * p, rKnee: 60 - 50 * p }); }));
    expect(m.kind).toBe('run');
  });
  it('both knees bending together in place is lower-body, not running', () => {
    const m = recognize(track((i) => { const p = Math.abs(Math.sin((i / 30) * Math.PI)); return body({ lKnee: 5 + 80 * p, rKnee: 5 + 80 * p }); }));
    expect(m.kind).toBe('lower');
  });
  it('standing still is still', () => {
    expect(recognize(track(() => body({}))).kind).toBe('still');
  });
  it('too little pose is unknown', () => {
    expect(recognize(track(() => body({}), 5)).kind).toBe('unknown');
    expect(recognize(null).kind).toBe('unknown');
  });
});
