// PROVEN Training Intelligence engine: questionnaire in, program out.
// Every program, phase, session, exercise, dose and safety gate comes from the PROVEN Training
// Intelligence database (release v1, approved by Coach Jafar, bundled as db.json). Nothing is
// invented here: this file only chooses and arranges records from it.
//
//  1. Type, level and age → population (adult levels 1/2/3 → Adult beginner / Adult experienced /
//     Older adult or deconditioned; students by age → Youth foundation / Youth developing / Sport intermediate).
//  2. Safety gates from the answers (PAR-Q+, pain and where, level, training on their own).
//  3. Goals → program template matched to the population; sport + position → role → program for students.
//  4. Week → phase → stage (foundation, build, consolidate) → the phase's sessions and their prescriptions.
//  5. Gated, coach-only or equipment-missing exercises → their listed regression (only if it exists in the
//     database) or held for the coach.
//  6. Extra goals and focus areas add one database exercise at the same stage; days per week trims or adds
//     low-intensity days (never fewer than 2 strength days).
//  7. Assessments come from the database's protocols for the program's domains.

export interface Db {
  release_info: { id: string; title: string; status: string }[];
  populations: { id: string; name: string; readiness: string; restrictions: string }[];
  sports: { id: string; name: string; category: string }[];
  sport_roles: { id: string; sport_id: string; name: string; context: string }[];
  exercises: Exercise[];
  exercise_muscles: { exercise_id: string; muscle_id: string; role: string }[];
  muscles: { id: string; name: string; region: string }[];
  prescriptions: Prescription[];
  programs: { id: string; role_id: string; population_id: string; name: string; goal: string; duration_weeks: number; frequency_note: string; source_id: string; grade_id: string }[];
  program_phases: { id: string; program_id: string; stage: Stage; name: string; week_start: number; week_end: number; phase_goal: string; progression_criteria: string; deload_criteria: string; retest_schedule: string }[];
  program_sessions: { id: string; phase_id: string; day_of_week: number; name: string; intensity_class: string }[];
  session_exercises: { session_id: string; sequence: number; prescription_id: string; session_note: string | null }[];
  safety_gates: { id: string; name: string; trigger: string; action: string; scope: string }[];
  exercise_safety_gates: { exercise_id: string; safety_gate_id: string }[];
  assessments: { id: string; domain_id: string; name: string; metric: string; unit: string; protocol: string; eligibility: string }[];
}
export type Stage = 'foundation' | 'build' | 'consolidate';
export interface Exercise { id: string; domain_id: string; name: string; pattern: string; equipment: string; prerequisite: string; regression: string; progression: string; coaching_cue: string; source_id: string; grade_id: string }
export interface Prescription { id: string; exercise_id: string; stage: Stage; sets: number; work_min: number; work_max: number; work_unit: string; rest_seconds: number; intensity: string; progression_gate: string; stop_rule: string; source_id: string; grade_id: string }

export type GoalKey = 'look_good' | 'glutes' | 'fat_loss' | 'strength' | 'athletic' | 'comeback' | 'speed' | 'jump' | 'cod' | 'sport_strength';
export type FocusKey = 'glutes' | 'legs' | 'core' | 'arms' | 'full';
export type PlaceKey = 'gym' | 'home' | 'track' | 'field';
export interface EngineInput {
  type: 'student' | 'adult';
  level: 1 | 2 | 3 | null;
  age: number | null;
  goals: GoalKey[];
  focus: FocusKey[];
  places: PlaceKey[];
  days: number | null;
  how: 'app' | 'private' | 'mix' | '';
  pain: boolean;
  painAreas: string[];
  parq: 'all_no' | 'yes' | 'not_yet' | '';
  sport: string;
  position: string;
  /** gates the coach has cleared for this athlete */
  cleared?: string[];
}
export interface EngineItem { exerciseId: string; name: string; prescriptionId: string; dose: string; note: string; added?: string; swappedFrom?: string; sourceId: string; grade: string }
export interface EngineDay { dow: number; name: string; intensity: string; sessionId: string | null; items: EngineItem[] }
export interface EngineWeek { week: number; phaseId: string; phase: string; stage: Stage; days: EngineDay[] }
export interface Held { exercise: string; reason: string }
export interface EnginePlan {
  release: string;
  programId: string; programName: string; programGoal: string; frequency: string;
  populationId: string; population: string; restrictions: string;
  roleId: string; role: string;
  weeks: EngineWeek[];
  gates: { id: string; name: string; action: string; why: string }[];
  held: Held[];
  assessments: { id: string; name: string; metric: string; unit: string }[];
  phases: { name: string; weeks: string; goal: string; progression: string; deload: string }[];
  notes: string[];
}

export const ADULT_POPULATION = { 1: 'ABG', 2: 'AINT', 3: 'AOLD' } as const;

const norm = (s: string) => s.trim().toLowerCase();

/** Population from type, level and age. */
export function populationOf(i: Pick<EngineInput, 'type' | 'level' | 'age'>): string {
  if (i.type === 'adult') return ADULT_POPULATION[i.level ?? 1];
  if (i.age != null && i.age < 13) return 'YF';
  if (i.age != null && i.age < 18) return 'YD';
  return 'TI';
}

const SPORT_WORDS: [RegExp, string][] = [
  [/track|sprint|100|200|400|hurdle|jump(er)?s?$|long jump|triple|high jump|t&f/i, 'TRK'],
  [/football/i, 'FB'], [/soccer|futbol/i, 'SOC'], [/volley/i, 'VB'], [/softball/i, 'SB'], [/baseball/i, 'BB'], [/basket/i, 'BK'],
];
/** The database role for a sport and position (students). */
export function roleOf(db: Db, sport: string, position: string): string | null {
  const sp = SPORT_WORDS.find(([re]) => re.test(sport))?.[1] ?? null;
  if (!sp) return null;
  const roles = db.sport_roles.filter((r) => r.sport_id === sp);
  const p = norm(position);
  const pick = (re: RegExp) => roles.find((r) => re.test(r.name))?.id ?? null;
  if (sp === 'TRK') return /400/.test(p) ? 'R02' : /triple/.test(p) ? 'R04' : /high/.test(p) ? 'R05' : /long|jump/.test(p) ? 'R03' : 'R01';
  if (sp === 'FB') return /\b(wr|db|cb|s|safety|corner|receiver)\b/.test(p) ? 'R06' : /\b(rb|lb)\b|back|linebacker/.test(p) ? 'R07' : /\b(ol|dl)\b|line|tackle|guard|center|end/.test(p) ? 'R08' : /\b(qb|te)\b|quarter|tight/.test(p) ? 'R09' : 'R06';
  if (sp === 'SOC') return /wing|full|wide|winger/.test(p) ? 'R10' : /mid/.test(p) ? 'R11' : /keep|goal/.test(p) ? 'R13' : /def|back|strik|forward|center|centre/.test(p) ? 'R12' : 'R10';
  if (sp === 'VB') return /set/.test(p) ? 'R14' : /libero|ds|defens/.test(p) ? 'R16' : 'R15';
  if (sp === 'BB') return /pitch/.test(p) ? 'R20' : /catch/.test(p) ? 'R19' : /out|of\b|cf|lf|rf/.test(p) ? 'R18' : 'R17';
  if (sp === 'SB') return /pitch/.test(p) ? 'R22' : 'R21';
  if (sp === 'BK') return /guard|pg|sg/.test(p) ? 'R23' : /center|\bc\b|big/.test(p) ? 'R25' : /wing|forward|sf|pf/.test(p) ? 'R24' : 'R23';
  return pick(/./);
}

/** Program template for the athlete. */
export function programOf(db: Db, i: EngineInput, pop: string): { programId: string; roleId: string; why: string } {
  const prog = (id: string) => db.programs.find((p) => p.id === id)!;
  if (i.type === 'adult') {
    const g = i.goals;
    if (i.level === 3 || g[0] === 'comeback') return { programId: 'P16', roleId: 'R28', why: i.level === 3 ? 'Level 3: moving well comes first' : 'Main goal: back in shape after an injury' };
    if (pop === 'AINT') {
      const main = g.find((x) => x !== 'athletic') ?? g[0];
      if (main === 'strength' || (!main && g.includes('athletic')) || main === 'athletic') return { programId: 'P17', roleId: 'R27', why: 'Main goal: strength and work capacity' };
      return { programId: 'P15', roleId: 'R29', why: 'Main goal: look good / glutes / body composition' };
    }
    return { programId: 'P14', roleId: 'R30', why: 'Level 1: the adult beginner program; goals add exercises within its doses' };
  }
  if (pop === 'YF') return { programId: 'P13', roleId: 'R26', why: 'Youth foundation: movement literacy first' };
  const role = roleOf(db, i.sport, i.position);
  if (role) {
    const own = db.programs.find((p) => p.role_id === role && p.id !== 'P18');
    if (own) return { programId: own.id, roleId: role, why: `Sport and position: ${prog(own.id).name}` };
    const sportId = db.sport_roles.find((r) => r.id === role)?.sport_id;
    const sib = db.programs.find((p) => p.id !== 'P18' && db.sport_roles.find((r) => r.id === p.role_id)?.sport_id === sportId && !/pitcher/i.test(p.name));
    if (sib) return { programId: sib.id, roleId: role, why: `Closest program for the sport: ${sib.name}` };
  }
  return { programId: 'P17', roleId: 'R27', why: 'No sport program matched: general conditioning and strength' };
}

const PAIN_REGIONS: Record<string, string[]> = {
  'Neck / shoulder': ['Shoulder', 'Upper back'], Back: ['Back', 'Trunk'], Hip: ['Hip'], Hamstring: ['HAM'], Knee: ['QUAD'],
  'Calf / Achilles': ['Calf'], 'Ankle / foot': ['Foot', 'Shin', 'Calf'],
};

export function gatesOf(db: Db, i: EngineInput, pop: string) {
  const on: { id: string; why: string }[] = [];
  const add = (id: string, why: string) => { if (!(i.cleared ?? []).includes(id) && !on.some((g) => g.id === id)) on.push({ id, why }); };
  if (i.type === 'adult' && i.parq !== 'all_no') add('G07', i.parq === 'yes' ? 'PAR-Q+ answered YES' : 'PAR-Q+ not done');
  if (i.pain) add('G02', `Pain now${i.painAreas.length ? `: ${i.painAreas.join(', ')}` : ''}`);
  if (i.pain || i.level === 3 || (i.type === 'adult' && i.parq !== 'all_no')) add('G04', i.pain ? 'Pain now' : i.level === 3 ? 'Level 3: return from layoff' : 'PAR-Q+ not cleared');
  if (pop === 'YF' || pop === 'YD') add('G05', 'Youth: growth and maturity');
  if (i.how === 'app' || pop === 'YF' || pop === 'YD' || pop === 'ABG' || pop === 'AOLD') add('G10', i.how === 'app' ? 'Trains on their own: no qualified supervision' : 'Prerequisites not confirmed');
  if (pop !== 'TA' && pop !== 'AINT') add('G03', 'Landing competency not confirmed yet');
  return on.map((g) => { const d = db.safety_gates.find((x) => x.id === g.id)!; return { id: g.id, name: d.name, action: d.action, why: g.why }; });
}

const UNIT: Record<string, string> = { reps: 'reps', reps_per_side: 'reps each side', seconds_per_side: 's each side', seconds: 's', minutes: 'min', m: 'm', contacts: 'contacts', contacts_per_side: 'contacts each side' };
const num = (n: number) => (Number.isInteger(n) ? String(n) : String(+n.toFixed(1)));
export function doseOf(p: Prescription): string {
  const work = p.work_min === p.work_max ? num(p.work_min) : `${num(p.work_min)}–${num(p.work_max)}`;
  const rest = p.rest_seconds ? ` · rest ${p.rest_seconds >= 60 && p.rest_seconds % 60 === 0 ? `${p.rest_seconds / 60} min` : `${p.rest_seconds} s`}` : '';
  return `${p.sets}×${work} ${UNIT[p.work_unit] ?? p.work_unit}${rest}`;
}

const NEEDS_COACH = /coach|qualified|specialist|supervis/i;
const GYM_ONLY = /cable|trap bar|\bbar\b|bench|machine/i;
const TRACK_ONLY = /track|gates|blocks|pit|hill|field/i;

export interface Ctx { db: Db; i: EngineInput; pop: string; gateIds: Set<string>; painRegions: string[]; held: Held[] }

/** Why an exercise can't be used as written, or null. */
export function blockOf(c: Ctx, e: Exercise): string | null {
  const gates = c.db.exercise_safety_gates.filter((g) => g.exercise_id === e.id).map((g) => g.safety_gate_id);
  for (const g of gates) {
    if (!c.gateIds.has(g)) continue;
    if (g === 'G02') {
      if (!c.painRegions.length) continue; // pain location unknown: flagged for the coach, the movement stays
      const regions = c.db.exercise_muscles.filter((m) => m.exercise_id === e.id && /primary/i.test(m.role)).flatMap((m) => {
        const mu = c.db.muscles.find((x) => x.id === m.muscle_id); return mu ? [mu.region, mu.id] : [];
      });
      if (regions.some((r) => c.painRegions.includes(r))) return 'Loads the painful area (New or aggravated pain)';
      continue;
    }
    return c.db.safety_gates.find((x) => x.id === g)!.name;
  }
  if (c.i.how === 'app' && NEEDS_COACH.test(e.prerequisite)) return 'Needs a coach';
  const places = c.i.places;
  if (places.length && !places.includes('gym') && GYM_ONLY.test(e.equipment)) return 'Needs gym equipment';
  if (places.length && !places.includes('track') && !places.includes('field') && TRACK_ONLY.test(e.equipment)) return 'Needs a track or field';
  return null;
}

/** The exercise as written, its regression from the database, or nothing. */
export function usable(c: Ctx, e: Exercise, depth = 0): { ex: Exercise; from?: string } | null {
  const why = blockOf(c, e);
  if (!why) return { ex: e };
  const reg = c.db.exercises.find((x) => norm(x.name) === norm(e.regression));
  if (reg && depth < 3) {
    const r = usable(c, reg, depth + 1);
    if (r) return { ex: r.ex, from: e.name };
  }
  c.held.push({ exercise: e.name, reason: why });
  return null;
}

const rxFor = (db: Db, exId: string, stage: Stage) => db.prescriptions.find((p) => p.exercise_id === exId && p.stage === stage) ?? null;
const exById = (db: Db, id: string) => db.exercises.find((e) => e.id === id)!;

function item(db: Db, ex: Exercise, p: Prescription, extra: Partial<EngineItem> = {}): EngineItem {
  return { exerciseId: ex.id, name: ex.name, prescriptionId: p.id, dose: doseOf(p), note: [p.intensity, ex.coaching_cue].filter(Boolean).join(' · '), sourceId: p.source_id, grade: p.grade_id, ...extra };
}

const LOWER = /squat|hinge|hip extension|unilateral|lunge|step/i;
const EXTRA: Record<string, { ids: string[]; where: RegExp; label: string }> = {
  glutes: { ids: ['E43', 'E72', 'E42', 'E41', 'E57'], where: LOWER, label: 'Glute focus' },
  legs: { ids: ['E39', 'E41', 'E57', 'E47'], where: LOWER, label: 'Leg focus' },
  core: { ids: ['E70', 'E50'], where: /./, label: 'Core focus' },
  arms: { ids: ['E48', 'E49', 'E73', 'E75'], where: /push|pull|upper|press|row/i, label: 'Arm focus' },
  athletic: { ids: ['E01', 'E09', 'E25'], where: /./, label: 'Move like an athlete' },
};

export function buildPlan(db: Db, i: EngineInput): EnginePlan {
  const pop = populationOf(i);
  const { programId, roleId, why } = programOf(db, i, pop);
  const program = db.programs.find((p) => p.id === programId)!;
  const population = db.populations.find((p) => p.id === pop)!;
  const gates = gatesOf(db, i, pop);
  const painRegions = i.painAreas.flatMap((a) => PAIN_REGIONS[a] ?? []);
  const c: Ctx = { db, i, pop, gateIds: new Set(gates.map((g) => g.id)), painRegions, held: [] };
  const phases = db.program_phases.filter((p) => p.program_id === programId).sort((a, b) => a.week_start - b.week_start);
  const notes = [why];
  if (i.pain && !painRegions.length) notes.push('Pain location not given: ask where before loading it.');

  const extras: string[] = [];
  if (i.goals.includes('glutes') || i.focus.includes('glutes')) extras.push('glutes');
  if (i.type === 'adult' && i.goals.includes('athletic')) extras.push('athletic');
  for (const f of ['legs', 'core', 'arms'] as const) if (i.focus.includes(f)) extras.push(f);
  const wantsAerobic = i.goals.includes('fat_loss') || i.goals.includes('look_good');
  if (wantsAerobic) notes.push('Body composition: accumulate comfortable aerobic activity toward 150–300 min a week of moderate activity, as tolerated; no spot-reduction or calorie targets.');

  const weeks: EngineWeek[] = [];
  for (let w = 1; w <= program.duration_weeks; w++) {
    const ph = phases.find((p) => w >= p.week_start && w <= p.week_end) ?? phases[phases.length - 1];
    const sessions = db.program_sessions.filter((s) => s.phase_id === ph.id).sort((a, b) => a.day_of_week - b.day_of_week);
    let days: EngineDay[] = sessions.map((s) => {
      const seq = db.session_exercises.filter((x) => x.session_id === s.id).sort((a, b) => a.sequence - b.sequence);
      const items: EngineItem[] = [];
      for (const se of seq) {
        const p = db.prescriptions.find((x) => x.id === se.prescription_id); if (!p) continue;
        const u = usable(c, exById(db, p.exercise_id)); if (!u) continue;
        const rp = u.ex.id === p.exercise_id ? p : rxFor(db, u.ex.id, ph.stage);
        if (!rp || items.some((x) => x.exerciseId === u.ex.id)) continue;
        items.push(item(db, u.ex, rp, u.from ? { swappedFrom: u.from } : {}));
      }
      return { dow: s.day_of_week, name: s.name, intensity: s.intensity_class, sessionId: s.id, items };
    }).filter((d) => d.items.length);

    // goal and focus extras: database exercises at this stage on a fitting day
    for (const k of extras) {
      const spec = EXTRA[k];
      const fits = days.filter((d) => d.intensity !== 'low' && (k === 'athletic' || k === 'core' || d.items.some((x) => spec.where.test(exById(db, x.exerciseId).pattern))));
      const day = k === 'athletic' ? fits[0] : fits[fits.length - 1];
      if (!day) continue;
      for (const id of spec.ids) {
        if (k !== 'athletic' && days.some((d) => d.items.some((x) => x.exerciseId === id))) continue;
        const u = usable(c, exById(db, id)); if (!u || days.some((d) => d.items.some((x) => x.exerciseId === u.ex.id) && d === day)) continue;
        const rp = rxFor(db, u.ex.id, ph.stage); if (!rp) continue;
        day.items.push(item(db, u.ex, rp, { added: spec.label, ...(u.from ? { swappedFrom: u.from } : {}) }));
        if (k !== 'athletic') break;
      }
    }

    // days per week: trim low days first (keep at least 2 strength days) or add easy aerobic days
    const want = i.days ?? days.length;
    const strong = () => days.filter((d) => d.intensity !== 'low');
    while (days.length > want) {
      const low = [...days].reverse().find((d) => d.intensity === 'low');
      if (low) { days = days.filter((d) => d !== low); continue; }
      if (strong().length <= 2) break;
      days = days.filter((d) => d !== strong()[strong().length - 1]);
    }
    // easy days go on free weekdays away from other training days (Sunday and Monday count as neighbours) and never repeat the same work
    const aerobic = i.places.length && !i.places.includes('gym') ? ['E59', 'E77'] : ['E60', 'E59'];
    let added = 0;
    while (days.length < want) {
      const taken = new Set(days.map((d) => d.dow));
      const free = [1, 2, 3, 4, 5, 6, 7].filter((d) => !taken.has(d));
      if (!free.length) break;
      const nb = (d: number) => [d === 1 ? 7 : d - 1, d === 7 ? 1 : d + 1].filter((x) => taken.has(x)).length;
      const apart = [...free].sort((x, y) => nb(x) - nb(y) || x - y)[0];
      const extra: EngineItem[] = [];
      for (const id of [aerobic[added % aerobic.length], added % 2 ? 'E65' : 'E63']) {
        const u = usable(c, exById(db, id)); const rp = u && rxFor(db, u.ex.id, ph.stage);
        if (u && rp) extra.push(item(db, u.ex, rp, { added: 'Days per week' }));
      }
      if (!extra.length) break;
      days.push({ dow: apart, name: 'Easy aerobic and mobility', intensity: 'low', sessionId: null, items: extra });
      added++;
    }
    days.sort((a, b) => a.dow - b.dow);
    weeks.push({ week: w, phaseId: ph.id, phase: ph.name, stage: ph.stage, days });
  }

  const domains = new Set(weeks.flatMap((wk) => wk.days.flatMap((d) => d.items.map((x) => exById(db, x.exerciseId).domain_id))));
  const blockedDomains = new Set<string>([...(c.gateIds.has('G04') ? ['ACC', 'MAX', 'END'] : []), ...(c.gateIds.has('G03') ? ['PLY'] : [])]);
  const assessments = db.assessments.filter((a) => (domains.has(a.domain_id) || a.id === 'T19' || (a.id === 'T22' && wantsAerobic)) && !blockedDomains.has(a.domain_id) && !/advanced|experienced/i.test(a.eligibility))
    .map((a) => ({ id: a.id, name: a.name, metric: a.metric, unit: a.unit }));
  const seen = new Set<string>();
  const held = c.held.filter((h) => (seen.has(h.exercise) ? false : (seen.add(h.exercise), true)));
  return {
    release: db.release_info[0]?.id ?? 'v1',
    programId, programName: program.name, programGoal: program.goal, frequency: program.frequency_note,
    populationId: pop, population: population.name, restrictions: population.restrictions,
    roleId, role: db.sport_roles.find((r) => r.id === roleId)?.name ?? '',
    weeks, gates, held, assessments,
    phases: phases.map((p) => ({ name: p.name, weeks: p.week_start === p.week_end ? `Week ${p.week_start}` : `Weeks ${p.week_start}–${p.week_end}`, goal: p.phase_goal, progression: p.progression_criteria, deload: p.deload_criteria })),
    notes,
  };
}

let cache: Promise<Db> | null = null;
/** The bundled database (loaded on first use). */
export function loadDb(): Promise<Db> {
  cache ??= import('./db.json').then((m) => (m.default ?? m) as unknown as Db);
  return cache;
}
