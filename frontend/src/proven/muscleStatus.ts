// Muscle status for any athlete, from their latest PROVEN assessment: which muscle groups are
// limiters and which are strengths. Drill cards and assessment cards read the same answer.
//
//  Limiter  — a fault found in the latest assessment loads the group (primary or secondary muscle),
//             or the group's tests score below 0.45 against PROVEN coaching standards (1 = elite).
//  Strength — the group's tests score 0.75 or better, and no fault loads it.
//  Rejected findings are left out. With no closed assessment, the athlete's latest saved
//  measurements are used, so athletes assessed before the athlete context still light up.
import { useEffect, useState } from 'react';
import { loadContext, type AthleteContext } from './context';
import { FAULTS } from './faults';
import { BUILT_IN_MAPS, athleteResults, liveFocus } from './testMaps';

export type GroupKey = 'glutes' | 'quadriceps' | 'hamstrings' | 'adductors' | 'calves' | 'core' | 'hip_flexors' | 'shins' | 'shoulders_arms' | 'upper_back' | 'chest';
export type Status = 'limiter' | 'strength';
export interface GroupStatus { status: Status; why: string[] }
export interface MuscleStatus {
  groups: Partial<Record<GroupKey, GroupStatus>>;
  /** date of the assessment the status comes from (null = latest measurements, no closed assessment) */
  date: string | null;
  name: string | null;
  sex: 'f' | 'm' | null;
  age: number | null;
}

/** PROVEN muscle key → drill-card muscle groups. */
export const MUSCLE_GROUPS: Record<string, GroupKey[]> = {
  gluteus_maximus: ['glutes'], gluteus_medius: ['glutes'], tensor_fasciae_latae: ['hip_flexors'],
  vastus_lateralis: ['quadriceps'], vastus_medialis: ['quadriceps'], rectus_femoris: ['quadriceps', 'hip_flexors'], sartorius: ['hip_flexors'],
  biceps_femoris: ['hamstrings'], semitendinosus: ['hamstrings'], adductor_longus_pectineus: ['adductors'],
  gastrocnemius: ['calves'], soleus: ['calves'], extensor_digitorum_longus: ['shins'],
  rectus_abdominis: ['core'], external_obliques: ['core'], thoracolumbar_fascia: ['core'], serratus_anterior: ['core'],
  deltoids: ['shoulders_arms'], biceps_brachii: ['shoulders_arms'], triceps_brachii: ['shoulders_arms'], brachioradialis: ['shoulders_arms'], infraspinatus: ['shoulders_arms'],
  trapezius_upper: ['upper_back'], trapezius_lower: ['upper_back'], teres_major: ['upper_back'], latissimus_dorsi: ['upper_back'],
  pectoralis_major: ['chest'],
};
/** Test-map group label ("Calves (gastrocnemius / soleus)") → group key. */
export function groupKeyOf(label: string): GroupKey | null {
  const s = label.toLowerCase();
  if (s.startsWith('glute')) return 'glutes';
  if (s.startsWith('quad')) return 'quadriceps';
  if (s.startsWith('hamstring')) return 'hamstrings';
  if (s.startsWith('adductor')) return 'adductors';
  if (s.startsWith('calves') || s.startsWith('calf')) return 'calves';
  if (s.startsWith('core')) return 'core';
  if (s.startsWith('hip flexor')) return 'hip_flexors';
  if (s.startsWith('shin')) return 'shins';
  if (s.startsWith('chest')) return 'chest';
  if (s.startsWith('upper back')) return 'upper_back';
  if (s.startsWith('shoulder')) return 'shoulders_arms';
  return null;
}

type Data = Record<string, number | null | undefined>;
const TEST_NAME: Record<string, string> = { cmj: 'Countermovement jump', drop12: 'Drop jump', hops: 'Repeated hops', broad: 'Broad jump', start10: '40-yard sprint', fly20: 'Fly sprint', accelDecel: 'Accel to decel', agility5105: '5-10-5' };

/** One score per test (mean of its movement-focus bars), with the numbers behind it. */
export function testScores(results: Record<string, Data>): { test: string; score: number; detail: string }[] {
  const out: { test: string; score: number; detail: string }[] = [];
  for (const [test, d] of Object.entries(results)) {
    const bars = liveFocus(test, d ?? {});
    if (!bars.length) continue;
    out.push({ test, score: bars.reduce((a, b) => a + b.value, 0) / bars.length, detail: bars.map((b) => b.detail).filter(Boolean).join(' · ') });
  }
  return out;
}

export interface Finding { fault_key: string; decision?: string | null; label?: string | null; muscles?: { muscle: string; role: string }[] | null }

/** Limiters and strengths from findings and test results. */
export function computeStatus(findings: Finding[], results: Record<string, Data>): Partial<Record<GroupKey, GroupStatus>> {
  const lim = new Map<GroupKey, string[]>();
  const add = (g: GroupKey, why: string) => { const w = lim.get(g) ?? []; if (!w.includes(why)) w.push(why); lim.set(g, w); };
  for (const f of findings) {
    if (f.decision === 'rejected') continue;
    const name = f.label || FAULTS[f.fault_key]?.name || f.fault_key.replace(/_/g, ' ');
    const ms: [string, number][] = f.muscles?.length
      ? f.muscles.map((m) => [m.muscle, /^(1|primary)$/i.test(m.role) ? 1 : /^(2|secondary)$/i.test(m.role) ? 2 : 3])
      : FAULTS[f.fault_key]?.muscles ?? [];
    for (const [m, r] of ms) if (r <= 2) for (const g of MUSCLE_GROUPS[m] ?? []) add(g, name);
  }
  // test scores per group (the test's primary muscle groups)
  const per = new Map<GroupKey, { score: number; why: string }[]>();
  for (const t of testScores(results)) {
    const map = BUILT_IN_MAPS[t.test];
    if (!map) continue;
    for (const label of map.primary_groups) {
      const g = groupKeyOf(label);
      if (g) per.set(g, [...(per.get(g) ?? []), { score: t.score, why: `${TEST_NAME[t.test] ?? map.title}${t.detail ? `: ${t.detail}` : ''}` }]);
    }
  }
  const out: Partial<Record<GroupKey, GroupStatus>> = {};
  for (const [g, xs] of per) {
    const mean = xs.reduce((a, b) => a + b.score, 0) / xs.length;
    if (mean < 0.45) for (const x of xs) add(g, x.why);
    else if (mean >= 0.75 && !lim.has(g)) out[g] = { status: 'strength', why: xs.map((x) => x.why) };
  }
  for (const [g, why] of lim) out[g] = { status: 'limiter', why };
  return out;
}

const sexOf = (s: string | null | undefined): 'f' | 'm' | null => (!s ? null : /^(f|female|girl|woman)$/i.test(s) ? 'f' : /^(m|male|boy|man)$/i.test(s) ? 'm' : null);

const cache = new Map<string, Promise<MuscleStatus | null>>();
/** Status for one athlete (cached for a minute). */
export function muscleStatus(athleteId: string): Promise<MuscleStatus | null> {
  if (!cache.has(athleteId)) {
    cache.set(athleteId, (async () => {
      let ctx: AthleteContext | null = null;
      try { ctx = await loadContext(athleteId); } catch { ctx = null; }
      const results = ctx?.assessment?.results && Object.keys(ctx.assessment.results).length ? ctx.assessment.results : await athleteResults(athleteId).catch(() => ({}));
      const groups = computeStatus(ctx?.findings ?? [], results ?? {});
      return { groups, date: ctx?.assessment?.date ?? null, name: ctx?.athlete?.first_name ?? null, sex: sexOf(ctx?.athlete?.sex) ?? (ctx?.art === 'female' ? 'f' : ctx?.art === 'male' ? 'm' : null), age: ctx?.athlete?.age ?? null };
    })());
    setTimeout(() => cache.delete(athleteId), 60_000);
  }
  return cache.get(athleteId)!;
}

export function useMuscleStatus(athleteId: string | null | undefined): MuscleStatus | null {
  const [got, setGot] = useState<{ id: string; s: MuscleStatus | null } | null>(null);
  useEffect(() => {
    if (!athleteId) return;
    let live = true;
    void muscleStatus(athleteId).then((s) => live && setGot({ id: athleteId, s })).catch(() => live && setGot({ id: athleteId, s: null }));
    return () => { live = false; };
  }, [athleteId]);
  return athleteId && got?.id === athleteId ? got.s : null;
}

export const STATUS_STYLE: Record<Status, { name: string; color: string; what: string }> = {
  limiter: { name: 'Limiter', color: '#FF2D3D', what: 'Holding this athlete back' },
  strength: { name: 'Strength', color: '#2BFF88', what: 'At or above the PROVEN standard' },
};
