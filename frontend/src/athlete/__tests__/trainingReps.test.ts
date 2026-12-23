import { describe, expect, it } from 'vitest';
import { countTurns, findReps, flights, modeOfCategory } from '../trainingReps';
import { restState } from '../sensors';

const HZ = 200;
const still = (t0: number, s: number) => Array.from({ length: s * HZ }, (_, k) => ({ t: t0 + k / HZ, g: 1 }));
// a sprint: a foot strike every `dt` seconds, `n` of them
const sprint = (t0: number, n: number, dt: number) => Array.from({ length: Math.round(n * dt * HZ) }, (_, k) => { const t = t0 + k / HZ; const ph = ((t - t0) % dt) / dt; return { t, g: ph < 0.05 ? 3 - ph * 20 : 1 }; });
// a series of jumps: `n` jumps, `flight` s in the air, `contact` s on the ground between them
const hops = (t0: number, n: number, flight: number, contact: number) => {
  const out: { t: number; g: number }[] = [];
  let t = t0;
  for (let j = 0; j < n; j++) {
    for (let k = 0; k < contact * HZ; k++) out.push({ t: (t += 1 / HZ), g: k < 0.03 * HZ ? 4 : 1.6 });
    for (let k = 0; k < flight * HZ; k++) out.push({ t: (t += 1 / HZ), g: 0.05 });
  }
  out.push({ t: (t += 1 / HZ), g: 4 });
  return out;
};
const at = (t: number, mode: 'sprint' | 'plyo' | 'agility' | 'lift' | 'rhythm' | 'landing' | 'hold' | 'conditioning') => [{ t, mode }];

describe('kind of work from the drill', () => {
  it('reads the drill-library categories', () => {
    expect(modeOfCategory('Plyometric')).toBe('plyo');
    expect(modeOfCategory('Agility')).toBe('agility');
    expect(modeOfCategory('Squat')).toBe('lift');
    expect(modeOfCategory('Olympic')).toBe('lift');
    expect(modeOfCategory('Acceleration')).toBe('sprint');
    expect(modeOfCategory('Warm-up')).toBeNull();
  });
});

describe('sprint reps', () => {
  it('finds each sprint with steps and step rate', () => {
    const shin = [...still(0, 2), ...sprint(2, 12, 0.25), ...still(5, 60), ...sprint(65, 12, 0.25)];
    const reps = findReps(shin, [], []);
    expect(reps).toHaveLength(2);
    expect(reps[0].metrics.steps).toBe(12);
    expect(reps[0].metrics.step_rate).toBe(240);
  });
  it('flags a rep 6% or more below the best rep of the set, only within the set', () => {
    const shin = [...still(0, 2), ...sprint(2, 12, 0.25), ...still(5, 60), ...sprint(65, 12, 0.28)];
    const [, b] = findReps(shin, [], []);
    expect(b.drop_pct).toBe(11);
    expect(b.tired).toBe(true);
    const [, b2] = findReps(shin, [], [], [30]);
    expect(b2.set).toBe(2);
    expect(b2.drop_pct).toBeNull();
  });
  it('gives heart rate at the start of each rep, and says when rest is done', () => {
    const shin = [...still(0, 2), ...sprint(2, 12, 0.25)];
    const hr = [{ t: 1, bpm: 98 }, { t: 3, bpm: 150 }, { t: 6, bpm: 171 }, { t: 70, bpm: 118 }];
    expect(findReps(shin, [], hr)[0].hr_start).toBe(98);
    expect(restState(hr, 5, 70, 120)).toMatchObject({ resting_s: 65, bpm: 118, ready: true });
  });
});

describe('jumps and plyos', () => {
  it('times each flight', () => {
    const f = flights([...still(0, 1), ...hops(1, 3, 0.5, 0.2)]);
    expect(f).toHaveLength(3);
    expect(f[0].land - f[0].off).toBeCloseTo(0.5, 1);
  });
  it('gives height, ground contact and RSI per jump in a series', () => {
    const back = [...still(0, 2), ...hops(2, 4, 0.5, 0.2)];
    const reps = findReps([], back, [], [], at(0, 'plyo'));
    expect(reps).toHaveLength(4);
    expect(reps[0].metrics.height_cm).toBeCloseTo(30.7, 0); // 9.81 × 0.5² / 8
    expect(reps[0].metrics.contact_ms).toBeNull();
    expect(reps[1].metrics.contact_ms).toBeCloseTo(200, -1);
    expect(reps[1].metrics.rsi).toBeCloseTo(1.53, 1);
  });
  it('flags jumps 10% or more below the best', () => {
    const back = [...still(0, 2), ...hops(2, 3, 0.5, 0.2), ...hops(4.2, 2, 0.4, 0.3)];
    const reps = findReps([], back, [], [], at(0, 'plyo'));
    expect(reps[reps.length - 1].tired).toBe(true);
  });
});

describe('agility', () => {
  it('counts cuts from heading changes', () => {
    const back = Array.from({ length: 6 * HZ }, (_, k) => { const t = k / HZ; const yaw = t < 2 ? 0 : t < 4 ? 180 : 90; return { t, g: 1, yaw: yaw > 180 ? yaw - 360 : yaw, gz: t > 1.95 && t < 2.05 ? 600 : 0 }; });
    expect(countTurns(back)).toEqual({ turns: 2, rate: 600 });
  });
});

describe('lifts', () => {
  it('counts each rep from the drive phase and times it', () => {
    const back: { t: number; g: number }[] = [];
    for (let k = 0; k < 12 * HZ; k++) { const t = k / HZ; back.push({ t, g: t < 2 ? 1 : 1 + 0.35 * Math.max(0, Math.sin(((t - 2) / 2.5) * 2 * Math.PI)) }); }
    const reps = findReps([], back, [], [], at(0, 'lift'));
    expect(reps).toHaveLength(4);
    expect(reps[1].metrics.rep_s).toBeCloseTo(2.5, 1);
    expect(reps[0].metrics.drive_g).toBeGreaterThan(0.3);
  });
  it('switches detector when the work changes mid-session', () => {
    const shin = [...still(0, 2), ...sprint(2, 12, 0.25), ...still(5, 20)];
    const back = [...still(0, 25), ...hops(25, 3, 0.5, 0.2)];
    const reps = findReps(shin, back, [], [], [{ t: 0, mode: 'sprint' }, { t: 20, mode: 'plyo' }]);
    expect(reps.map((r) => r.mode)).toEqual(['sprint', 'plyo', 'plyo', 'plyo']);
  });
});

import lib from '../drillLibrary.json';
import { modeOfDrill, stickTime } from '../trainingReps';
describe('a detector for every drill', () => {
  it('covers all 307 drills (warm-up and mobility track heart rate only)', () => {
    const drills = lib as { name: string; cat: string }[];
    for (const d of drills) {
      const m = modeOfDrill(d.name, d.cat);
      if (/^(warm|mobility)/i.test(d.cat)) expect(m).toBeNull(); else expect(m, d.name).not.toBeNull();
    }
  });
  it('picks the right detector by drill', () => {
    expect(modeOfDrill('A-Skip', 'Sprint')).toBe('rhythm');
    expect(modeOfDrill('Max-Velocity Wickets', 'Sprint')).toBe('rhythm');
    expect(modeOfDrill('Flying 20-30', 'Sprint')).toBe('sprint');
    expect(modeOfDrill('Depth Jump', 'Plyometric')).toBe('plyo');
    expect(modeOfDrill('Snap-Down', 'Plyometric')).toBe('landing');
    expect(modeOfDrill('Copenhagen Plank', 'Strength')).toBe('hold');
    expect(modeOfDrill("Farmer's Walk (50+ lbs)", 'Accessory')).toBe('carry');
    expect(modeOfDrill('Jump Squats', 'Plyometric')).toBe('plyo');
    expect(modeOfDrill('Hex Bar Squat Jumps', 'Plyometric')).toBe('plyo');
    expect(modeOfDrill('Med-Ball Scoop Toss → 10 m Sprint', 'Plyometric')).toBe('throw');
    expect(modeOfDrill('400 Meters', 'Conditioning')).toBe('conditioning');
    expect(modeOfDrill('Back Squat', 'Squat')).toBe('lift');
  });
});

describe('rhythm drills', () => {
  it('scores how even the contacts are', () => {
    const even = Array.from({ length: 4 * HZ }, (_, k) => { const t = k / HZ; return { t, g: (t % 0.3) < 0.015 ? 1.6 : 1 }; });
    const [r] = findReps(even, [], [], [], at(0, 'rhythm'));
    expect(r.metrics.even_pct).toBeGreaterThan(90);
    expect(r.metrics.rate).toBeCloseTo(200, -1);
  });
});

describe('landings', () => {
  it('times how long the landing takes to stick', () => {
    const s = [...still(0, 1), ...Array.from({ length: HZ }, (_, k) => ({ t: 1 + k / HZ, g: k === 0 ? 5 : k < 0.25 * HZ ? 1.5 : 1 }))];
    expect(stickTime(s, 1)).toBeCloseTo(0.25, 1);
    const [r] = findReps([], [...s, ...still(2, 2)], [], [], at(0, 'landing'));
    expect(r.metrics.impact_g).toBe(5);
  });
});

describe('holds', () => {
  it('times a hold away from the standing position', () => {
    const back = [...Array.from({ length: 2 * HZ }, (_, k) => ({ t: k / HZ, g: 1, pitch: 0 })), ...Array.from({ length: 10 * HZ }, (_, k) => ({ t: 2 + k / HZ, g: 1, pitch: 80 })), ...Array.from({ length: HZ }, (_, k) => ({ t: 12 + k / HZ, g: 1, pitch: 0 }))];
    const [r] = findReps([], back, [], [], at(0, 'hold'));
    expect(r.metrics.hold_s).toBeCloseTo(10, 0);
    expect(r.metrics.angle_deg).toBe(80);
    expect(r.metrics.steady_pct).toBe(100);
  });
});

describe('conditioning and carries', () => {
  it('times each run', () => {
    const shin = [...still(0, 2), ...sprint(2, 40, 0.3), ...still(14, 30)];
    const [r] = findReps(shin, [], [], [], at(0, 'conditioning'));
    expect(r.metrics.steps).toBe(40);
    expect(r.metrics.time_s).toBeCloseTo(11.7, 0);
  });
});
