import { describe, it, expect } from 'vitest';
import { YARD, normLen, rank, standOnLine, virtualCones, xPerMeter } from '../calibrate';
import { calFromPoints } from '../../components/dashboard/viewport/CalibrateAssist';

describe('calibration helpers', () => {
  it('measures a ruler in frame heights, like SprintLab', () => {
    // 16:9 frame, horizontal line half the width long
    expect(normLen({ x: 0.25, y: 0.5 }, { x: 0.75, y: 0.5 }, 16 / 9)).toBeCloseTo(0.5 * 16 / 9);
    const c = calFromPoints({ x: 0.25, y: 0.5 }, { x: 0.75, y: 0.5 }, 10, 16 / 9);
    expect(c.pixelsPerMeter).toBeCloseTo((0.5 * 16 / 9) / 10);
    expect(c.lineAngleDeg).toBeCloseTo(0);
  });
  it('places virtual cones every 5 yd from the start, in the run direction', () => {
    const perM = xPerMeter({ x: 0.1, y: 0.8 }, { x: 0.9, y: 0.8 }, 20 * YARD, 16 / 9); // 20 yd across 80% of the width
    const cones = virtualCones({ x: 0.1, y: 0.8 }, perM, 'ltr', 5);
    expect(cones.map((c) => c.yd)).toEqual([0, 5, 10, 15, 20]);
    expect(cones[4].x).toBeCloseTo(0.9);
    const back = virtualCones({ x: 0.9, y: 0.8 }, perM, 'rtl', 10);
    expect(back.map((c) => c.yd)).toEqual([0, 10, 20]);
    expect(back[2].x).toBeCloseTo(0.1);
  });
  it('stand-on-line puts the ruler on the start height', () => {
    const l = standOnLine({ x: 0.2, y: 0.6 }, { x: 0.7, y: 0.55 }, 9.144);
    expect(l.b).toEqual({ x: 0.7, y: 0.6 });
  });
  it('ranks sure cones at the athlete depth first, and drops ones that disagree with height', () => {
    const base = { a: { x: 0, y: 0 }, b: { x: 1, y: 0 }, meters: 1 };
    const r = rank([
      { ...base, kind: 'court_lines', label: 'far line', confidence: 0.9, atDepth: false },
      { ...base, kind: 'cones', label: 'cones', confidence: 0.8, atDepth: true },
      { ...base, kind: 'cones', label: 'bad', confidence: 0.95, atDepth: true, heightGap: 0.3 },
    ]);
    expect(r[0].label).toBe('cones');
    expect(r[2].label).toBe('bad');
  });
});
