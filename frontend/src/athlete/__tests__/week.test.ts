import { describe, expect, it } from 'vitest';
import { buildWeek, contactsOf, regionOf } from '../train/week';
import type { Guide } from '../lab/labData';
import type { ScanData } from '../lab/scan';

const scan: ScanData = {
  dims: { front: [1, 1], right: [1, 1], back: [1, 1], left: [1, 1] }, groups: [],
  muscles: [{ k: 'biceps_femoris', n: '', sci: '', g: '', v: {} }, { k: 'rectus_abdominis', n: '', sci: '', g: '', v: {} }, { k: 'gastrocnemius', n: '', sci: '', g: '', v: {} }],
  exercises: [{ n: 'Nordic', c: 'strength', m: [[0, 1]] }, { n: 'Dead Bug', c: 'strength', m: [[1, 1]] }, { n: 'Calf Raise', c: 'strength', m: [[2, 1]] }],
};
const G = (name: string, category: string, faults: string[], S2 = '3×10'): Guide => ({ id: name, name, category, faults, doses: { S2 }, measures: [], working_when: null, progress_when: null, progression: null, regression: null, mistakes: [], safety: null, instructions: null, gif: null, video: null });
const guides = [
  G('B-Skip', 'sprint_drill', ['overstride'], '3×20 m'), G('Wickets', 'sprint_drill', ['overstride'], '4 runs'), G('A-March', 'mechanics_frontside', ['overstride'], '3×10 m'),
  G('Pogo Hops', 'plyometric', ['long_contact'], '3×15'), G('Accel', 'acceleration_drill', ['long_contact'], '5×10 m'), G('Ankling', 'mechanics_frontside', ['long_contact'], '3×20 m'),
  G('Nordic', 'strength', ['overstride'], '2×4'), G('Calf Raise', 'strength', ['long_contact'], '3×12'), G('Dead Bug', 'strength', ['trunk_control'], '3×8 each'),
  G('505 Turn', 'agility_drill', ['overstride'], '4 each way'), G('No Dose', 'sprint_drill', ['overstride'], ''),
];
const base = { stage: 'S2', strengths: ['trunk_control'], guides, scan, age: 15 };

describe('training week', () => {
  it('spaces hard sprint days 48 h apart around the coach weekend', () => {
    const w = buildWeek({ ...base, limiters: ['overstride', 'long_contact'], identity: 'sprinter' });
    expect(w.days.map((d) => `${d.label}:${d.kind}`)).toEqual(['Mon:own_hi', 'Tue:own_tech', 'Wed:own_hi', 'Thu:own_tech', 'Fri:rest', 'Sat:coach_sprint', 'Sun:coach_sc']);
  });
  it('uses guide doses only, the same number of drills per limiter, and keeps strengths', () => {
    const w = buildWeek({ ...base, limiters: ['overstride', 'long_contact'], identity: 'sprinter' });
    const mon = w.days[0];
    const sprint = mon.blocks.find((b) => b.key === 'sprint')!.items;
    expect(sprint.map((i) => i.forFault)).toEqual(['overstride', 'long_contact']);
    expect(sprint.every((i) => i.dose)).toBe(true);
    expect(w.days.flatMap((d) => d.blocks.flatMap((b) => b.items)).some((i) => i.name === 'No Dose')).toBe(false);
    expect(mon.blocks.find((b) => b.key === 'core')!.items[0]).toMatchObject({ name: 'Dead Bug', keeps: true });
    const tue = w.days[1];
    expect(tue.blocks.find((b) => b.key === 'lower')!.items.map((i) => i.name)).toEqual(['Nordic', 'Calf Raise']);
  });
  it('adds change of direction for field-sport athletes only', () => {
    const track = buildWeek({ ...base, limiters: ['overstride'], identity: 'sprinter' });
    const field = buildWeek({ ...base, limiters: ['overstride'], identity: 'runs_with_speed' });
    expect(track.days[0].blocks.some((b) => b.key === 'cod')).toBe(false);
    expect(field.days[0].blocks.find((b) => b.key === 'cod')!.items[0].name).toBe('505 Turn');
  });
  it('only picks drills the day\'s venue has equipment for, and marks private gym days', () => {
    const w = buildWeek({ ...base, limiters: ['overstride'], identity: 'sprinter', privateDays: [2], canDo: (d, v) => !(d === 'Nordic' && v === 'own') });
    expect(w.days[1]).toMatchObject({ kind: 'private', venue: 'gym' });
    expect(w.days[1].blocks.find((b) => b.key === 'lower')!.items[0].name).toBe('Nordic');
    expect(w.days[3].blocks.find((b) => b.key === 'lower')).toBeUndefined();
  });
  it('before an assessment, covers the drill families evenly', () => {
    const w = buildWeek({ ...base, limiters: [], strengths: [], identity: 'sprinter' });
    expect(w.general).toBe(true);
    expect(new Set(w.days.slice(0, 4).flatMap((d) => d.faults)).size).toBeGreaterThan(4);
  });
  it('counts plyometric contacts and finds where exercises work', () => {
    expect(contactsOf('3×15')).toBe(45); expect(contactsOf('2×10 each')).toBe(40); expect(contactsOf('4 runs')).toBe(0);
    expect(regionOf(scan, 'Dead Bug')).toBe('core'); expect(regionOf(scan, 'Nordic')).toBe('lower');
  });
});

import { exerciseFrom } from '../trainingPlan';
describe('workout card units', () => {
  it('counts sprints in runs, strength in reps, holds in seconds', () => {
    expect(exerciseFrom('Flying 10', '3–4 reps')).toMatchObject({ sets: 3, unit: 'm' });
    expect(exerciseFrom('Max-Velocity Wickets', '4 runs')).toMatchObject({ sets: 4, unit: 'm' });
    expect(exerciseFrom('Block Start – 30 m Acceleration', 'Three-point / introductory blocks, 10–15 m, 4–6 reps, 90–120 s rest')).toMatchObject({ sets: 4, target: 10, unit: 'm' });
    expect(exerciseFrom('Nordic / Eccentric Hamstring', '2×4, partial range')).toMatchObject({ sets: 2, target: 4, unit: 'reps' });
    expect(exerciseFrom('Copenhagen Plank', '3×15 s each, knee')).toMatchObject({ sets: 3, target: 15, unit: 's', perSide: true });
  });
});
