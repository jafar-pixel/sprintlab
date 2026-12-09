import { describe, it, expect } from 'vitest';
import { zonesFor, zoneWindows, zoneStats } from '../zones';
import { setupById } from '../testSetups';

describe('zonesFor', () => {
  it('30 m acceleration: zone 1 (0–10) and zone 2 (10–30)', () => {
    expect(zonesFor(setupById('accel30m')).map((z) => [z.id, z.fromM, z.toM])).toEqual([['z1', 0, 10], ['z2', 10, 30]]);
  });
  it('40 yd adds zone 3 after 30 m', () => {
    expect(zonesFor(setupById('yd40')).map((z) => z.id)).toEqual(['z1', 'z2', 'z3']);
  });
  it('accel-decel: acceleration to the brake line, then deceleration', () => {
    expect(zonesFor(setupById('accelDecel')).map((z) => z.id)).toEqual(['z1', 'z4']);
  });
  it('30 m fly: max velocity only', () => {
    expect(zonesFor(setupById('fly30')).map((z) => z.id)).toEqual(['z3']);
  });
  it('no test: a standing-start sprint, 0–10 and 10–30', () => {
    expect(zonesFor(null).map((z) => z.id)).toEqual(['z1', 'z2']);
  });
});

describe('zoneWindows without a lane', () => {
  const plan = zonesFor(null);
  it('run only: zone 1 starts at the run, the coach must mark 10 m', () => {
    const w = zoneWindows({ plan, tr: null, fit: null, setup: null, run: [4.5, 7.8], cuts: [] });
    expect(w[0]).toMatchObject({ t0: 4.5, t1: null, source: 'run' });
    expect(w[1]).toMatchObject({ t0: null, source: 'none' });
  });
  it('the 10 m line marked: zone 1 to the mark, zone 2 from it to the end of the run', () => {
    const w = zoneWindows({ plan, tr: null, fit: null, setup: null, run: [4.5, 7.8], cuts: [{ m: 10, t: 6.1 }] });
    expect(w.map((z) => [z.t0, z.t1, z.source])).toEqual([[4.5, 6.1, 'marked'], [6.1, 7.8, 'marked']]);
  });
});

describe('zoneStats', () => {
  it('counts the zone steps, rate, contact and air time; no time or length without a lane', () => {
    const tr: any = { fps: 30, w: 1280, h: 720, model: 'x', frames: Array.from({ length: 300 }, (_, i) => ({ t: i / 30, k: null })) };
    const steps: any[] = [0, 0.25, 0.5, 0.75, 1.0].map((t, i) => ({ t: 5 + t, side: i % 2 ? 'R' : 'L', contactMs: 150, footAheadPct: null, kneeAtStrike: null, x: null, y: null }));
    const st = zoneStats(tr, steps, { id: 'z1', fromM: 0, toM: 10, t0: 5, t1: 6, source: 'marked' }, 1, false);
    const g = (k: string) => st.find((s) => s.key === k)?.value;
    expect(g('steps')).toBe('5');
    expect(g('rate')).toBe('4.00 steps/s');
    expect(g('contact')).toBe('150 ms');
    expect(g('flight')).toBe('100 ms');
    expect(g('time')).toBeUndefined();
    expect(g('stepLen')).toBeUndefined();
  });
});
