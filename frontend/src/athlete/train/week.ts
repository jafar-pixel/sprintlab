// The training week. Built from published programming research (cited in RULES; saved as
// reference values for coach approval) and the coach's approved drill guides:
//  • High-intensity sprint sessions are spaced ≥48 h apart; technical/tempo work needs 24 h
//    (Haugen et al. 2019, Sports Med Open, Table 2).
//  • Youth strength 2–3 non-consecutive days a week, 1–3 sets of 6–15 reps, starting 1–2 sets
//    (ACSM Current Comment, Faigenbaum & Micheli; NSCA youth position statement 2009).
//  • Plyometric minimum effective dose ≈ 92 jumps/week, 2–3 sessions/week (Ramirez-Campillo et al. 2023).
// The coach's Saturday (sprint) and Sunday (strength & conditioning) sessions anchor the week;
// the athlete's own days fill around them. Drills come only from approved guides, by exact
// name, and every dose is the guide's dose for the athlete's stage — never a default.
import type { Guide } from '../lab/labData';
import { doseFor, isExercise } from '../lab/labData';
import type { ScanData } from '../lab/scan';

export const RULES = {
  hiSpacingH: { value: 48, source: 'Haugen T, Seiler S, Sandbakk Ø, Tønnessen E (2019) The Training and Development of Elite Sprint Performance. Sports Med Open 5:44, Table 2 (time to next high-intensity session, acceleration 48 h; max velocity 48–72 h).' },
  techSpacingH: { value: 24, source: 'Haugen et al. 2019, Table 2 (tempo: 24 h to the next high-intensity session).' },
  strengthDays: { value: [2, 3], source: 'Faigenbaum AD, Micheli LJ. ACSM Current Comment: Youth Strength Training — 1–3 sets of 6–15 reps, 2–3 non-consecutive days a week; start with 1–2 sets of 10–15.' },
  plyoWeeklyMin: { value: 92, source: 'Ramirez-Campillo R et al. (2023) Plyometric-jump training effects on physical fitness according to maturity. Sports Med Open 9:23 — minimal dose 4 weeks, 8 sessions, 92 weekly jumps.' },
  accelSessionM: { value: [100, 300], source: 'Haugen et al. 2019, Table 2 — acceleration total session volume 100–300 m.' },
} as const;

export type DayKind = 'coach_sprint' | 'coach_sc' | 'own_hi' | 'own_tech' | 'private' | 'rest';
/** Where a day happens decides which drills fit: the track on weekends, the box gym for weekday
 *  private sessions, or the athlete's own place (no gear unless they add it). */
export type Venue = 'track' | 'gym' | 'own';
export type BlockKey = 'sprint' | 'cod' | 'plyo' | 'lower' | 'upper' | 'core';
/** PROVEN performance identities: speed and sprinting first, for track and for field sports. */
export type Identity = 'sprinter' | 'jumper' | 'runs_with_speed' | 'movement';
/** Track identities sprint and jump in straight lines; field-sport identities also change direction and decelerate. */
export const FIELD: Identity[] = ['runs_with_speed', 'movement'];
export interface Item { name: string; dose: string; stage: string; forFault: string | null; keeps?: boolean; category: string | null }
export interface Block { key: BlockKey; title: string; items: Item[] }
export interface Day { dow: number; label: string; kind: DayKind; venue: Venue | null; title: string; faults: string[]; blocks: Block[] }
export interface Week { days: Day[]; general: boolean; plyoContacts: number; notes: string[] }

export interface WeekInput {
  stage: string | null;
  /** confirmed limiters (fault keys), most important first; empty before an assessment */
  limiters: string[];
  /** assessed strengths to keep (fault keys the athlete passed, e.g. trunk_control) */
  strengths: string[];
  guides: Guide[];
  scan: ScanData;
  /** youth through young adult, male and female; sets which published ranges apply */
  age: number | null;
  identity: Identity;
  /** weekdays (1–5) with a private session with the coach at the box gym */
  privateDays?: number[];
  /** whether a drill can be done at a venue, from its equipment (coach-approved list) */
  canDo?: (drill: string, venue: Venue) => boolean;
}

const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
// Before an assessment: every drill family, evenly (general athletic development).
export const GENERAL_FAULTS = ['overstride', 'long_contact', 'popping_up', 'low_knee_drive', 'backside_recovery', 'trunk_control'];

const CORE = new Set(['rectus_abdominis', 'external_obliques', 'thoracolumbar_fascia', 'serratus_anterior']);
const UPPER = new Set(['deltoids', 'pectoralis_major', 'latissimus_dorsi', 'triceps_brachii', 'biceps_brachii', 'brachialis', 'trapezius_upper', 'trapezius_lower', 'teres_major', 'infraspinatus', 'brachioradialis', 'extensor_carpi_radialis', 'flexor_carpi_radialis', 'flexor_carpi_ulnaris', 'sternocleidomastoid', 'omohyoid']);

/** Where a strength exercise works most (by its primary muscles): lower body, core or upper body. */
export function regionOf(scan: ScanData, name: string): 'lower' | 'core' | 'upper' | null {
  const e = scan.exercises.find((x) => x.n.toLowerCase() === name.toLowerCase());
  if (!e) return null;
  const prim = e.m.filter(([, r]) => r === 1).map(([i]) => scan.muscles[i]?.k).filter(Boolean) as string[];
  const use = prim.length ? prim : e.m.map(([i]) => scan.muscles[i]?.k).filter(Boolean) as string[];
  const n = { lower: 0, core: 0, upper: 0 };
  for (const k of use) n[CORE.has(k) ? 'core' : UPPER.has(k) ? 'upper' : 'lower']++;
  const best = (Object.entries(n) as ['lower' | 'core' | 'upper', number][]).sort((a, b) => b[1] - a[1])[0];
  return best[1] ? best[0] : null;
}

type Kind = 'hi' | 'plyo' | 'tech' | 'cod' | 'lower' | 'upper' | 'core';
// Upper-body strength (arm action, trunk and contact strength) when the body scan has no muscle map for the lift.
const UPPER_LIFT = /\b(bench press|push-up|row|pull-up|chin-up|shoulder press|pull-apart|pulldown|pullover)\b/i;
// Speed and sprinting first, for every sport: the week uses general speed drills, not one
// sport's game drills (those stay in the library for the coach to add by hand).
const SPORT_SPECIFIC = /\b(court|steal|infield|outfield|football|route|closeout|pressing|net|lane|defensive|block footwork|play sprints?)\b/i;
// Skips, marches, dribbles and wall drills are technical (24 h), even when filed as sprint drills.
const TECHNICAL = /\b(skip|march|dribble|ankling|kicks?|cycling|wall|fast-leg)\b/i;
function kindOf(g: Guide, scan: ScanData): Kind | null {
  const c = g.category ?? '';
  if (SPORT_SPECIFIC.test(g.name)) return null;
  if ((c === 'sprint_drill' || c === 'acceleration_drill') && TECHNICAL.test(g.name) && !/power skip|sprint\b/i.test(g.name)) return 'tech';
  if (c === 'acceleration_drill' || c === 'sprint_drill' || c === 'speed_drill') return 'hi';
  if (c === 'plyometric') return 'plyo';
  if (c === 'mechanics_frontside' || c === 'mechanics_backside') return 'tech';
  if (c === 'agility_drill') return 'cod';
  if (c === 'strength') { const r = regionOf(scan, g.name) ?? (UPPER_LIFT.test(g.name) ? 'upper' : null); return r === 'core' ? 'core' : r === 'lower' ? 'lower' : r === 'upper' ? 'upper' : null; }
  return null;
}

/** Contacts in a plyometric dose: "3×15" → 45, "2×10 each" → 40. Unknown → 0. */
export function contactsOf(dose: string): number {
  const m = /(\d+)\s*[×x]\s*(\d+)/i.exec(dose);
  if (!m) return 0;
  const n = Number(m[1]) * Number(m[2]);
  return /each/i.test(dose) ? n * 2 : n;
}

/** Pick one drill of a kind for a fault, rotating with the day so the week isn't one list. */
function pick(pool: Map<string, Map<Kind, Guide[]>>, fault: string, kind: Kind, turn: number, used: Set<string>): Guide | null {
  const list = pool.get(fault)?.get(kind) ?? [];
  for (let k = 0; k < list.length; k++) { const g = list[(turn + k) % list.length]; if (!used.has(g.name)) return g; }
  return null;
}

export function buildWeek(inp: WeekInput): Week {
  const general = inp.limiters.length === 0;
  const faults = general ? GENERAL_FAULTS : inp.limiters.slice(0, 3);
  // Pool: fault → kind → guides that have a dose for this stage.
  const pool = new Map<string, Map<Kind, Guide[]>>();
  for (const g of inp.guides) {
    const k = kindOf(g, inp.scan); if (!k || !doseFor(g, inp.stage)) continue;
    for (const f of g.faults) { let m = pool.get(f); if (!m) pool.set(f, (m = new Map())); (m.get(k) ?? m.set(k, []).get(k)!).push(g); }
  }
  const item = (g: Guide, f: string | null, keeps = false): Item => { const d = doseFor(g, inp.stage)!; return { name: g.name, dose: d.dose, stage: d.stage, forFault: f, keeps, category: g.category }; };

  // Faults per own day: with limiters, all of them every day (same number of drills each);
  // before an assessment, two families a day rotating through all of them.
  const ownFaults = (turn: number) => (general ? [faults[(turn * 2) % faults.length], faults[(turn * 2 + 1) % faults.length]] : faults);
  const keepFaults = inp.strengths.filter((s) => !faults.includes(s));

  const canDo = inp.canDo ?? (() => true);
  const ownDay = (dow: number, hi: boolean, turn: number): Day => {
    const priv = inp.privateDays?.includes(dow) ?? false;
    const venue: Venue = priv ? 'gym' : 'own';
    const fs = ownFaults(turn), used = new Set<string>();
    // Drills that cannot be done at this day's venue count as used, so the next one is picked.
    for (const m of pool.values()) for (const l of m.values()) for (const g of l) if (!canDo(g.name, venue)) used.add(g.name);
    const take = (f: string, k: Kind) => { const g = pick(pool, f, k, turn, used); if (g) used.add(g.name); return g; };
    const sprint: Item[] = [], cod: Item[] = [], plyo: Item[] = [], lower: Item[] = [], upper: Item[] = [], core: Item[] = [];
    const field = FIELD.includes(inp.identity);
    for (const f of fs) {
      if (hi) {
        const s = take(f, 'hi') ?? take(f, 'tech'); if (s) sprint.push(item(s, f));
        const p = take(f, 'plyo'); if (p) plyo.push(item(p, f));
        if (field) { const a = take(f, 'cod'); if (a) cod.push(item(a, f)); }
      } else {
        const t = take(f, 'tech') ?? take(f, 'hi'); if (t) sprint.push(item(t, f));
        const l = take(f, 'lower'); if (l) lower.push(item(l, f));
      }
      const c = take(f, 'core'); if (c) core.push(item(c, f));
    }
    for (const f of keepFaults) { const c = take(f, 'core'); if (c) core.push(item(c, f, true)); }
    // One upper-body lift on the technical days (2 a week, non-consecutive, within the published youth strength range).
    if (!hi) {
      const ups = [...new Set([...pool.values()].flatMap((m) => m.get('upper') ?? []))].filter((g) => !used.has(g.name)).sort((a, b) => a.name.localeCompare(b.name));
      if (ups.length) { const g = ups[turn % ups.length]; used.add(g.name); upper.push(item(g, g.faults.find((f) => fs.includes(f)) ?? null)); }
    }
    // Field sports: change of direction and deceleration every high-intensity day, even when no
    // limiter calls for it (it is part of how they run with speed).
    if (hi && FIELD.includes(inp.identity) && !cod.length) {
      const all = [...new Set([...pool.values()].flatMap((m) => m.get('cod') ?? []))].sort((a, b) => a.name.localeCompare(b.name));
      if (all.length) cod.push(item(all[turn % all.length], null));
    }
    const blocks: Block[] = [
      { key: 'sprint' as const, title: hi ? 'Sprint work' : 'Sprint mechanics', items: sprint },
      { key: 'cod' as const, title: 'Change of direction & deceleration', items: cod },
      { key: 'plyo' as const, title: 'Plyometrics', items: plyo },
      { key: 'lower' as const, title: 'Strength · lower body', items: lower },
      { key: 'upper' as const, title: 'Strength · upper body', items: upper },
      { key: 'core' as const, title: 'Strength · core', items: core },
    ].filter((b) => b.items.length);
    // The day's name says what is in it.
    const NAME: Record<BlockKey, string> = { sprint: hi ? 'Sprint' : 'Mechanics', cod: 'change of direction', plyo: 'plyometrics', lower: 'strength', upper: 'strength', core: 'core' };
    const parts = [...new Set(blocks.map((b) => NAME[b.key]))];
    const title = (priv ? 'Private session · ' : '') + (parts.length ? parts.join(' + ') : hi ? 'Sprint' : 'Mechanics');
    return { dow, label: DOW[dow], kind: priv ? 'private' : hi ? 'own_hi' : 'own_tech', venue, title, faults: fs, blocks };
  };

  const days: Day[] = [
    ownDay(1, true, 0), ownDay(2, false, 1), ownDay(3, true, 2), ownDay(4, false, 3),
    { dow: 5, label: 'Fri', kind: 'rest', venue: null, title: 'Rest', faults: [], blocks: [] },
    { dow: 6, label: 'Sat', kind: 'coach_sprint', venue: 'track', title: 'Sprint work with Coach Jafar', faults, blocks: [] },
    { dow: 0, label: 'Sun', kind: 'coach_sc', venue: 'track', title: 'Strength & conditioning with Coach Jafar', faults, blocks: [] },
  ];
  const plyoContacts = days.flatMap((d) => d.blocks.filter((b) => b.key === 'plyo').flatMap((b) => b.items)).reduce((s, i) => s + contactsOf(i.dose), 0);
  const notes: string[] = [];
  // Which published ranges apply: the youth sources for children and adolescents, the sprint
  // training ranges (Haugen 2019, trained sprinters) for older athletes. Age is context, never eligibility.
  notes.push(inp.age != null && inp.age < 18 ? 'Youth ranges apply (ACSM/NSCA youth strength; Ramirez-Campillo 2023 youth plyometrics; Moran 2018 youth sprint dose).' : 'Young-adult ranges apply (Haugen et al. 2019 sprint training ranges).');
  if (plyoContacts && plyoContacts < RULES.plyoWeeklyMin.value) notes.push(`Own-day jumps: ${plyoContacts} this week; the published minimum effective dose is ${RULES.plyoWeeklyMin.value} a week, counting the coach sessions.`);
  for (const f of faults) if (!pool.has(f)) notes.push(`No approved drill guide covers ${f} at this stage.`);
  return { days, general, plyoContacts, notes };
}

/** Today's day from the week (Sunday = 0). */
export const dayFor = (w: Week, date = new Date()) => w.days.find((d) => d.dow === date.getDay()) ?? null;
export const isExerciseItem = (i: Item) => isExercise(i.category);
