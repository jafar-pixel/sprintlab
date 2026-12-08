import { describe, expect, it } from 'vitest';
import { fitLane } from '../lanecal';

/** A pinhole camera looking at the lane at an angle: where a point at `m` metres shows in the picture. */
function camera(angleDeg: number, distM = 9, fovDeg = 69, centreM = 4.57) {
  const f = 0.5 / Math.tan((fovDeg * Math.PI) / 360); // focal length in picture widths
  const a = (angleDeg * Math.PI) / 180;
  return (m: number) => {
    // lane point relative to the camera, rotated by the camera's yaw
    const X = m - centreM, Z = distM;
    const xc = X * Math.cos(a) - Z * Math.sin(a), zc = X * Math.sin(a) + Z * Math.cos(a);
    return 0.5 + (f * xc) / zc;
  };
}

describe('lane calibration from cones', () => {
  it('two cones: a straight scale', () => {
    const fit = fitLane([{ x: 0.2, y: 0.7, m: 0 }, { x: 0.8, y: 0.7, m: 9.144 }])!;
    expect(fit.toM(0.5)).toBeCloseTo(4.572);
    expect(fit.grade).toBe('unchecked');
  });

  it('camera square to the lane: every cone exact', () => {
    const P = camera(0);
    const cones = [0, 2.286, 4.572, 6.858, 9.144].map((m) => ({ x: P(m), y: 0.7, m }));
    const fit = fitLane(cones)!;
    expect(fit.checkCm!).toBeLessThan(1);
    expect(fit.grade).toBe('excellent');
  });

  it('camera turned 12°: a two-cone scale is off in the middle, the perspective fit is not', () => {
    const P = camera(12);
    const two = fitLane([{ x: P(0), y: 0.7, m: 0 }, { x: P(9.144), y: 0.7, m: 9.144 }])!;
    expect(Math.abs(two.toM(P(4.572)) - 4.572)).toBeGreaterThan(0.1); // > 10 cm wrong mid-lane
    const fit = fitLane([0, 2.286, 4.572, 6.858, 9.144].map((m) => ({ x: P(m), y: 0.7, m })))!;
    expect(fit.kind).toBe('perspective');
    expect(Math.abs(fit.toM(P(3.3)) - 3.3)).toBeLessThan(0.01);
    expect(fit.grade).toBe('excellent');
    expect(fit.toX(4.572)).toBeCloseTo(P(4.572), 4);
  });

  it('catches a wrong distance typed for a cone', () => {
    const P = camera(5);
    const cones = [0, 2.286, 4.572, 6.858, 9.144].map((m) => ({ x: P(m), y: 0.7, m }));
    cones[2].m = 5.0; // typed 5.0 instead of 4.572
    const fit = fitLane(cones)!;
    expect(fit.grade).toBe('check');
  });

  it('tap error of a few pixels stays within a few centimetres', () => {
    const P = camera(8);
    const jitter = [0.0012, -0.001, 0.0008, -0.0011, 0.0009]; // ~2 px on a 1920 picture
    const fit = fitLane([0, 2.286, 4.572, 6.858, 9.144].map((m, i) => ({ x: P(m) + jitter[i], y: 0.7, m })))!;
    expect(fit.checkCm!).toBeLessThan(10);
  });
});
