import { describe, it, expect } from 'vitest';
import { detectDirection, findCrossing, contactFlags, buildReport, bodyScalePxPerMeter, parseHeight, LEG_TRUNK_FRACTION } from '../analysis';

describe('parseHeight', () => {
  it('reads common height formats', () => {
    expect(parseHeight('70')).toBeCloseTo(1.778, 3);
    expect(parseHeight(`5'10`)).toBeCloseTo(1.778, 3);
    expect(parseHeight(`5' 10"`)).toBeCloseTo(1.778, 3);
    expect(parseHeight('5-10')).toBeCloseTo(1.778, 3);
    expect(parseHeight('178cm')).toBeCloseTo(1.78, 3);
    expect(parseHeight('1.78m')).toBeCloseTo(1.78, 3);
    expect(parseHeight('abc')).toBeNull();
  });
});

describe('bodyScalePxPerMeter', () => {
  it('recovers the scale from a side-on standing skeleton', () => {
    const H = 1.8, ppm = 200; // 200 px per metre
    const y = (frac: number) => 1000 - frac * H * ppm;
    const kp = Array.from({ length: 17 }, () => ({ x: 500, y: 0, score: 0 }));
    const set = (i: number, frac: number) => { kp[i] = { x: 500, y: y(frac), score: 0.9 }; };
    set(5, 0.818); set(6, 0.818); set(11, 0.53); set(12, 0.53);
    set(13, 0.285); set(14, 0.285); set(15, 0.039); set(16, 0.039);
    const got = bodyScalePxPerMeter(() => kp, 30, H);
    expect(got).toBeCloseTo(ppm, 3);
    expect(LEG_TRUNK_FRACTION).toBeCloseTo(0.779, 3);
  });
  it('refuses without a valid height', () => {
    expect(bodyScalePxPerMeter(() => [], 30, 0)).toBeNull();
  });
});
import type { GroundContactEvent } from '../../components/dashboard/useSprintMetrics';

const contact = (foot: 'left' | 'right', contactFrame: number, ct = 0.1, extra: Partial<GroundContactEvent> = {}): GroundContactEvent => ({
  foot,
  contactFrame,
  liftFrame: contactFrame + Math.round(ct * 240),
  contactTime: ct,
  flightTimeBefore: 0.12,
  contactSite: { x: 0, y: 0 },
  comAtContact: { x: 0, y: 0 },
  comDistance: 0,
  stepLength: 1.5,
  stepFrequency: 4.5,
  ...extra,
});

// Athlete moving right at 10 px/frame from x=100, y=300.
const comLtr = Array.from({ length: 100 }, (_, i) => ({ x: 100 + i * 10, y: 300 }));

describe('detectDirection', () => {
  it('finds left-to-right and right-to-left', () => {
    expect(detectDirection(comLtr)).toBe('ltr');
    expect(detectDirection([...comLtr].reverse())).toBe('rtl');
  });
  it('ignores frames with no pose (0,0)', () => {
    const com = [{ x: 0, y: 0 }, { x: 0, y: 0 }, ...comLtr];
    expect(detectDirection(com)).toBe('ltr');
  });
});

describe('findCrossing', () => {
  it('interpolates the sub-frame crossing', () => {
    // x = 100 + 10i crosses 555 at i = 45.5
    expect(findCrossing(comLtr, 555, 'ltr')).toBeCloseTo(45.5, 5);
  });
  it('skips missing frames without a false crossing', () => {
    const com = comLtr.map((p, i) => (i === 40 ? { x: 0, y: 0 } : p));
    expect(findCrossing(com, 505, 'ltr')).toBeCloseTo(40.5, 5);
  });
  it('returns null when never crossed', () => {
    expect(findCrossing(comLtr, 5000, 'ltr')).toBeNull();
  });
});

describe('contactFlags', () => {
  it('flags the same foot twice (missed step)', () => {
    const c = [contact('left', 10), contact('right', 40), contact('right', 70), contact('left', 100)];
    const flags = contactFlags(c, 240, 0, 200, 0.4);
    expect(flags.some((f) => f.message.includes('twice in a row'))).toBe(true);
  });
  it('flags a long gap between alternating touchdowns', () => {
    const c = [contact('left', 10), contact('right', 40), contact('left', 70), contact('right', 160), contact('left', 190)];
    const flags = contactFlags(c, 240, 0, 200, 0.4);
    expect(flags.some((f) => f.message.includes('Long gap'))).toBe(true);
  });
  it('passes a clean alternating sequence', () => {
    const c = [contact('left', 10), contact('right', 40), contact('left', 70), contact('right', 100)];
    expect(contactFlags(c, 240, 0, 200, 0.4)).toEqual([]);
  });
  it('flags implausible contact times', () => {
    const c = [contact('left', 10, 0.03), contact('right', 40)];
    expect(contactFlags(c, 240, 0, 200, 0.4).length).toBe(1);
  });
});

describe('buildReport', () => {
  const baseInput = {
    testId: 't', testName: 'T', athlete: 'A', zoneMeters: 9.144, fps: 240, dir: 'ltr' as const,
    com: comLtr, comX: comLtr.map((_, i) => i * 0.1), // 0.1 m per frame = 24 m/s
    contacts: [contact('left', 12), contact('right', 40), contact('left', 70)],
    startLineX: 205, finishLineX: 905, // crossings at i = 10.5 and 80.5
    shin: { left: Array(100).fill(45), right: Array(100).fill(50) },
    torso: Array(100).fill(40),
  };

  it('static: time from first movement to finish line', () => {
    const r = buildReport({ ...baseInput, mode: 'static', firstMovement: 8 });
    expect(r.data.time).toBeCloseTo((80.5 - 8) / 240, 6);
    expect(r.data.firstShinAngle).toBe(45);
    expect(r.data.steps).toBe(3);
  });

  it('flying: zone time and velocity', () => {
    const r = buildReport({ ...baseInput, mode: 'flying', firstMovement: null });
    expect(r.data.time).toBeCloseTo(70 / 240, 6);
    expect(r.data.velocity).toBeCloseTo(7 / (70 / 240), 4);
  });

  it('flags low frame rate', () => {
    const r = buildReport({ ...baseInput, fps: 30, mode: 'flying', firstMovement: null });
    expect(r.flags.some((f) => f.message.includes('fps'))).toBe(true);
  });
});

import { applyLimiters } from '../limiters';
describe('applyLimiters (database metric_rule)', () => {
  it('flags a vertical shin and short first step on the start', () => {
    const r = applyLimiters('static', { firstTouchdownShin: 67, firstTouchdownTorso: 45, firstStepLength: 0.8 });
    const by = (l: string) => r.find((x) => x.label === l)!;
    expect(by('Shin angle').hit).toBe(true);   // > 55
    expect(by('Torso angle').hit).toBe(false); // not > 55
    expect(by('First step length').hit).toBe(true); // < 0.9
  });
  it('checks max-velocity rules in the fly zone', () => {
    const r = applyLimiters('flying', { zoneContactMs: 120, zoneTorso: 80, zoneStepFreq: 4.4 });
    expect(r.filter((x) => x.hit).map((x) => x.label)).toEqual(['Contact time']);
  });
});

import { detectStepsLocal } from '../analysis';
describe('detectStepsLocal', () => {
  it('counts alternating steps even when ground level drifts across the clip', () => {
    const fps = 60, n = 120;
    // Each foot: on the ground 10 frames, in the air 30, offset by 20 frames.
    // Ground level drifts from y=600 to y=660 across the clip (tilted camera).
    const footY = (f: number, phase: number) => {
      const ground = 600 + (60 * f) / n;
      const c = (f + phase) % 40;
      return c < 10 ? ground : ground - 80;
    };
    const kp = (f: number) => {
      const k = Array.from({ length: 23 }, () => ({ x: 0, y: 0, score: 0 }));
      const ly = footY(f, 0), ry = footY(f, 20);
      k[19] = { x: 100 + f * 5, y: ly, score: 0.9 }; k[17] = { x: 110 + f * 5, y: ly, score: 0.9 };
      k[22] = { x: 100 + f * 5, y: ry, score: 0.9 }; k[20] = { x: 110 + f * 5, y: ry, score: 0.9 };
      return k;
    };
    const steps = detectStepsLocal(kp, fps, 0, n - 1, 100, 'ltr');
    expect(steps.length).toBeGreaterThanOrEqual(4);
    for (let i = 1; i < steps.length; i++) expect(steps[i].foot).not.toBe(steps[i - 1].foot);
    expect(steps[1].contactTime).toBeCloseTo(10 / 60, 2);
  });
});
