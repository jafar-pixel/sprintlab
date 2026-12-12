import { describe, expect, it } from 'vitest';
import { parseDose } from '../trainingPlan';
import { sensorForSet } from '../trainingData';
import type { SensorSummary } from '../sensors';

describe('dose text', () => {
  it('reads sets, target and unit', () => {
    expect(parseDose('3 × 8 each')).toEqual({ sets: 3, target: 8, unit: 'reps', perSide: true });
    expect(parseDose('4 × 20 m')).toMatchObject({ sets: 4, target: 20, unit: 'm' });
    expect(parseDose('3 × 30 s')).toMatchObject({ sets: 3, target: 30, unit: 's' });
    expect(parseDose('12 min')).toMatchObject({ sets: 1, target: 720, unit: 's' });
    expect(parseDose('3x5')).toMatchObject({ sets: 3, target: 5, unit: 'reps' });
  });
});

describe('sensor data for a set', () => {
  const t0 = 1_000_000;
  const s = {
    t0, devices: ['hr'], hr: null, back: undefined,
    hr_samples: [[5, 100], [10, 120], [15, 150], [30, 110]],
    motion: { reps: [{ start: 9 }, { start: 12 }, { start: 14 }, { start: 31 }] },
  } as unknown as SensorSummary;
  it('keeps only the reps and heart rate inside the set', () => {
    expect(sensorForSet(s, t0 + 8000, t0 + 16000)).toEqual({ reps: 3, hr_avg: 135, hr_peak: 150 });
  });
  it('is empty outside any data', () => {
    expect(sensorForSet(s, t0 + 40000, t0 + 50000)).toBeNull();
    expect(sensorForSet(null, 0, 1)).toBeNull();
  });
});
