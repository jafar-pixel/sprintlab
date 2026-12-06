// One PROVEN assessment: check-in → each test in battery order → review
// flags → assessment report. Kept in localStorage so a reload or a crash
// mid-session loses nothing.

import { useSyncExternalStore } from 'react';
import { BATTERY } from './battery';
import type { FlowReport } from './analysis';

export type Stage = 'checkin' | 'testing' | 'review' | 'report';

export interface TestResult {
  report: FlowReport;
  clip: string | null;
  savedAt: string;
}

export interface Session {
  id: string;
  stage: Stage;
  athlete: string;
  /** athletes.id in the PROVEN database, when picked from the roster. */
  athleteId: string | null;
  heightText: string;
  /** Benchmark group (sprint_benchmark_bands cohort). */
  cohort: string;
  /** Set once the assessment is saved to the database. */
  savedSessionId: string | null;
  /** Test ids in battery order that this athlete does today. */
  plan: string[];
  /** Index into plan of the test being run. */
  current: number;
  results: Record<string, TestResult>;
  skipped: string[];
  /** Flags the coach has reviewed: `${testId}:${index}`. */
  reviewed: string[];
  startedAt: string;
}

const KEY = 'proven.session.v1';

export const defaultPlan = () => BATTERY.filter((t) => t.available && !t.optional).map((t) => t.id);

function fresh(): Session {
  return {
    id: Math.random().toString(36).slice(2, 10),
    stage: 'checkin',
    athlete: '',
    athleteId: null,
    heightText: '',
    savedSessionId: null,
    cohort: 'overall_public_seed',
    plan: defaultPlan(),
    current: 0,
    results: {},
    skipped: [],
    reviewed: [],
    startedAt: new Date().toISOString(),
  };
}

function load(): Session {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const s = JSON.parse(raw) as Session;
      // drop tests that no longer exist
      s.plan = s.plan.filter((id) => BATTERY.some((t) => t.id === id && t.available));
      return { ...fresh(), ...s };
    }
  } catch {
    /* storage unavailable or corrupt: start clean */
  }
  return fresh();
}

let state: Session = load();
const listeners = new Set<() => void>();

function set(next: Session) {
  state = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    /* ignore */
  }
  listeners.forEach((l) => l());
}

const patch = (p: Partial<Session>) => set({ ...state, ...p });

/** Index of the first planned test with no result and not skipped, from `from`. */
function nextOpen(s: Session, from: number): number {
  for (let i = from; i < s.plan.length; i++) {
    const id = s.plan[i];
    if (!s.results[id] && !s.skipped.includes(id)) return i;
  }
  return -1;
}

function advance(s: Session): Session {
  const i = nextOpen(s, s.current + 1);
  const j = i >= 0 ? i : nextOpen(s, 0);
  if (j >= 0) return { ...s, current: j, stage: 'testing' };
  return { ...s, stage: 'review' };
}

export const session = {
  get: () => state,
  subscribe(l: () => void) {
    listeners.add(l);
    return () => listeners.delete(l);
  },
  setAthlete: (athlete: string) => patch({ athlete, athleteId: null }),
  pickAthlete: (athleteId: string, athlete: string, heightText?: string) =>
    patch({ athleteId, athlete, ...(heightText ? { heightText } : {}) }),
  markSaved: (savedSessionId: string) => patch({ savedSessionId }),
  setCohort: (cohort: string) => patch({ cohort }),
  setHeight: (heightText: string) => patch({ heightText }),
  togglePlan(id: string) {
    const has = state.plan.includes(id);
    const plan = has
      ? state.plan.filter((x) => x !== id)
      : BATTERY.map((t) => t.id).filter((x) => x === id || state.plan.includes(x));
    patch({ plan });
  },
  begin() {
    const i = nextOpen(state, 0);
    patch({ stage: i >= 0 ? 'testing' : 'review', current: Math.max(0, i) });
  },
  goTo(i: number) {
    patch({ stage: 'testing', current: i });
  },
  accept(testId: string, report: FlowReport, clip: string | null) {
    const results = { ...state.results, [testId]: { report, clip, savedAt: new Date().toISOString() } };
    set(advance({ ...state, results, savedSessionId: null, skipped: state.skipped.filter((x) => x !== testId) }));
  },
  skip(testId: string) {
    set(advance({ ...state, skipped: [...new Set([...state.skipped, testId])] }));
  },
  toggleReviewed(key: string) {
    const r = state.reviewed.includes(key) ? state.reviewed.filter((x) => x !== key) : [...state.reviewed, key];
    patch({ reviewed: r });
  },
  toReview: () => patch({ stage: 'review' }),
  toReport: () => patch({ stage: 'report' }),
  backToTesting: () => {
    const i = nextOpen(state, 0);
    patch({ stage: 'testing', current: i >= 0 ? i : state.current });
  },
  reset: () => set(fresh()),
  /** A new assessment for this athlete (from the coach app). plan = only these tests (e.g. ['body']). */
  startFor(o: { athleteId: string | null; athlete: string; heightText?: string; plan?: string[] }) {
    const plan = o.plan ? BATTERY.map((t) => t.id).filter((id) => o.plan!.includes(id)) : null;
    // Body Check on its own is its own process: straight to its test screen, no assessment check-in.
    const bodyOnly = !!plan && plan.length === 1 && plan[0] === 'body';
    set({ ...fresh(), athleteId: o.athleteId, athlete: o.athlete, heightText: o.heightText ?? '', ...(plan ? { plan } : {}), ...(bodyOnly ? { stage: 'testing' as const, current: 0 } : {}) });
  },
  /** Step back to an earlier stage (Check-in, Testing, Review); Report needs every test done or skipped. */
  goStage(stage: Stage) {
    if (stage === 'testing') { const i = nextOpen(state, 0); patch({ stage, current: i >= 0 ? i : state.current }); return; }
    if (stage === 'report' && nextOpen(state, 0) >= 0) return;
    patch({ stage });
  },
};

/** Something worth resuming: an athlete was entered or a test was done. */
export const hasOpenSession = (s: Session = state) => s.stage !== 'checkin' || Object.keys(s.results).length > 0 || !!s.athlete.trim();

export function useSession(): Session {
  return useSyncExternalStore(session.subscribe, session.get, session.get);
}

/** The whole assessment as one record for the athlete's file. */
export function assessmentRecord(s: Session) {
  return {
    type: 'PROVEN assessment',
    id: s.id,
    athlete: s.athlete,
    height: s.heightText,
    startedAt: s.startedAt,
    completedAt: new Date().toISOString(),
    tests: s.plan.map((id) => {
      const t = BATTERY.find((b) => b.id === id);
      const r = s.results[id];
      return {
        id,
        name: t?.name ?? id,
        status: r ? 'done' : s.skipped.includes(id) ? 'skipped' : 'not run',
        clip: r?.clip ?? null,
        metrics: r?.report.metrics ?? [],
        limiters: r?.report.limiters ?? [],
        flags: r?.report.flags ?? [],
        reps: r?.report.reps ?? null,
        steps: r?.report.steps ?? [],
        data: r?.report.data ?? {},
      };
    }),
  };
}
