import { describe, expect, it } from 'vitest';
import { countScreen, cycles } from '../reps';
import type { PoseTrack } from '../pose';

/** Side-on overhead squat: `reps` squats, each to `depth` (0..1) with arms overhead. */
function squat(reps = 3, depth = 1, fps = 30): PoseTrack {
  const n = Math.round(fps * (1 + reps * 2));
  const frames = Array.from({ length: n }, (_, i) => {
    const t = i / fps, ph = t < 1 ? 0 : Math.max(0, Math.sin(Math.PI * ((t - 1) % 2) / 2)) * (t - 1 < reps * 2 ? 1 : 0);
    const d = ph * depth;
    const k = new Array(99).fill(0);
    const put = (j: number, x: number, y: number) => { k[j * 3] = x; k[j * 3 + 1] = y; k[j * 3 + 2] = 0.95; };
    const ank = { x: 0.5, y: 0.9 }, knee = { x: 0.5 + 0.12 * d, y: 0.75 + 0.03 * d }, hip = { x: 0.5 - 0.05 * d, y: 0.6 + 0.17 * d };
    const sh = { x: hip.x + 0.1 * d, y: hip.y - 0.2 };
    for (const s of [0, 1]) {
      put(23 + s, hip.x, hip.y); put(25 + s, knee.x, knee.y); put(27 + s, ank.x, ank.y);
      put(29 + s, ank.x - 0.02, 0.91); put(31 + s, ank.x + 0.04, 0.91); put(11 + s, sh.x, sh.y); put(15 + s, sh.x, sh.y - 0.2);
    }
    put(0, sh.x + 0.01, sh.y - 0.06);
    return { t: +t.toFixed(3), k };
  });
  return { fps, w: 1000, h: 1000, frames, model: 'test' };
}

describe('screens: rep counts with pass / fail per rep', () => {
  it('finds cycles of a joint angle', () => {
    const xs = Array.from({ length: 200 }, (_, i) => 20 + 60 * Math.max(0, Math.sin((i / 50) * Math.PI)));
    expect(cycles(xs, 30).length).toBe(2);
  });
  it('overhead squat: 3 full-depth reps pass', () => {
    const r = countScreen('scr_ohs', squat(3, 1));
    expect(r.reps.length).toBe(3);
    expect(r.complete).toBe(true);
    expect(r.view).toBe('side');
    expect(r.reps.every((x) => x.notChecked.some((y) => /front view/.test(y)))).toBe(true);
  });
  it('shallow squats fail with the reason', () => {
    const r = countScreen('scr_ohs', squat(3, 0.55));
    expect(r.reps.length).toBe(3);
    expect(r.reps.every((x) => !x.pass && x.fails.includes('hips above knee height'))).toBe(true);
  });
  it('two reps is incomplete', () => {
    expect(countScreen('scr_ohs', squat(2, 1)).complete).toBe(false);
  });
});
