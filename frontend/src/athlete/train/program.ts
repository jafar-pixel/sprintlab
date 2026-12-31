// The training program: the engine's weeks saved as a program the coach reviews and publishes.
// Sprint work, plyometrics and strength for speed live in one program and one calendar; the
// coach's Saturday and Sunday sessions are days in it. A peak date is optional. The coach and the
// athlete can change it: every change is kept with who made it, and the load is counted across
// sprint, jump and strength work together.
import type { Guide } from '../lab/labData';
import { guideByName } from '../lab/labData';
import type { PlanSession, PlanWeek, Program } from '../training';
import { contactsOf } from './week';
import type { Week } from './week';

export const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export type Who = 'athlete' | 'coach' | 'ai';
export interface Change { at: string; by: Who; text: string }
export interface Meta {
  title?: string;
  /** the date the program builds toward (a meet, combine, season opener) */
  peak?: { date: string; label: string } | null;
  /** drafts stay with the coach until published; older programs have no flag and count as published */
  published?: boolean;
  testWeek?: boolean;
  changes?: Change[];
}
export type SessionKind = 'training' | 'coach' | 'assessment';
export interface ProgramSession extends PlanSession { by?: Who; type?: 'speed' | 'plyo' | 'strength' | 'coach' | 'test' }

const DAY_MS = 86_400_000;
const parse = (s: string) => { const [y, m, d] = s.slice(0, 10).split('-').map(Number); return new Date(y, m - 1, d); };
export const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const mondayOf = (d = new Date()) => { const x = new Date(d); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); x.setHours(0, 0, 0, 0); return x; };

export const metaOf = (p: Pick<Program, 'plan'> | null | undefined): Meta => ((p?.plan as { meta?: Meta } | undefined)?.meta ?? {});
export const isPublished = (p: Pick<Program, 'plan'> | null | undefined) => !!p && metaOf(p).published !== false;

/** Whole weeks from the start to the peak date, at least 1. */
export function weeksToPeak(start: string, peak: string): number {
  return Math.max(1, Math.ceil((parse(peak).getTime() - parse(start).getTime() + DAY_MS) / (7 * DAY_MS)));
}

/** Calendar date of a session: the program start's Monday + week + weekday. */
export function dateOf(p: Pick<Program, 'start_date'>, week: number, day: string): Date {
  const mon = mondayOf(parse(p.start_date));
  const dow = DAYS.findIndex((d) => d.toLowerCase() === day.toLowerCase());
  const d = new Date(mon); d.setDate(mon.getDate() + (week - 1) * 7 + ((dow + 6) % 7));
  return d;
}

/** What kind of work leads a session, for its colour on the calendar. */
export function typeOf(s: ProgramSession, guides: Pick<Guide, 'name' | 'category'>[]): NonNullable<ProgramSession['type']> {
  if (s.type) return s.type;
  if (s.kind === 'assessment') return 'test';
  if (s.kind === 'coach') return 'coach';
  const cats = s.blocks.map((b) => guideByName(guides, b.name)?.category ?? '');
  if (cats.some((c) => /sprint|acceleration|mechanics|agility/.test(c))) return 'speed';
  if (cats.some((c) => c === 'plyometric')) return 'plyo';
  return 'strength';
}

/** The engine's week as program weeks. Coach days stay coach days; the last week can be a testing week. */
export function planFromWeek(week: Week, n: number, opts: { testWeek?: boolean } = {}): PlanWeek[] {
  const out: PlanWeek[] = [];
  for (let w = 1; w <= n; w++) {
    const sessions: ProgramSession[] = [];
    for (const d of week.days) {
      const day = DAYS[d.dow], key = `w${w}_${day.slice(0, 3).toLowerCase()}`;
      if (opts.testWeek && w === n && d.kind === 'coach_sprint') { sessions.push({ key, day, kind: 'assessment', title: 'Testing day · reassessment', blocks: [], by: 'ai', type: 'test' }); continue; }
      if (d.kind === 'coach_sprint' || d.kind === 'coach_sc') { sessions.push({ key, day, kind: 'coach', title: d.title, blocks: [], by: 'ai', type: 'coach' }); continue; }
      if (d.kind === 'rest' || !d.blocks.length) continue;
      sessions.push({ key, day, kind: 'training', title: d.title, by: 'ai', blocks: d.blocks.flatMap((b) => b.items.map((i) => ({ name: i.name, dose: i.dose }))) });
    }
    out.push({ week: w, theme: opts.testWeek && w === n ? 'Testing week' : undefined, sessions });
  }
  return out;
}

/** Metres of sprinting in a dose: "5×10–15 m" → 50 (the lower end), "3 reps" → 0. */
export function metresOf(dose: string): number {
  const m = /(\d+)\s*[×x]\s*(\d+)(?:\s*[–-]\s*\d+)?\s*m\b/i.exec(dose);
  if (!m) return 0;
  const n = Number(m[1]) * Number(m[2]);
  return /each/i.test(dose) ? n * 2 : n;
}
const setsIn = (dose: string) => { const m = /^\s*(\d+)\s*[×x]/i.exec(dose); return m ? Number(m[1]) : 0; };

export interface Load { sprintM: number; contacts: number; strengthSets: number }
/** One week's load: sprint metres, jump contacts and strength sets, counted together. Coach days count what the coach planned in them. */
export function loadOf(sessions: PlanSession[], guides: Pick<Guide, 'name' | 'category'>[]): Load {
  const L: Load = { sprintM: 0, contacts: 0, strengthSets: 0 };
  for (const s of sessions) for (const b of s.blocks) {
    const c = guideByName(guides, b.name)?.category ?? '', dose = b.dose ?? '';
    if (/sprint|acceleration|mechanics|agility/.test(c)) L.sprintM += metresOf(dose);
    else if (c === 'plyometric') L.contacts += contactsOf(dose);
    else if (c === 'strength' || c === 'conditioning') L.strengthSets += setsIn(dose);
  }
  return L;
}

/** Move a session to another day of the same week (swapping with what was there). */
export function moveSession(weeks: PlanWeek[], week: number, from: string, to: string): PlanWeek[] {
  return weeks.map((w) => (w.week !== week ? w : {
    ...w, sessions: w.sessions.map((s) => (s.day === from ? { ...s, day: to } : s.day === to ? { ...s, day: from } : s)),
  }));
}

export function withChange(meta: Meta, by: Who, text: string, at = new Date()): Meta {
  return { ...meta, changes: [{ at: at.toISOString(), by, text }, ...(meta.changes ?? [])].slice(0, 100) };
}
