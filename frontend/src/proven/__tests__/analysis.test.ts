import { describe, it, expect } from 'vitest';
import { detectDirection, findCrossing, contactFlags, buildReport } from '../analysis';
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
