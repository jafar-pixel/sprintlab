import { describe, expect, it } from 'vitest';
import { coverage, crossingTime, gateMetrics, mergeContacts, splits, TRIGGER } from '../gates';
import type { GateContact, GateRun } from '../gates';

describe('camera gates', () => {
  it('coverage counts rows that changed from the empty lane', () => {
    const base = new Float32Array(10).fill(100);
    const rows = new Float32Array(10).fill(100);
    rows.fill(30, 0, 4);
    expect(coverage(rows, base)).toBeCloseTo(0.4);
  });

  it('crossing time is interpolated between frames', () => {
    const t = crossingTime(1.0, 0.1, 1.005, 0.5);
    expect(t).toBeCloseTo(1.0 + 0.005 * ((TRIGGER - 0.1) / 0.4), 6);
  });

  it('merges a contact seen by two gates', () => {
    const cs: GateContact[] = [
      { foot: 'left', on: 1.0, off: 1.1, gate: 10 },
      { foot: 'left', on: 1.02, off: 1.11, gate: 20 },
      { foot: 'right', on: 1.25, off: 1.34, gate: 20 },
    ];
    expect(mergeContacts(cs)).toHaveLength(2);
  });

  it('40 yd: splits with steps and frequency, 40 time from the start gate', () => {
    // start gate at 3.00; contacts every 0.22 s from 3.30
    const contacts: GateContact[] = [];
    for (let k = 0, t = 3.3; t < 8.2; k++, t += 0.22) contacts.push({ foot: k % 2 ? 'right' : 'left', on: t, off: t + 0.1, gate: 0 });
    const run: GateRun = {
      profile: '40yd', source: 'gates', times: { 0: 3.0, 10: 4.75, 20: 5.95, 30: 7.0, 40: 8.05 },
      fps: {}, contacts, stepsStatus: 'done', at: '',
    };
    const sp = splits(run);
    expect(sp.map((x) => +x.s.toFixed(2))).toEqual([1.75, 1.2, 1.05, 1.05]);
    expect(sp[1].steps).toBe(contacts.filter((c) => c.on >= 4.75 && c.on < 5.95).length);
    expect(sp[1].freq).toBeCloseTo(sp[1].steps! / 1.2, 5);
    const { data, metrics } = gateMetrics(run);
    expect(data.total).toBeCloseTo(5.05, 3);
    expect(data.fly20).toBeCloseTo(2.25, 3);
    expect(metrics.find((m) => m.label === 'Top speed')?.note).toContain('20–30');
  });

  it('30 m fly from entered times', () => {
    const run: GateRun = { profile: 'fly30', source: 'manual', times: { 0: 0, 10: 1.0, 20: 1.98, 30: 2.95 }, fps: {}, contacts: null, stepsStatus: 'none', at: '' };
    const { data } = gateMetrics(run);
    expect(data.total).toBeCloseTo(2.95, 3);
    expect(splits(run)[0].steps).toBeNull();
  });
});
