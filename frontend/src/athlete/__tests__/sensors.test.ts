import { describe, expect, it } from 'vitest';
import { decodeImu, hrMaxFor, parseHeartRate, stepsFromAccel, summarizeHr } from '../sensors';

const dv = (bytes: number[]) => new DataView(new Uint8Array(bytes).buffer);

describe('sensors', () => {
  it('reads standard Bluetooth heart rate packets (8-bit, 16-bit, RR)', () => {
    expect(parseHeartRate(dv([0x00, 72])).bpm).toBe(72);
    expect(parseHeartRate(dv([0x01, 0x2c, 0x01])).bpm).toBe(300);
    const r = parseHeartRate(dv([0x10, 150, 0x00, 0x02])); // RR 512/1024 s
    expect(r.bpm).toBe(150);
    expect(r.rr).toEqual([500]);
  });
  it('summarizes heart rate: avg, peak, zones, recovery', () => {
    const s = [...Array.from({ length: 60 }, (_, i) => ({ t: i, bpm: 120 + i })), ...Array.from({ length: 61 }, (_, i) => ({ t: 60 + i, bpm: 179 - i }))];
    const h = summarizeHr(s, hrMaxFor(16))!;
    expect(hrMaxFor(16)).toBe(197);
    expect(h.max).toBe(179);
    expect(h.recovery_60s).toBe(59);
    expect(h.zones_s.reduce((a, b) => a + b, 0)).toBe(120);
  });
  it('counts steps and cadence from motion', () => {
    const s = Array.from({ length: 400 }, (_, i) => { const t = i / 100; return { t, g: 1 + 1.2 * Math.max(0, Math.sin(2 * Math.PI * 3 * t)) }; });
    const m = stepsFromAccel(s);
    expect(m.steps).toBe(12);
    expect(m.cadence_spm).toBe(180);
  });
  it('decodes a 3-axis motion packet', () => {
    const v = new DataView(new ArrayBuffer(6));
    v.setInt16(0, 0, true); v.setInt16(2, 0, true); v.setInt16(4, 4096, true);
    expect(decodeImu(v)?.g).toBeCloseTo(1);
  });
});

import { decodeWitMotion, summarizeBack } from '../sensors';
describe('WitMotion BLE frames', () => {
  const frame = (vals: number[]) => { const b = new DataView(new ArrayBuffer(20)); b.setUint8(0, 0x55); b.setUint8(1, 0x61); vals.forEach((x, i) => b.setInt16(2 + i * 2, x, true)); return b; };
  it('decodes accel (±16 g), gyro (±2000 °/s) and angles (±180°)', () => {
    const [s] = decodeWitMotion(frame([0, 0, 2048, 16384, 0, 0, 0, 8192, -16384]));
    expect(s.az).toBeCloseTo(1); expect(s.g).toBeCloseTo(1);
    expect(s.gx).toBeCloseTo(1000); expect(s.pitch).toBeCloseTo(45); expect(s.yaw).toBeCloseTo(-90);
  });
  it('reads every frame in one notification', () => {
    const a = frame([2048, 0, 0, 0, 0, 0, 0, 0, 0]), b = frame([0, 4096, 0, 0, 0, 0, 0, 0, 0]);
    const both = new Uint8Array(40); both.set(new Uint8Array(a.buffer), 0); both.set(new Uint8Array(b.buffer), 20);
    const xs = decodeWitMotion(new DataView(both.buffer));
    expect(xs).toHaveLength(2); expect(xs[1].g).toBeCloseTo(2);
  });
});
describe('lower-back sensor', () => {
  it('measures trunk lean from the standing position', () => {
    const still = Array.from({ length: 20 }, (_, i) => ({ t: i * 0.01, g: 1, pitch: 80 }));
    const run = Array.from({ length: 40 }, (_, i) => ({ t: 1 + i * 0.01, g: i % 2 ? 2.2 : 0.5, pitch: 80 - 35 }));
    expect(summarizeBack([...still, ...run])?.trunk_lean_deg).toBe(35);
  });
});

import { findReps, restState } from '../sensors';
describe('reps in training', () => {
  // a sprint: foot strikes every `dt` seconds, `n` of them, starting at t0 (200 Hz samples)
  const sprint = (t0: number, n: number, dt: number) => {
    const out: { t: number; g: number }[] = [];
    for (let k = 0; k < n * dt * 200; k++) { const t = t0 + k / 200; const ph = ((t - t0) % dt) / dt; out.push({ t, g: ph < 0.05 ? 3 - ph * 20 : 1 }); }
    return out;
  };
  const still = (t0: number, s: number) => Array.from({ length: s * 200 }, (_, k) => ({ t: t0 + k / 200, g: 1 }));
  it('finds each sprint as a rep with steps and step rate', () => {
    const shin = [...still(0, 2), ...sprint(2, 12, 0.25), ...still(5, 60), ...sprint(65, 12, 0.25)];
    const reps = findReps(shin, [], []);
    expect(reps).toHaveLength(2);
    expect(reps[0].steps).toBe(12);
    expect(reps[0].step_rate).toBe(240);
  });
  it('flags a rep whose step rate drops 6% or more below the best rep of the set', () => {
    const shin = [...still(0, 2), ...sprint(2, 12, 0.25), ...still(5, 60), ...sprint(65, 12, 0.28)];
    const [a, b] = findReps(shin, [], []);
    expect(a.drop_pct).toBeNull();
    expect(b.drop_pct).toBe(11);
    expect(b.tired).toBe(true);
  });
  it('compares only within the same set', () => {
    const shin = [...still(0, 2), ...sprint(2, 12, 0.25), ...still(5, 60), ...sprint(65, 12, 0.28)];
    const [, b] = findReps(shin, [], [], [30]);
    expect(b.set).toBe(2);
    expect(b.drop_pct).toBeNull();
  });
  it('gives heart rate at the start of each rep, and says when rest is done', () => {
    const shin = [...still(0, 2), ...sprint(2, 12, 0.25)];
    const hr = [{ t: 1, bpm: 98 }, { t: 3, bpm: 150 }, { t: 6, bpm: 171 }, { t: 70, bpm: 118 }];
    expect(findReps(shin, [], hr)[0].hr_start).toBe(98);
    expect(restState(hr, 5, 70, 120)).toMatchObject({ resting_s: 65, bpm: 118, ready: true });
    expect(restState(hr.slice(0, 3), 5, 20, 120).ready).toBe(false);
  });
});
