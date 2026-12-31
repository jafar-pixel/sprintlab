import { describe, expect, it } from 'vitest';
import { dateOf, isPublished, loadOf, metresOf, moveSession, planFromWeek, weeksToPeak, withChange } from '../train/program';
import type { Week } from '../train/week';

const week: Week = {
  general: false, plyoContacts: 0, notes: [],
  days: [
    { dow: 1, label: 'Mon', kind: 'own_hi', venue: 'own', title: 'Sprint + plyometrics', faults: [], blocks: [
      { key: 'sprint', title: 'Sprint work', items: [{ name: 'Acceleration Wickets', dose: '5×10–15 m', stage: 'S2', forFault: 'popping_up', category: 'acceleration_drill' }] },
      { key: 'plyo', title: 'Plyometrics', items: [{ name: 'Pogo Hops', dose: '3×15', stage: 'S2', forFault: 'long_contact', category: 'plyometric' }] },
    ] },
    { dow: 2, label: 'Tue', kind: 'own_tech', venue: 'own', title: 'Mechanics + strength', faults: [], blocks: [
      { key: 'lower', title: 'Strength', items: [{ name: 'Trap Bar Deadlift', dose: '3×8', stage: 'S2', forFault: null, category: 'strength' }] },
    ] },
    { dow: 5, label: 'Fri', kind: 'rest', venue: null, title: 'Rest', faults: [], blocks: [] },
    { dow: 6, label: 'Sat', kind: 'coach_sprint', venue: 'track', title: 'Sprint work with Coach Jafar', faults: [], blocks: [] },
    { dow: 0, label: 'Sun', kind: 'coach_sc', venue: 'track', title: 'Strength & conditioning with Coach Jafar', faults: [], blocks: [] },
  ],
};
const guides = [
  { name: 'Acceleration Wickets', category: 'acceleration_drill' },
  { name: 'Pogo Hops', category: 'plyometric' },
  { name: 'Trap Bar Deadlift', category: 'strength' },
];

describe('program engine', () => {
  it('turns the week into program weeks, coach days included, rest left out', () => {
    const p = planFromWeek(week, 3);
    expect(p).toHaveLength(3);
    expect(p[0].sessions.map((s) => s.day)).toEqual(['Monday', 'Tuesday', 'Saturday', 'Sunday']);
    expect(p[0].sessions.find((s) => s.day === 'Saturday')?.kind).toBe('coach');
    expect(p[0].sessions[0].blocks).toEqual([{ name: 'Acceleration Wickets', dose: '5×10–15 m' }, { name: 'Pogo Hops', dose: '3×15' }]);
  });
  it('makes the last Saturday a testing day when asked', () => {
    const p = planFromWeek(week, 4, { testWeek: true });
    expect(p[3].sessions.find((s) => s.day === 'Saturday')?.kind).toBe('assessment');
    expect(p[2].sessions.find((s) => s.day === 'Saturday')?.kind).toBe('coach');
  });
  it('counts sprint metres, jump contacts and strength sets together', () => {
    expect(metresOf('5×10–15 m')).toBe(50);
    expect(metresOf('3 reps')).toBe(0);
    expect(loadOf(planFromWeek(week, 1)[0].sessions, guides)).toEqual({ sprintM: 50, contacts: 45, strengthSets: 3 });
  });
  it('moves a session to another day, swapping with what was there', () => {
    const p = moveSession(planFromWeek(week, 1), 1, 'Tuesday', 'Monday');
    expect(p[0].sessions.find((s) => s.day === 'Monday')?.title).toBe('Mechanics + strength');
    expect(p[0].sessions.find((s) => s.day === 'Tuesday')?.title).toBe('Sprint + plyometrics');
  });
  it('dates sessions from the start week and counts weeks to the peak', () => {
    expect(dateOf({ start_date: '2027-01-04' }, 2, 'Wednesday').getDate()).toBe(13);
    expect(weeksToPeak('2027-01-04', '2027-03-13')).toBe(10);
  });
  it('keeps drafts from athletes; older programs count as published', () => {
    expect(isPublished({ plan: { weeks: [] } })).toBe(true);
    expect(isPublished({ plan: { weeks: [], meta: { published: false } } as never })).toBe(false);
    expect(withChange({}, 'athlete', 'moved Thu → Fri').changes?.[0].by).toBe('athlete');
  });
});
