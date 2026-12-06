// One PROVEN assessment: check-in → each test in battery order → review
// flags → assessment report. Kept in localStorage so a reload or a crash
// mid-session loses nothing.

import { useSyncExternalStore } from 'react';
import { BATTERY } from './battery';
import type { FlowReport } from './analysis';
import { bestIndex, dose } from './protocols';

export type Stage = 'checkin' | 'screening' | 'testing' | 'review' | 'report';

/** One numbered attempt at a station; every attempt is kept. */
export interface Attempt {
  n: number;
  report: FlowReport;
  clip: string | null;
  savedAt: string;
  valid: boolean;
  /** proven_assessment_attempts.id once saved. */
  attemptId: string | null;
}

/** Readiness check (workbook: sleep, fatigue, soreness, pain, illness, recent exertion). 0 = good, 2 = bad. */
export interface Readiness { sleep: number | null; fatigue: number | null; soreness: number | null; pain: number | null; illness: number | null; exertion: number | null; note: string }
export type Gate = 'proceed' | 'modify' | 'defer';
/** One screen: 0–2 per scoring item, per side where it applies. */
export interface ScreenScore { scores: Record<string, number | null>; note: string; deferred: string | null }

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
  /** proven_assessment_sessions.id: created when the session starts, so every step is saved as it happens. */
  cloudId: string | null;
  consent: boolean;
  readiness: Readiness;
  gate: Gate | null;
  screens: Record<string, ScreenScore>;
  /** Cue responsiveness 0–2, scored once for the session. */
  cue: number | null;
  attempts: Record<string, Attempt[]>;
  /** Epoch ms when the current rest ends. */
  restUntil: number | null;
  /** Last database save problem (the session is still on this device). */
  syncError: string | null;
}

const KEY = 'proven.session.v1';
const a0 = () => new Date().toISOString();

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
    cloudId: null,
    consent: false,
    readiness: { sleep: null, fatigue: null, soreness: null, pain: null, illness: null, exertion: null, note: '' },
    gate: null,
    screens: {},
    cue: null,
    attempts: {},
    restUntil: null,
    syncError: null,
  };
}

/** Best valid attempt becomes the test's result; no valid attempt = no result. */
function withBest(s: Session, testId: string, list: Attempt[]): Session {
  const i = bestIndex(testId, list.map((a) => ({ valid: a.valid, data: a.report.data as Record<string, unknown> })));
  const results = { ...s.results };
  if (i >= 0) results[testId] = { report: list[i].report, clip: list[i].clip, savedAt: list[i].savedAt };
  else delete results[testId];
  return { ...s, attempts: { ...s.attempts, [testId]: list }, results };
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
  /** From check-in: movement screening comes before maximal tests. */
  begin() {
    patch({ stage: 'screening' });
  },
  /** From screening to the first open station. */
  toTesting() {
    const i = nextOpen(state, 0);
    patch({ stage: i >= 0 ? 'testing' : 'review', current: Math.max(0, i), restUntil: null });
  },
  goTo(i: number) {
    patch({ stage: 'testing', current: i });
  },
  /** Keep this attempt. Stay on the station (rest) until the protocol's attempts are done, then advance. */
  accept(testId: string, report: FlowReport, clip: string | null): Attempt {
    const prior = state.attempts[testId] ?? [];
    const a: Attempt = { n: prior.length + 1, report, clip, savedAt: a0(), valid: !report.flags.some((f) => f.level === 'error'), attemptId: null };
    const d = dose(testId);
    let next = withBest({ ...state, savedSessionId: null, skipped: state.skipped.filter((x) => x !== testId) }, testId, [...prior, a]);
    next = a.n < d.target ? { ...next, restUntil: Date.now() + d.rest_s * 1000 } : { ...advance(next), restUntil: null };
    set(next);
    return a;
  },
  /** Coach marks an attempt valid or invalid; the best attempt is picked again. */
  setValid(testId: string, n: number, valid: boolean) {
    const list = (state.attempts[testId] ?? []).map((a) => (a.n === n ? { ...a, valid } : a));
    set(withBest({ ...state, savedSessionId: null }, testId, list));
  },
  setAttemptId(testId: string, n: number, attemptId: string) {
    const list = (state.attempts[testId] ?? []).map((a) => (a.n === n ? { ...a, attemptId } : a));
    patch({ attempts: { ...state.attempts, [testId]: list } });
  },
  /** Coach ends the station early (enough attempts) and moves on. */
  nextStation: () => set({ ...advance(state), restUntil: null }),
  setCloudId: (cloudId: string | null) => patch({ cloudId }),
  setSyncError: (syncError: string | null) => patch({ syncError }),
  setConsent: (consent: boolean) => patch({ consent }),
  setReadiness: (r: Partial<Readiness>) => patch({ readiness: { ...state.readiness, ...r } }),
  setGate: (gate: Gate | null) => patch({ gate }),
  setScreen(key: string, p: Partial<ScreenScore>) {
    const cur = state.screens[key] ?? { scores: {}, note: '', deferred: null };
    patch({ screens: { ...state.screens, [key]: { ...cur, ...p, scores: { ...cur.scores, ...(p.scores ?? {}) } } } });
  },
  setCue: (cue: number | null) => patch({ cue }),
  toScreening: () => patch({ stage: 'screening' }),
  /** Rebuild a session saved in the database (resume on any device). */
  restore: (s: Session) => set({ ...fresh(), ...s }),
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
