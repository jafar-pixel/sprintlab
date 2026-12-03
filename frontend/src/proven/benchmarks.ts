// Benchmarks from the PROVEN database: public sprint result bands
// (sprint_benchmark_bands) and NFL combine position bands
// (nfl_combine_position_benchmarks). Fetched when a coach is signed in and
// kept on this device for offline sessions.

import { useEffect, useSyncExternalStore } from 'react';
import { sb } from './cloud';

export interface Band { p10: number; p25: number; p50: number; p75: number; p90: number; lowerIsBetter: boolean; source: string; n: number | null; label: string }

interface Cache { sprint: Record<string, Record<string, Band>>; nfl: Record<string, Record<string, Band>>; at: string }
const KEY = 'proven.benchmarks.v1';
let cache: Cache | null = (() => { try { return JSON.parse(localStorage.getItem(KEY) ?? 'null'); } catch { return null; } })();
const subs = new Set<() => void>();

export async function loadBenchmarks() {
  if (!sb) return;
  const [a, b] = await Promise.all([
    sb.from('sprint_benchmark_bands').select('test_id, cohort, p10_s, p25_s, p50_s, p75_s, p90_s, faster_is_better, source_type, n'),
    sb.from('nfl_combine_position_benchmarks').select('metric, position, p10, p25, median, p75, p90, better_direction, source_dataset, count'),
  ]);
  if (a.error || b.error) return;
  const next: Cache = { sprint: {}, nfl: {}, at: new Date().toISOString() };
  for (const r of a.data ?? []) {
    (next.sprint[r.test_id] ??= {})[r.cohort] = {
      p10: +r.p10_s, p25: +r.p25_s, p50: +r.p50_s, p75: +r.p75_s, p90: +r.p90_s, lowerIsBetter: r.faster_is_better !== false,
      source: r.source_type ?? '', n: r.n ?? null, label: cohortName(r.cohort),
    };
  }
  for (const r of b.data ?? []) {
    (next.nfl[r.metric] ??= {})[r.position] = {
      p10: +r.p10, p25: +r.p25, p50: +r.median, p75: +r.p75, p90: +r.p90, lowerIsBetter: r.better_direction === 'lower',
      source: 'NFL combine', n: r.count ?? null, label: `NFL combine ${r.position}`,
    };
  }
  cache = next;
  try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* full */ }
  subs.forEach((f) => f());
}

export function useBenchmarks(signedIn: boolean): Cache | null {
  useEffect(() => { if (signedIn) void loadBenchmarks(); }, [signedIn]);
  return useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => cache, () => cache);
}

export const COHORTS: { id: string; name: string }[] = [
  { id: 'overall_public_seed', name: 'Overall (public results)' },
  ...['DB', 'WR', 'RB', 'LB', 'QB', 'TE', 'DL', 'OL', 'SPEC'].map((p) => ({ id: `football_${p}`, name: `Football ${p}` })),
  { id: 'field_sports_youth_11_13', name: 'Youth field sports 11–13' },
];
export function cohortName(id: string) {
  return COHORTS.find((c) => c.id === id)?.name ?? id.replace(/_/g, ' ');
}

/** Best guess of the cohort from the roster's sport and position. */
export function cohortFor(sport?: string | null, position?: string | null): string {
  const s = (sport ?? '').toLowerCase();
  const p = (position ?? '').toUpperCase().replace(/[^A-Z]/g, '');
  if (s.includes('football')) {
    const map: Record<string, string> = { CB: 'DB', S: 'DB', FS: 'DB', SS: 'DB', DB: 'DB', WR: 'WR', RB: 'RB', HB: 'RB', FB: 'RB', LB: 'LB', QB: 'QB', TE: 'TE', DL: 'DL', DE: 'DL', DT: 'DL', OL: 'OL', OT: 'OL', OG: 'OL', C: 'OL', K: 'SPEC', P: 'SPEC' };
    if (map[p]) return `football_${map[p]}`;
  }
  return 'overall_public_seed';
}
const NFL_POS: Record<string, string> = { football_DB: 'CB', football_WR: 'WR', football_RB: 'RB' };

/** Where a value falls: interpolated percentile (0–100) and share beaten. */
export function place(b: Band, v: number) {
  const pts: [number, number][] = [[10, b.p10], [25, b.p25], [50, b.p50], [75, b.p75], [90, b.p90]];
  let pct: number;
  if (v <= pts[0][1]) pct = 10 * (b.p10 > 0 ? Math.max(0, v / b.p10) : 0);
  else if (v >= pts[4][1]) pct = 90 + 10 * Math.min(1, (v - b.p90) / Math.max(1e-6, b.p90 - b.p75));
  else {
    pct = 50;
    for (let i = 1; i < pts.length; i++) {
      const [p0, v0] = pts[i - 1];
      const [p1, v1] = pts[i];
      if (v >= v0 && v <= v1) { pct = p0 + ((v - v0) / Math.max(1e-6, v1 - v0)) * (p1 - p0); break; }
    }
  }
  pct = Math.max(0, Math.min(100, pct));
  const beats = b.lowerIsBetter ? 100 - pct : pct;
  return { pct, beats };
}

export interface BenchRow { test: string; what: string; value: number; unit: string; band: Band; beats: number }

/** Benchmarks that apply to one test's result. */
export function benchFor(c: Cache | null, testId: string, data: Record<string, number | null>, cohort: string): BenchRow[] {
  if (!c) return [];
  const out: BenchRow[] = [];
  const add = (what: string, value: number | null | undefined, unit: string, band?: Band) => {
    if (value == null || !Number.isFinite(value) || !band) return;
    out.push({ test: testId, what, value, unit, band, beats: place(band, value).beats });
  };
  const sprint = (id: string) => c.sprint[id]?.[cohort] ?? c.sprint[id]?.overall_public_seed;
  const nfl = (m: string) => (NFL_POS[cohort] ? c.nfl[m]?.[NFL_POS[cohort]] : undefined);
  const inches = (cm: number | null | undefined) => (cm == null ? null : cm / 2.54);
  if (testId === 'start10') {
    add('40 yd', data.gate_total, 's', sprint('football_40yd_dash'));
    add('40 yd', data.gate_total, 's', nfl('forty_yard_dash'));
    add('10 yd split', data.gate_split0_10, 's', sprint('football_10yd_split'));
    add('10 yd split', data.gate_split0_10, 's', nfl('ten_yard_split'));
  } else if (testId === 'fly20') {
    add('30 m fly', data.gate_total, 's', sprint('fly_30m'));
  } else if (testId === 'cmj') {
    add('Vertical jump', inches(data.heightCm), 'in', nfl('vertical_jump_in'));
  } else if (testId === 'broad') {
    add('Broad jump', data.distanceM != null ? data.distanceM / 0.0254 : null, 'in', nfl('broad_jump_in'));
  } else if (testId === 'agility5105') {
    add('5-10-5', data.totalS, 's', nfl('twenty_yard_shuttle'));
  }
  return out;
}

/** Which way is better for a stored measurement key (null = don't compare). */
export function betterOf(key: string): 'lower' | 'higher' | null {
  const k = key.replace(/^gate_/, '');
  if (/Frame$|^steps|^reps$|boxIn|heightM$|^direction/.test(k)) return null;
  if (/contact|Ms$|^split|^total|^leg\d|S$|time|fly20|forty/i.test(k)) return 'lower';
  if (/height|distance|rsi|Rsi|speed|Speed|freq|topSpeed|depth|Cm$/.test(k)) return 'higher';
  return null;
}
