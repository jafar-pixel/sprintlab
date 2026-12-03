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
