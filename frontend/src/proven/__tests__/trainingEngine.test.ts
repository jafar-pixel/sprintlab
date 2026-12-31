import { describe, expect, it } from 'vitest';
import raw from '../trainingdb/db.json';
import ext from '../trainingdb/ext-v1.1.json';
import { buildPlan, doseOf, mergeDb, populationOf, roleOf } from '../trainingdb/engine';
import type { Db, EngineInput } from '../trainingdb/engine';

const db = mergeDb(raw as unknown as Db, ext as never);
const base: EngineInput = { type: 'adult', level: 2, age: 48, goals: [], focus: [], places: ['gym'], days: 4, how: 'app', pain: false, painAreas: [], parq: 'all_no', sport: '', position: '' };
const names = (p: ReturnType<typeof buildPlan>, w = 1) => p.weeks[w - 1].days.map((d) => `${d.dow}:${d.items.map((x) => x.name).join(',')}`);

describe('PROVEN Training Intelligence engine', () => {
  it('maps the five adult levels to database populations', () => {
    expect(populationOf({ type: 'adult', level: 1, age: 40 })).toBe('ABG');
    expect(populationOf({ type: 'adult', level: 2, age: 40 })).toBe('ACB');
    expect(populationOf({ type: 'adult', level: 3, age: 40 })).toBe('AINT');
    expect(populationOf({ type: 'adult', level: 5, age: 40 })).toBe('AINT');
    expect(populationOf({ type: 'adult', level: 2, age: 70 })).toBe('AOLD');
    expect(populationOf({ type: 'student', level: null, age: 11 })).toBe('YF');
    expect(populationOf({ type: 'student', level: null, age: 16 })).toBe('YD');
  });
  it('gives every adult level upper body, lower body and plyometrics', () => {
    for (const level of [1, 2, 3, 4, 5] as const) {
      const p = buildPlan(db, { ...base, level, days: null });
      expect(p.programId).toBe('P22');
      const doms = new Set(p.weeks[0].days.flatMap((d) => d.items.map((x) => db.exercises.find((e) => e.id === x.exerciseId)!.domain_id)));
      expect(doms.has('PLY')).toBe(true);
      const all = p.weeks[0].days.flatMap((d) => d.items.map((x) => x.name));
      expect(all).toEqual(expect.arrayContaining(['Hip thrust', 'Dumbbell row']));
    }
  });
  it('trains levels 4 and 5 at the intermediate and advanced doses', () => {
    const rx = (level: 3 | 4 | 5) => { const p = buildPlan(db, { ...base, level }); return db.prescriptions.find((r) => r.id === p.weeks[0].days.flatMap((d) => d.items).find((x) => x.name === 'Hip thrust')!.prescriptionId)!; };
    expect(rx(3).stage).toBe('foundation');
    expect(rx(4)).toMatchObject({ stage: 'trained', sets: 3, work_min: 8, work_max: 12, source_id: 'S28' });
    expect(rx(5)).toMatchObject({ stage: 'advanced', sets: 4 });
  });
  it('runs adult sprint days on machines when there is no track, or until a comeback is cleared', () => {
    const gym = buildPlan(db, { ...base, level: 4, places: ['gym'] });
    const sprint = (p: ReturnType<typeof buildPlan>, w = 1) => p.weeks[w - 1].days.flatMap((d) => d.items).filter((x) => /sprint intervals|stride/i.test(x.name)).map((x) => x.name);
    expect(sprint(gym)).toEqual(['Treadmill sprint intervals']);
    expect(sprint(gym, 2)).toEqual(['Rowing machine sprint intervals']);
    const track = buildPlan(db, { ...base, level: 4, places: ['gym', 'track'] });
    expect(sprint(track)).toEqual(['Progressive build-up stride']);
    const comeback = buildPlan(db, { ...base, level: 2, places: ['gym', 'track'] });
    expect(sprint(comeback)).toEqual(['Treadmill sprint intervals']);
    expect(comeback.gates.map((g) => g.id)).toContain('G04');
    // three days: the sprint moves onto a hard day instead of disappearing
    const three = buildPlan(db, { ...base, level: 4, days: 3 });
    expect(sprint(three)).toHaveLength(1);
  });
  it('gives a glute goal 10+ hard glute sets a week on 3 days', () => {
    const p = buildPlan(db, { ...base, level: 4, goals: ['glutes'], focus: ['glutes'], days: 3 });
    const glute = (id: string) => db.exercise_muscles.some((m) => m.exercise_id === id && m.role === 'primary' && /GLM/.test(m.muscle_id));
    const lift = (id: string) => ['STR', 'HYP', 'FIT'].includes(db.exercises.find((e) => e.id === id)!.domain_id);
    const days = p.weeks[0].days.filter((d) => d.items.some((x) => glute(x.exerciseId) && lift(x.exerciseId)));
    const sets = p.weeks[0].days.flatMap((d) => d.items).filter((x) => glute(x.exerciseId) && lift(x.exerciseId)).reduce((n, x) => n + db.prescriptions.find((r) => r.id === x.prescriptionId)!.sets, 0);
    expect(days).toHaveLength(3);
    expect(sets).toBeGreaterThanOrEqual(10);
  });
  it('adds the work the coach asks for, and the coach can override a safety gate', () => {
    const plain = buildPlan(db, { ...base, level: 3 });
    const more = buildPlan(db, { ...base, level: 3, emphasis: ['upper', 'plyo'] });
    const count = (p: ReturnType<typeof buildPlan>, re: RegExp) => p.weeks[0].days.flatMap((d) => d.items).filter((x) => re.test(x.added ?? '')).length;
    expect(count(plain, /Coach/)).toBe(0);
    expect(count(more, /more upper/)).toBeGreaterThan(0);
    expect(count(more, /more plyometrics/)).toBeGreaterThan(0);
    const held = buildPlan(db, { ...base, level: 2 });
    expect(held.held.map((h) => h.exercise)).toContain('Lateral skater bound and stick');
    const cleared = buildPlan(db, { ...base, level: 2, cleared: ['G03'] });
    expect(cleared.gates.map((g) => g.id)).not.toContain('G03');
    expect(cleared.weeks[0].days.flatMap((d) => d.items.map((x) => x.name))).toContain('Lateral skater bound and stick');
  });
  it('keeps the database doses', () => {
    const p = buildPlan(db, { ...base, level: 3, goals: ['glutes'] });
    const rdl = p.weeks[0].days.flatMap((d) => d.items).find((x) => x.name === 'Romanian deadlift')!;
    const rx = db.prescriptions.find((r) => r.id === rdl.prescriptionId)!;
    expect(rdl.dose).toBe(doseOf(rx));
    expect(rx.stage).toBe('foundation');
  });
  it('holds sprinting and the painful area when there is pain', () => {
    const p = buildPlan(db, { ...base, level: 3, goals: ['athletic'], pain: true, painAreas: ['Knee'] });
    expect(p.gates.map((g) => g.id)).toEqual(expect.arrayContaining(['G02', 'G04']));
    expect(p.weeks.flatMap((w) => w.days.flatMap((d) => d.items.map((x) => x.name)))).not.toContain('A-skip');
  });
  it('trims to the days the athlete has, keeping strength days', () => {
    const p = buildPlan(db, { ...base, level: 3, goals: ['glutes'], days: 2 });
    expect(p.weeks[0].days).toHaveLength(2);
    expect(p.weeks[0].days.every((d) => d.intensity !== 'low')).toBe(true);
  });
  it('never puts added easy days back to back or repeats them', () => {
    const p = buildPlan(db, { ...base, level: 1, days: 5 });
    const days = p.weeks[0].days;
    expect(days).toHaveLength(5);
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
