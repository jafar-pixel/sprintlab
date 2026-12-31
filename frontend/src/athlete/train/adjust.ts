// Coach adjustments to an athlete's week:
// · Restrictions (injury, rehab, a coach's call): what the app may not put in the week.
//   Saved as a coach decision in the athlete's journey; the latest one stands until its date.
// · Coach days: a day the coach builds on the fly. Saved in the athlete's active program for that
//   week and shown in place of the app's day.
import { sb } from '../../proven/cloud';
import { activeProgram, saveProgram } from '../profile';
import type { Block, PlanSession, PlanWeek, Program } from '../training';
import type { Guide } from '../lab/labData';
import { withChange } from './program';
import type { Meta } from './program';

export interface Restrictions { noRun: boolean; noJump: boolean; noCut: boolean; noFootLoad: boolean; note: string; until: string | null }
export const NONE: Restrictions = { noRun: false, noJump: false, noCut: false, noFootLoad: false, note: '', until: null };
export const RULES: { key: keyof Pick<Restrictions, 'noRun' | 'noJump' | 'noCut' | 'noFootLoad'>; label: string; takesOut: string }[] = [
  { key: 'noRun', label: 'No running or sprinting', takesOut: 'sprints, starts, sprint drills, conditioning runs' },
  { key: 'noJump', label: 'No jumping or landing', takesOut: 'plyometrics, bounds, hops, jumps' },
  { key: 'noCut', label: 'No cutting or change of direction', takesOut: 'agility and deceleration drills' },
  { key: 'noFootLoad', label: 'No weight on the feet (seated and lying only)', takesOut: 'everything done standing' },
];
export const isOn = (r: Restrictions) => r.noRun || r.noJump || r.noCut || r.noFootLoad;

const DAY_MS = 86_400_000;
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** The restrictions that stand today (none once their date has passed). */
export async function loadRestrictions(athleteId: string): Promise<Restrictions> {
  if (!sb) return NONE;
  const { data } = await sb.from('proven_journey_events').select('data, created_at').eq('athlete_id', athleteId).eq('kind', 'coach_decision')
    .eq('data->>type', 'restriction').order('created_at', { ascending: false }).limit(1).maybeSingle();
  const r = (data?.data as { restrictions?: Restrictions } | undefined)?.restrictions;
  if (!r) return NONE;
  if (r.until && r.until < iso(new Date())) return NONE;
  return { ...NONE, ...r };
}

export async function saveRestrictions(athleteId: string, profileId: string, r: Restrictions): Promise<void> {
  if (!sb) throw new Error('PROVEN database is not configured.');
  const on = RULES.filter((x) => r[x.key]).map((x) => x.label);
  const summary = on.length ? `Restrictions: ${on.join(', ')}${r.until ? ` until ${r.until}` : ''}${r.note ? `. ${r.note}` : ''}` : 'Restrictions cleared';
  const { error } = await sb.from('proven_journey_events').insert({ athlete_id: athleteId, kind: 'coach_decision', author_profile_id: profileId, summary: summary.slice(0, 2000), data: { type: 'restriction', restrictions: r } });
  if (error) throw new Error(/row-level/i.test(error.message) ? 'Only a coach can set restrictions.' : error.message);
}

/** Drills and exercises done seated or lying, with nothing on the feet. Only these stay when weight on the feet is off. */
export const FOOT_FREE = new Set(['Dead Bug (anti-extension)', 'Barbell Bench Press', 'Dumbbell Bench Press', 'Seated Dumbbell Shoulder Press', 'Band Seated Row', 'Band Pull-Apart', 'Seated Med-Ball Chest Pass', 'Seated Med-Ball Overhead Throw']);
const RUN = new Set(['sprint_drill', 'acceleration_drill', 'conditioning', 'mechanics_frontside', 'mechanics_backside']);

/** May the app put this guide in the week? */
export function allowed(r: Restrictions, g: Pick<Guide, 'name' | 'category'>): boolean {
  const c = g.category ?? '';
  if (r.noFootLoad) return FOOT_FREE.has(g.name);
  if (r.noRun && RUN.has(c)) return false;
  if (r.noJump && c === 'plyometric') return false;
  if (r.noCut && c === 'agility_drill') return false;
  return true;
}

// ── coach days ─────────────────────────────────────────────────────────────
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const parse = (s: string) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };

/** Which week of the program the date falls in, or null when the program doesn't cover it. */
export function programWeek(p: Pick<Program, 'start_date' | 'weeks'>, date: Date): number | null {
  const day = new Date(date); day.setHours(0, 0, 0, 0);
  const k = Math.floor((day.getTime() - parse(p.start_date).getTime()) / DAY_MS);
  if (k < 0 || k >= Math.max(1, p.weeks) * 7) return null;
  return Math.floor(k / 7) + 1;
}

/** The coach's sessions for the week of `mon`, by day of the week (0 = Sunday). */
export function coachDays(p: Program | null, mon: Date): Record<number, PlanSession> {
  if (!p) return {};
  const out: Record<number, PlanSession> = {};
  for (let i = 0; i < 7; i++) {
    const d = new Date(mon); d.setDate(mon.getDate() + i);
    const w = programWeek(p, d);
    if (w == null) continue;
    const s = p.plan?.weeks?.find((x) => x.week === w)?.sessions.find((x) => x.day === DAYS[d.getDay()] && x.kind !== 'cleared' && x.blocks?.length > 0);
    if (s) out[d.getDay()] = s;
  }
  return out;
}

/** Save (or clear, with no blocks) the coach's session for one date. Makes a one-week program when the athlete has none for that week. */
export async function saveCoachDay(athleteId: string, date: Date, title: string, blocks: Block[]): Promise<Program> {
  const p = await activeProgram(athleteId);
  const day = DAYS[date.getDay()];
  const keep = blocks.filter((b) => b.name.trim());
  let prog: { id?: string; athlete_id: string; start_date: string; weeks: number; focus: string[]; plan: { weeks: PlanWeek[]; meta?: unknown } };
  let w = p ? programWeek(p, date) : null;
  if (p && w != null) {
    prog = { id: p.id, athlete_id: athleteId, start_date: p.start_date, weeks: p.weeks, focus: p.focus ?? p.plan?.focus ?? [], plan: { weeks: JSON.parse(JSON.stringify(p.plan?.weeks ?? [])), meta: (p.plan as { meta?: unknown })?.meta } };
  } else {
    const mon = new Date(date); mon.setDate(date.getDate() - ((date.getDay() + 6) % 7));
    prog = { athlete_id: athleteId, start_date: iso(mon), weeks: 1, focus: p?.focus ?? [], plan: { weeks: [] } };
    w = 1;
  }
  let wk = prog.plan.weeks.find((x) => x.week === w);
  if (!wk) { wk = { week: w!, sessions: [] }; prog.plan.weeks.push(wk); }
  wk.sessions = wk.sessions.filter((s) => s.day !== day);
  if (keep.length) wk.sessions.push({ key: `w${w}_${day.slice(0, 3).toLowerCase()}_${Date.now().toString(36).slice(-4)}`, day, kind: 'training', title: title.trim() || 'Coach plan', blocks: keep, by: 'coach' } as PlanSession);
  prog.plan.meta = withChange((prog.plan.meta ?? {}) as Meta, 'coach', keep.length ? `${day} ${date.getMonth() + 1}/${date.getDate()}: ${title.trim() || 'Coach plan'}` : `${day} ${date.getMonth() + 1}/${date.getDate()}: back to the program's day`);
  return saveProgram(prog);
}
