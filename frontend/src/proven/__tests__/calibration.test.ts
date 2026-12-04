import { describe, it, expect } from 'vitest';
import { assumedPpm, calFromPpm } from '../useProvenFlow';

describe('every-test calibration', () => {
  it('turns a px-per-metre scale into a SprintLab calibration', () => {
    const c = calFromPpm(200, 1920, 1080);
    expect(c.pixelsPerMeter).toBeCloseTo(200 / 1080);
    // the line is 1 m long in pose px
    expect((c.lineEnd.x - c.lineStart.x) * 1920).toBeCloseTo(200);
    expect(c.realMeters).toBe(1);
  });
  it('assumes the zone fills 80% of the frame when calibration is skipped', () => {
    expect(assumedPpm(1000, 10)).toBeCloseTo(80);
    expect(assumedPpm(1000, 0)).toBeCloseTo(800);
  });
});
