// This week's plan for an athlete: the days buildWeek() lays out around the coach's Saturday and
// Sunday sessions, the coach's or the program's own sessions on top, restrictions applied, and which
// days are already done. My week (coach) and the Athlete App's Training screen both read it.
import { useEffect, useMemo, useState } from 'react';
import type { AthleteRow, Me } from '../api';
import { useAthleteContext } from '../../proven/context';
import { sessionsSince } from '../trainingData';
import { limitersOf, loadFaultMuscles, loadGuides } from '../lab/labData';
import type { FaultMuscles, Guide } from '../lab/labData';
import { loadScanData } from '../lab/scan';
import type { ScanData } from '../lab/scan';
import { buildWeek } from './week';
import type { Day, Identity, Venue } from './week';
import EQUIPMENT from './equipment.json';
import { activeProgram } from '../profile';
import type { PlanSession, Program } from '../training';
import { allowed, coachDays, isOn, loadRestrictions, NONE } from './adjust';
import type { Restrictions } from './adjust';

export const EQ = EQUIPMENT as Record<string, { equipment: string; track: boolean; gym: boolean; own: boolean; light_at_track: boolean }>;
const canDo = (drill: string, venue: Venue) => EQ[drill]?.[venue] ?? true;

/** PROVEN identity from the profile: track sprinters and jumpers run straight; field sports also cut and decelerate. */
export function identityOf(a: AthleteRow): Identity {
  const sport = (a.sport ?? '').toLowerCase(), pos = (a.position ?? '').toLowerCase();
  if (/track/.test(sport)) return /jump|vault/.test(pos) ? 'jumper' : 'sprinter';
  if (/basketball|volleyball/.test(sport)) return 'movement';
  return sport ? 'runs_with_speed' : 'sprinter';
}
const ageOf = (dob: string | null | undefined) => (dob ? Math.floor((Date.now() - new Date(dob).getTime()) / (365.25 * 864e5)) : null);
export const mondayOf = (d = new Date()) => { const x = new Date(d); const k = (x.getDay() + 6) % 7; x.setDate(x.getDate() - k); x.setHours(0, 0, 0, 0); return x; };
export const dateOfDow = (mon: Date, dow: number) => { const x = new Date(mon); x.setDate(mon.getDate() + ((dow + 6) % 7)); return x; };
export const keyOf = (mon: Date, dow: number) => `week-${dateOfDow(mon, dow).toISOString().slice(0, 10)}`;
export const isCoachKind = (d: Day) => d.kind === 'coach_sprint' || d.kind === 'coach_sc';

export function useWeekPlan(me: Me, athlete: AthleteRow, isCoach: boolean) {
  const { ctx, err: ctxErr } = useAthleteContext(athlete.id);
  const [scan, setScan] = useState<ScanData | null>(null);
  const [guides, setGuides] = useState<Guide[] | null>(null);
  const [fm, setFm] = useState<FaultMuscles>({});
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState<Set<string>>(new Set());
  const mon = useMemo(() => mondayOf(), []);
  const [rx, setRx] = useState<Restrictions>(NONE);
  const [prog, setProg] = useState<Program | null>(null);
  useEffect(() => {
    let on = true;
    void loadRestrictions(athlete.id).then((r) => on && setRx(r)).catch(() => undefined);
    void activeProgram(athlete.id, { publishedOnly: !isCoach }).then((p) => on && setProg(p)).catch(() => undefined);
    return () => { on = false; };
  }, [athlete.id, isCoach]);
  const coach = useMemo(() => coachDays(prog, mon), [prog, mon]);
  useEffect(() => {
    let on = true;
    Promise.all([loadScanData(), loadGuides(), loadFaultMuscles()]).then(([s, g, f]) => { if (on) { setScan(s); setGuides(g); setFm(f); } }).catch((e) => on && setErr((e as Error).message));
    return () => { on = false; };
  }, []);
  const reloadDone = () => void sessionsSince(athlete.id, mon.toISOString()).then((r) => setDone(new Set(r.map((x) => x.key))));
  useEffect(reloadDone, [athlete.id, mon]);

  const limiters = useMemo(() => (ctx && scan ? limitersOf(ctx.findings, fm, scan).filter((l) => l.confirmed) : []), [ctx, scan, fm]);
  const identity = identityOf(athlete);
  const week = useMemo(() => (guides && scan ? buildWeek({
    stage: ctx?.athlete?.stage ?? null, limiters: limiters.map((l) => l.fault), strengths: [], guides: guides.filter((g) => allowed(rx, g)), scan,
    age: ctx?.athlete?.age ?? ageOf(athlete.date_of_birth), identity, canDo,
  }) : null), [guides, scan, ctx, limiters, identity, athlete.date_of_birth, rx]);

  /** What the day is called once coach plans and restrictions are applied. */
  const titleOf = (d: Day) => {
    const cs = coach[d.dow];
    if (cs) return cs.title;
    if (!isOn(rx) || d.kind === 'rest') return d.title;
    if (isCoachKind(d)) return 'Session with Coach Jafar · adjusted';
    return d.blocks.length ? d.title : isCoach ? 'Build this day' : "Coach Jafar's plan";
  };
  /** The exercises of a day: the coach's or program's session when there is one, else the built day. */
  const itemsOf = (d: Day): { name: string; dose: string }[] => {
    const cs: PlanSession | undefined = coach[d.dow];
    return cs ? cs.blocks.map((b) => ({ name: b.name, dose: b.dose ?? '' })) : d.blocks.flatMap((b) => b.items.map((i) => ({ name: i.name, dose: i.dose })));
  };
  /** A day held by Coach Jafar (his group session), not one the athlete runs alone. */
  const coachHeld = (d: Day) => { const cs = coach[d.dow]; return cs ? (cs as { by?: string }).by !== 'ai' && isCoachKind(d) : isCoachKind(d); };

  return { ctx, err: err ?? ctxErr, scan, guides, fm, done, mon, rx, setRx, prog, setProg, coach, limiters, identity, week, titleOf, itemsOf, coachHeld, reloadDone, me };
}
