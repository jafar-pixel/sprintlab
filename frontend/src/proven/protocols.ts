// PROVEN protocol library: how each test is administered (attempts, sets,
// rest, best-attempt rule), read from proven_protocols. The same engine runs
// every station; the protocol row is the only thing that differs.
import { useSyncExternalStore } from 'react';
import { sb } from './cloud';

export interface Protocol {
  id: string;
  test_key: string;
  version: string;
  status: 'draft' | 'published' | 'retired';
  stage: 'intake' | 'body' | 'screen' | 'performance';
  sort: number;
  name: string;
  setup: string | null;
  attempts: number;
  sets: number;
  rest_s: number;
  best_rule: string | null;
  best_metric: string[] | null;
  best_direction: 'max' | 'min' | null;
  joint_focus: string | null;
  validity: string | null;
  steps: { step_no: number; kind: string; instruction: string }[];
  phases: { phase_no: number; name: string }[];
}

/** Used until the library loads (or with no database): the v1.0 rules from the workbook. */
const FALLBACK: Record<string, Pick<Protocol, 'attempts' | 'sets' | 'rest_s' | 'best_metric' | 'best_direction' | 'best_rule'>> = {
  cmj: { attempts: 3, sets: 1, rest_s: 120, best_metric: ['heightCm'], best_direction: 'max', best_rule: 'Highest valid jump height' },
  broad: { attempts: 3, sets: 1, rest_s: 120, best_metric: ['distanceM'], best_direction: 'max', best_rule: 'Longest valid distance' },
  hops: { attempts: 1, sets: 2, rest_s: 120, best_metric: ['bestRsi'], best_direction: 'max', best_rule: 'Both sets kept' },
  drop12: { attempts: 3, sets: 1, rest_s: 180, best_metric: ['rsi'], best_direction: 'max', best_rule: 'Highest valid RSI' },
  start10: { attempts: 3, sets: 1, rest_s: 300, best_metric: ['gate_total', 'total'], best_direction: 'min', best_rule: 'Lowest valid 40 yd time' },
  fly20: { attempts: 3, sets: 1, rest_s: 300, best_metric: ['gate_total', 'total'], best_direction: 'min', best_rule: 'Lowest valid fly time' },
  accelDecel: { attempts: 3, sets: 1, rest_s: 180, best_metric: ['stopDistanceM'], best_direction: 'min', best_rule: 'Shortest valid stopping distance' },
  agility5105: { attempts: 2, sets: 2, rest_s: 180, best_metric: ['totalS'], best_direction: 'min', best_rule: 'Lowest valid time' },
};

let cache: Protocol[] = [];
let loading: Promise<void> | null = null;
const subs = new Set<() => void>();

export function loadProtocols(): Promise<void> {
  if (!sb) return Promise.resolve();
  loading ??= (async () => {
    const { data } = await sb!
      .from('proven_protocols')
      .select('*, steps:proven_protocol_steps(step_no, kind, instruction), phases:proven_protocol_phases(phase_no, name)')
      .neq('status', 'retired')
      .order('sort');
    // newest version per test
    const by = new Map<string, Protocol>();
    for (const p of (data ?? []) as Protocol[]) {
      const cur = by.get(p.test_key);
      if (!cur || p.version.localeCompare(cur.version, undefined, { numeric: true }) > 0) by.set(p.test_key, p);
    }
    cache = [...by.values()].map((p) => ({ ...p, steps: [...p.steps].sort((a, b) => a.step_no - b.step_no), phases: [...p.phases].sort((a, b) => a.phase_no - b.phase_no) }));
    subs.forEach((f) => f());
  })().catch(() => { loading = null; });
  return loading;
}

export function useProtocols(): Protocol[] {
  return useSyncExternalStore((f) => { subs.add(f); void loadProtocols(); return () => subs.delete(f); }, () => cache, () => cache);
}

export const protocolFor = (testKey: string): Protocol | null => cache.find((p) => p.test_key === testKey) ?? null;
export const screens = (): Protocol[] => cache.filter((p) => p.stage === 'screen');

/** Attempts and rest for a station (protocol, or the workbook fallback). */
export function dose(testKey: string) {
  const p = protocolFor(testKey);
  const f = FALLBACK[testKey];
  return {
    version: p?.version ?? '1.0',
    target: (p?.attempts ?? f?.attempts ?? 1) * (p?.sets ?? f?.sets ?? 1),
    rest_s: p?.rest_s ?? f?.rest_s ?? 0,
    metric: p?.best_metric ?? f?.best_metric ?? null,
    direction: p?.best_direction ?? f?.best_direction ?? null,
    rule: p?.best_rule ?? f?.best_rule ?? null,
  };
}

/** The value an attempt is judged on: first best_metric key that has a number. */
export function scoreOf(testKey: string, data: Record<string, unknown> | undefined): number | null {
  const d = dose(testKey);
  for (const k of d.metric ?? []) {
    const v = data?.[k];
    if (typeof v === 'number' && Number.isFinite(v)) return v;
  }
  return null;
}

/** Index of the best valid attempt by the protocol's rule (last valid one if no rule/score). */
export function bestIndex<T extends { valid: boolean; data: Record<string, unknown> | undefined }>(testKey: string, attempts: T[]): number {
  const d = dose(testKey);
  let best = -1;
  let bestV: number | null = null;
  attempts.forEach((a, i) => {
    if (!a.valid) return;
    const v = scoreOf(testKey, a.data);
    if (best < 0) { best = i; bestV = v; return; }
    if (v == null) return;
    if (bestV == null || (d.direction === 'min' ? v < bestV : v > bestV)) { best = i; bestV = v; }
  });
  return best;
}

// ── Movement screening: the 0–2 scoring and tag → limiter map from ASSESSMENT_PROTOCOLS §2.6–2.8 ──
export type ScreenItem = 'position' | 'stability' | 'coordination' | 'symmetry';
export const SCREEN_ITEMS: { key: ScreenItem; name: string; scale: [string, string, string]; limiters: string[] }[] = [
  { key: 'position', name: 'Position ownership', scale: ['Cannot hold', 'Holds with compensation', 'Clean hold'], limiters: ['asymmetry', 'coordination'] },
  { key: 'stability', name: 'Stability', scale: ['Loses position under load', 'Wobbles', 'Stable throughout'], limiters: ['strength_power'] },
  { key: 'coordination', name: 'Coordination', scale: ['Out of sequence', 'Sequence OK, timing error', 'Clean'], limiters: ['coordination', 'rhythm'] },
  { key: 'symmetry', name: 'Symmetry', scale: ['Clear L/R asymmetry', 'Mild asymmetry', 'Symmetric'], limiters: ['asymmetry'] },
];
export const CUE_SCALE: [string, string, string] = ['None', 'Partial', 'Immediate'];

/** Fallback screen list when the library has not loaded. */
export const SCREEN_FALLBACK = [
  { test_key: 'scr_posture', name: 'Static posture', setup: 'Front, back, left, right; hold 5 s each.' },
  { test_key: 'scr_ohs', name: 'Overhead squat', setup: '3 controlled repetitions; front and side.' },
  { test_key: 'scr_sls', name: 'Single-leg squat', setup: '3 controlled repetitions per leg; front and side.' },
  { test_key: 'scr_ankle', name: 'Ankle mobility (knee-to-wall)', setup: '3 attempts each side; heel down.' },
  { test_key: 'scr_hip', name: 'Hip flexion and stability', setup: '3 active knee raises per side; front and side.' },
  { test_key: 'scr_wall', name: 'Sprint position (wall drill)', setup: '3 repetitions each side; side view.' },
];
