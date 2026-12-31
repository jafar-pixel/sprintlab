import { describe, expect, it } from 'vitest';
import raw from '../trainingdb/db.json';
import { buildPlan, doseOf, populationOf, roleOf } from '../trainingdb/engine';
import type { Db, EngineInput } from '../trainingdb/engine';

const db = raw as unknown as Db;
const base: EngineInput = { type: 'adult', level: 2, age: 48, goals: [], focus: [], places: ['gym'], days: 4, how: 'app', pain: false, painAreas: [], parq: 'all_no', sport: '', position: '' };
const names = (p: ReturnType<typeof buildPlan>, w = 1) => p.weeks[w - 1].days.map((d) => `${d.dow}:${d.items.map((x) => x.name).join(',')}`);

describe('PROVEN Training Intelligence engine', () => {
  it('maps the adult levels to database populations', () => {
    expect(populationOf({ type: 'adult', level: 1, age: 40 })).toBe('ABG');
    expect(populationOf({ type: 'adult', level: 2, age: 40 })).toBe('AINT');
    expect(populationOf({ type: 'adult', level: 3, age: 40 })).toBe('AOLD');
    expect(populationOf({ type: 'student', level: null, age: 11 })).toBe('YF');
    expect(populationOf({ type: 'student', level: null, age: 16 })).toBe('YD');
  });
  it('gives a level-2 adult who wants glutes the body-shaping program, not sprinting', () => {
    const p = buildPlan(db, { ...base, goals: ['glutes', 'strength', 'athletic'], focus: ['glutes', 'full'] });
    expect(p.programId).toBe('P15');
    expect(p.weeks).toHaveLength(12);
    expect(p.weeks[0].stage).toBe('foundation');
    expect(p.weeks[0].days).toHaveLength(4);
    const all = p.weeks[0].days.flatMap((d) => d.items.map((x) => x.name));
    expect(all).toContain('Hip thrust');
    expect(all).not.toContain('Flying 10 m');
    expect(all.some((n) => /sprint|flying|block/i.test(n))).toBe(false);
  });
  it('keeps the database doses', () => {
    const p = buildPlan(db, { ...base, goals: ['glutes'] });
    const rdl = p.weeks[0].days.flatMap((d) => d.items).find((x) => x.name === 'Romanian deadlift')!;
    const rx = db.prescriptions.find((r) => r.id === rdl.prescriptionId)!;
    expect(rdl.dose).toBe(doseOf(rx));
    expect(rx.stage).toBe('foundation');
  });
  it('puts level 3 on mobility with strength and holds sprinting', () => {
    const p = buildPlan(db, { ...base, level: 3, goals: ['athletic'], pain: true, painAreas: ['Knee'] });
    expect(p.programId).toBe('P16');
    expect(p.gates.map((g) => g.id)).toEqual(expect.arrayContaining(['G02', 'G04']));
    expect(p.weeks.flatMap((w) => w.days.flatMap((d) => d.items.map((x) => x.name)))).not.toContain('A-skip');
  });
  it('trims to the days the athlete has, keeping strength days', () => {
    const p = buildPlan(db, { ...base, goals: ['glutes'], days: 2 });
    expect(p.weeks[0].days).toHaveLength(2);
    expect(p.weeks[0].days.every((d) => d.intensity !== 'low')).toBe(true);
  });
  it('never puts added easy days back to back or repeats them', () => {
    const p = buildPlan(db, { ...base, level: 3, days: 4 });
    const days = p.weeks[0].days;
    expect(days).toHaveLength(4);
    const dows = days.map((d) => d.dow);
    const adj = (a: number, b: number) => Math.abs(a - b) === 1 || (a === 7 && b === 1) || (a === 1 && b === 7);
    const easy = days.filter((d) => !d.sessionId);
    for (let x = 0; x < easy.length; x++) for (let y = x + 1; y < easy.length; y++) expect(adj(easy[x].dow, easy[y].dow)).toBe(false);
    expect(new Set(easy.map((d) => d.items.map((i) => i.name).join())).size).toBe(easy.length);
    expect(dows).toEqual([...dows].sort((a, b) => a - b));
  });
  it('swaps gym equipment at home for the database regression', () => {
    const p = buildPlan(db, { ...base, goals: ['glutes'], places: ['home'] });
    const items = p.weeks[0].days.flatMap((d) => d.items);
    expect(items.some((x) => x.name === 'Lat pulldown')).toBe(false);
  });
  it('picks the student program from sport and position', () => {
    expect(roleOf(db, 'Football', 'DB')).toBe('R06');
    expect(roleOf(db, 'Soccer', 'Winger')).toBe('R10');
    const p = buildPlan(db, { ...base, type: 'student', level: null, age: 19, sport: 'Football', position: 'DB', goals: ['speed'], days: null, how: 'private' });
    expect(p.programId).toBe('P06');
  });
  it('shows Liz', () => {
    const p = buildPlan(db, { ...base, goals: ['glutes', 'strength', 'athletic'], focus: ['glutes', 'full'], pain: true, painAreas: ['Other'] });
    console.log(p.programName, p.population, p.gates.map((g) => g.id), names(p), p.held, p.notes);
    expect(p.notes.some((n) => /Pain location/.test(n))).toBe(true);
  });
});
