import { describe, expect, it } from 'vitest';
import { analyzeClip, stepsOf, travelDirection } from '../analysis';
import { measure } from '../pose';
import type { PoseTrack } from '../pose';

/** Stick runner moving right; `reach` puts the landing foot ahead of the hip. */
function runner({ n = 90, fps = 30, speed = 0.2, reach = 0, dir = 1 } = {}): PoseTrack {
  const frames = Array.from({ length: n }, (_, i) => {
    const t = i / fps, x = 0.2 + dir * speed * t + (dir < 0 ? 0.6 : 0);
    const k = new Array(33 * 3).fill(0);
    const put = (j: number, px: number, py: number) => { k[j * 3] = px; k[j * 3 + 1] = py; k[j * 3 + 2] = 0.95; };
    const s = Math.sin(2 * Math.PI * 2 * t);
    put(0, x, 0.2); put(11, x - 0.01, 0.3); put(12, x + 0.01, 0.3);
    put(23, x - 0.01, 0.5); put(24, x + 0.01, 0.5);
    put(25, x + dir * 0.04 * s, 0.62); put(26, x - dir * 0.04 * s, 0.62);
    put(27, x + dir * (0.02 + reach) * s, 0.74 + 0.02 * Math.max(0, s)); put(28, x - dir * (0.02 + reach) * s, 0.74 + 0.02 * Math.max(0, -s));
    return { t: +t.toFixed(3), k };
  });
  return { fps, w: 1000, h: 1000, frames, model: 'test' };
}

describe('clip analysis (no assessment needed)', () => {
  it('knows which way the athlete runs', () => {
    expect(travelDirection(runner())).toBe(1);
    expect(travelDirection(runner({ dir: -1 }))).toBe(-1);
  });
  it('finds steps with side, contact time and foot placement', () => {
    const st = stepsOf(runner());
    expect(st.length).toBeGreaterThanOrEqual(4);
    expect(new Set(st.map((s) => s.side)).size).toBe(2);
    expect(st.every((s) => s.contactMs == null || s.contactMs >= 33)).toBe(true);
  });
  it('flags overstriding with the times to look at', () => {
    const tr = runner({ reach: 0.12 });
    const a = analyzeClip(tr, measure(tr, 1.8));
    const f = a.findings.find((x) => x.key === 'overstride');
    expect(f).toBeTruthy();
    expect(f!.times.length).toBeGreaterThan(0);
    expect(a.numbers.foot_ahead_pct).toBeGreaterThan(18);
  });
  it('does not flag a foot landing under the hip', () => {
    const tr = runner({ reach: 0 });
    expect(analyzeClip(tr, measure(tr, 1.8)).findings.find((x) => x.key === 'overstride')).toBeUndefined();
  });
});
