import { describe, expect, it } from 'vitest';
import { doseFor, drillsFor, exercisesByMuscle, limitersOf } from '../lab/labData';
import type { Guide } from '../lab/labData';
import type { ScanData } from '../lab/scan';
import type { ContextFinding } from '../../proven/context';

const D: ScanData = {
  dims: { front: [10, 20], right: [10, 20], back: [10, 20], left: [10, 20] }, groups: [],
  muscles: [
    { k: 'biceps_femoris', n: 'Outer hamstring', sci: '', g: 'Hamstrings', v: { back: { cx: 1, cy: 1 } } },
    { k: 'gluteus_maximus', n: 'Glutes', sci: '', g: 'Glutes', v: { back: { cx: 1, cy: 1 } } },
    { k: 'gastrocnemius', n: 'Calf', sci: '', g: 'Calves', v: { back: { cx: 1, cy: 1 } } },
  ],
  exercises: [{ n: 'B-Skip', c: 'sprint_drill', m: [[0, 1], [1, 2]] }, { n: 'Nordic / Eccentric Hamstring', c: 'strength', m: [[0, 1]] }, { n: 'Pogo Hops', c: 'plyometric', m: [[2, 1]] }],
};
const G = (name: string, category: string, faults: string[], doses: Record<string, string> = {}): Guide => ({
  id: name, name, category, faults, doses, measures: [], working_when: null, progress_when: null, progression: null, regression: null, mistakes: [], safety: null, instructions: null, gif: null, video: null,
});
const guides = [G('B-Skip', 'sprint_drill', ['overstride', 'backside_recovery'], { S1: '2×15 m', S2: '3×20 m' }), G('Nordic / Eccentric Hamstring', 'strength', ['overstride']), G('Pogo Hops', 'plyometric', ['long_contact'])];
const F = (fault: string, decision: ContextFinding['decision']): ContextFinding => ({ id: fault + decision, limiter: 'x', fault_key: fault, decision, primary: null, cause: null, label: null, test: null, value: null, confidence: null, note: null, muscles: null });
const FM = { overstride: [{ muscle: 'biceps_femoris', role: 1 as const }, { muscle: 'gluteus_maximus', role: 1 as const }], long_contact: [{ muscle: 'gastrocnemius', role: 1 as const }] };

describe('Exercise Lab', () => {
  it('builds limiters from findings: one per fault, rejected left out, confirmed first', () => {
    const l = limitersOf([F('long_contact', 'pending'), F('overstride', 'confirmed'), F('overstride', 'pending'), F('trunk_control', 'rejected')], FM, D);
    expect(l.map((x) => x.fault)).toEqual(['overstride', 'long_contact']);
    expect(l[0].confirmed).toBe(true);
    expect(l[0].muscles.map((m) => m.idx)).toEqual([0, 1]);
  });
  it('finds the drills for a limiter, then narrows by muscle', () => {
    const by = exercisesByMuscle(D);
    expect(drillsFor(guides, { fault: 'overstride' }).map((p) => p.guide.name)).toEqual(['B-Skip', 'Nordic / Eccentric Hamstring']);
    const glutes = drillsFor(guides, { fault: 'overstride', muscles: [1], byMuscle: by });
    expect(glutes.map((p) => [p.guide.name, p.role])).toEqual([['B-Skip', 2]]);
    expect(drillsFor(guides, { kind: 'exercises' }).map((p) => p.guide.name)).toEqual(['Nordic / Eccentric Hamstring']);
    expect(drillsFor(guides, { q: 'pogo' }).map((p) => p.guide.name)).toEqual(['Pogo Hops']);
  });
  it('doses by stage, falling back to the nearest lower stage', () => {
    expect(doseFor(guides[0], 'S2')).toEqual({ stage: 'S2', dose: '3×20 m' });
    expect(doseFor(guides[0], 'S3')).toEqual({ stage: 'S2', dose: '3×20 m' });
    expect(doseFor(guides[1], 'S1')).toBeNull();
  });
});

import { framesOf } from '../lab/labData';
describe('framesOf', () => {
  it('splits the summary from numbered frames', () => {
    const r = framesOf('Lean into the curve.\n1. Set up tall.\n2. Drive in.\n3. Stride out.');
    expect(r.summary).toBe('Lean into the curve.');
    expect(r.frames).toEqual(['Set up tall.', 'Drive in.', 'Stride out.']);
  });
  it('handles empty text', () => {
    expect(framesOf(null)).toEqual({ summary: '', frames: [] });
  });
});

import { demosFor } from '../lab/labData';
describe('demosFor', () => {
  const decel = { id: 'bcb9d67c-2d0f-436c-8b06-fe096c347126', gif: '/demos/decel-2step-10m.gif' };
  it('picks the GIF that matches the dose distance', () => {
    expect(demosFor(decel, '6 reps from 20 m').list[demosFor(decel, '6 reps from 20 m').pick].label).toBe('20 m');
    expect(demosFor(decel, '4 reps from 10 m').pick).toBe(1);
    expect(demosFor(decel, '5 reps from 15 m').pick).toBe(1);
  });
  it('falls back to the single GIF', () => {
    expect(demosFor({ id: 'x', gif: '/demos/a-skip.gif' }).list).toEqual([{ label: '', src: '/demos/a-skip.gif' }]);
    expect(demosFor({ id: 'x', gif: null }).list).toEqual([]);
  });
});

import { doseDistance, SETUPS } from '../lab/Setup';
describe('setup strip', () => {
  it('reads the distance from a dose', () => {
    expect(doseDistance('5 reps from 15 m')).toBe('15 m');
    expect(doseDistance('6 reps, 20–30 m entry + re-sprint')).toBe('20–30 m');
    expect(doseDistance('3 reps')).toBeNull();
  });
  it('has setups for the fly, wicket and deceleration cards', () => {
    expect(Object.keys(SETUPS)).toHaveLength(10);
  });
});
