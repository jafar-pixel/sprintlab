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
