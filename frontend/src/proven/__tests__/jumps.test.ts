import { describe, expect, it } from 'vitest';
import { testById } from '../battery';
import { buildJumpReport } from '../jumps';
import { LEG_TRUNK_FRACTION } from '../analysis';

describe('jump reports', () => {
  it('hops: reps, best and average RSI from rebounds only', () => {
    const r = buildJumpReport(testById('hops'), 'A', 120, {
      source: 'Kinemotion',
      hops: {
        reps: 3,
        list: [
          { rep: 1, takeoff_frame: 10, landing_frame: 58, flight_ms: 400, contact_ms: null, height_cm: 19.6, rsi: null },
          { rep: 2, takeoff_frame: 82, landing_frame: 130, flight_ms: 400, contact_ms: 200, height_cm: 19.6, rsi: 0.98 },
          { rep: 3, takeoff_frame: 154, landing_frame: 202, flight_ms: 380, contact_ms: 260, height_cm: 17.7, rsi: 0.68 },
        ],
      },
    }, null);
    const v = Object.fromEntries(r.metrics.map((m) => [m.label, m.value]));
    expect(v['Reps']).toBe('3');
    expect(v['Best RSI']).toBe('0.98');
    expect(v['Average RSI']).toBe('0.83');
    expect(r.reps).toHaveLength(3);
    expect(r.flags.some((f) => f.message.startsWith('Hop 3'))).toBe(true);
  });

  it('broad jump needs height, then scales pixels to metres', () => {
    const j = { source: 'Kinemotion', body_px: 550, broad: { distance_px: 829, flight_ms: 500, takeoff_frame: 120, landing_frame: 180 } };
    expect(buildJumpReport(testById('broad'), 'A', 120, j, null).metrics).toHaveLength(0);
    const r = buildJumpReport(testById('broad'), 'A', 120, j, 1.8);
    const ppm = 550 / (LEG_TRUNK_FRACTION * 1.8);
    expect(r.data.distanceM).toBeCloseTo(829 / ppm, 2);
  });
});
