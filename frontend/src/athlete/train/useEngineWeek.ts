// The engine's week for an athlete: their confirmed limiters, stage, age, identity and
// restrictions, with drills from approved guides where the equipment is (same as My week).
import { useEffect, useMemo, useState } from 'react';
import type { AthleteRow } from '../api';
import { useAthleteContext } from '../../proven/context';
import { limitersOf, loadFaultMuscles, loadGuides, onGuidesChange } from '../lab/labData';
import type { FaultMuscles, Guide } from '../lab/labData';
import { loadScanData } from '../lab/scan';
import type { ScanData } from '../lab/scan';
import { buildWeek } from './week';
import type { Venue, Week } from './week';
import EQUIPMENT from './equipment.json';
import { allowed, loadRestrictions, NONE } from './adjust';
import type { Restrictions } from './adjust';
import { identityOf } from './useWeekPlan';

const EQ = EQUIPMENT as Record<string, Record<Venue, boolean>>;
const canDo = (drill: string, venue: Venue) => EQ[drill]?.[venue] ?? true;
const ageOf = (dob: string | null | undefined) => (dob ? Math.floor((Date.now() - new Date(dob).getTime()) / (365.25 * 864e5)) : null);

export function useEngineWeek(athlete: AthleteRow): { week: Week | null; guides: Guide[] | null; stage: string | null; rx: Restrictions; setRx: (r: Restrictions) => void; err: string | null } {
  const { ctx, err: ctxErr } = useAthleteContext(athlete.id);
  const [scan, setScan] = useState<ScanData | null>(null);
  const [guides, setGuides] = useState<Guide[] | null>(null);
  const [fm, setFm] = useState<FaultMuscles>({});
  const [rx, setRx] = useState<Restrictions>(NONE);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    let on = true;
    const load = () => Promise.all([loadScanData(), loadGuides(), loadFaultMuscles()]).then(([s, g, f]) => { if (on) { setScan(s); setGuides(g); setFm(f); } }).catch((e) => on && setErr((e as Error).message));
    void load();
    const off = onGuidesChange(() => void load());
    return () => { on = false; off(); };
  }, []);
  useEffect(() => { let on = true; void loadRestrictions(athlete.id).then((r) => on && setRx(r)).catch(() => undefined); return () => { on = false; }; }, [athlete.id]);
  const limiters = useMemo(() => (ctx && scan ? limitersOf(ctx.findings, fm, scan).filter((l) => l.confirmed) : []), [ctx, scan, fm]);
  const week = useMemo(() => (guides && scan ? buildWeek({
    stage: ctx?.athlete?.stage ?? null, limiters: limiters.map((l) => l.fault), strengths: [], guides: guides.filter((g) => allowed(rx, g)), scan,
    age: ctx?.athlete?.age ?? ageOf(athlete.date_of_birth), identity: identityOf(athlete), canDo,
  }) : null), [guides, scan, ctx, limiters, athlete, rx]);
  return { week, guides, stage: ctx?.athlete?.stage ?? null, rx, setRx, err: err ?? ctxErr ?? null };
}
