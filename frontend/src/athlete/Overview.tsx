import { bestOnly } from '../proven/cloud';
// Athlete Overview: the five qualities as their real numbers (no scores), and progress
// as work done against work still to do — a progressive system, not a fixed one.
import { useEffect, useState } from 'react';
import { sb } from '../proven/cloud';
import type { AthleteRow } from './api';
import { BioChecklist } from './BioBuilder';
import { FindingsReview } from './Findings';
import { loadProgram } from './training';
import type { Log, Program } from './training';
import { Panel } from './ui';

interface Src { test: string; metric: string }
export interface Quality {
  key: string; name: string; unit: string; lowerIsBetter: boolean;
  /** coaching range for the bar: [developing, elite] in the metric's unit */
  range: [number, number];
  sources: Src[];
  fmt: (v: number) => string;
}
export const QUALITIES: Quality[] = [
  { key: 'accel', name: 'Acceleration', unit: 's · 0–10 yd', lowerIsBetter: true, range: [2.2, 1.5], sources: [{ test: 'start10', metric: 'gate_split0_10' }, { test: 'start10', metric: 'time' }], fmt: (v) => `${v.toFixed(2)} s` },
  { key: 'top', name: 'Top Speed', unit: 'mph', lowerIsBetter: false, range: [6, 11], sources: [{ test: 'fly20', metric: 'gate_topSpeed' }, { test: 'start10', metric: 'gate_topSpeed' }, { test: 'fly20', metric: 'velocity' }], fmt: (v) => `${(v * 2.23694).toFixed(1)} mph` },
  { key: 'cod', name: 'Change of Direction', unit: 's · 5-10-5', lowerIsBetter: true, range: [6.0, 4.2], sources: [{ test: 'agility5105', metric: 'totalS' }], fmt: (v) => `${v.toFixed(2)} s` },
  { key: 'decel', name: 'Deceleration', unit: 'm to stop', lowerIsBetter: true, range: [5, 1.5], sources: [{ test: 'accelDecel', metric: 'stopDistanceM' }], fmt: (v) => `${v.toFixed(2)} m` },
  { key: 'rsi', name: 'Reactive Strength', unit: 'RSI', lowerIsBetter: false, range: [0.8, 2.8], sources: [{ test: 'drop12', metric: 'rsi' }, { test: 'hops', metric: 'bestRsi' }], fmt: (v) => v.toFixed(2) },
];

type Hist = { value: number; at: string }[];
/** Latest and previous result of a quality, from the first source that has data. */
export function qualityValues(q: Quality, rows: { exercise_key: string; metric: string; value: number; measured_at: string }[]): { now: number; prev: number | null; at: string } | null {
  for (const s of q.sources) {
    const h: Hist = rows.filter((r) => r.exercise_key === s.test && r.metric === s.metric && Number.isFinite(Number(r.value)))
      .map((r) => ({ value: Number(r.value), at: r.measured_at })).sort((a, b) => b.at.localeCompare(a.at));
    if (h.length) return { now: h[0].value, prev: h.find((x) => x.at.slice(0, 10) !== h[0].at.slice(0, 10))?.value ?? null, at: h[0].at };
  }
  return null;
}
const level = (q: Quality, v: number) => Math.max(0.04, Math.min(1, (v - q.range[0]) / (q.range[1] - q.range[0])));

/** Planned sessions vs logged sessions, per program week. */
export function workByWeek(p: Program | null, logs: Log[]): { week: number; planned: number; done: number }[] {
  if (!p?.plan.weeks?.length) return [];
  return p.plan.weeks.map((w) => {
    const keys = w.sessions.filter((s) => s.kind !== 'assessment').map((s) => s.key);
    const done = new Set(logs.filter((l) => l.week === w.week && l.completed_at && keys.includes(l.session_key)).map((l) => l.session_key)).size;
    return { week: w.week, planned: keys.length, done };
  });
}

export function Overview({ athlete, isCoach, onAssess, onPrescribe }: { athlete: AthleteRow; isCoach: boolean; onAssess?: (plan?: string[]) => void; onPrescribe?: () => void }) {
  const [rows, setRows] = useState<{ exercise_key: string; metric: string; value: number; measured_at: string }[] | null>(null);
  const [prog, setProg] = useState<{ program: Program | null; logs: Log[] } | null>(null);
  useEffect(() => {
    let live = true;
    void (async () => {
      if (!sb) return;
      const { data } = await sb.from('proven_measurements').select('exercise_key, metric, value, measured_at, attempt:proven_assessment_attempts(is_best)').eq('athlete_id', athlete.id).order('measured_at', { ascending: false }).limit(2000);
      if (live) setRows(bestOnly(data) as never);
    })();
    void loadProgram(athlete.id).then((p) => live && setProg(p)).catch(() => live && setProg({ program: null, logs: [] }));
    return () => { live = false; };
  }, [athlete.id]);

  const weeks = workByWeek(prog?.program ?? null, prog?.logs ?? []);
  const planned = weeks.reduce((n, w) => n + w.planned, 0), done = weeks.reduce((n, w) => n + w.done, 0);
  const maxW = Math.max(1, ...weeks.map((w) => w.planned));

  return (
    <div className="flex flex-col gap-3">
      <div className="grid xl:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] gap-3">
        <Panel title="Key Performance Qualities" right={<span className="text-[11px] text-[#8A9AB5]">latest result · change since last</span>}>
          {!rows ? <div className="text-xs text-[#8A9AB5]">Loading…</div> : (
            <div className="flex flex-col gap-2">
              {QUALITIES.map((q, i) => {
                const v = qualityValues(q, rows);
                const lv = v ? level(q, v.now) : 0;
                const tone = lv >= 0.75 ? 'from-[#4ADE80] to-[#16A34A]' : lv >= 0.45 ? 'from-[#22D3EE] to-[#0891B2]' : 'from-[#F87171] to-[#DC2626]';
                const better = v && v.prev != null ? (q.lowerIsBetter ? v.now < v.prev : v.now > v.prev) : null;
                const diff = v && v.prev != null ? v.now - v.prev : null;
                return (
                  <div key={q.key} className="grid grid-cols-[150px_minmax(0,1fr)_92px_70px] items-center gap-3">
                    <div>
                      <div className="text-[13px] font-semibold text-white">{q.name}</div>
                      <div className="text-[10px] text-[#8A9AB5]">{q.unit}</div>
                    </div>
                    <div className="h-2.5 rounded-full bg-[#1C2A42] overflow-hidden">
                      {v && <div className={`h-full rounded-full bg-gradient-to-r ${tone} proven-bar relative overflow-hidden`} style={{ width: `${Math.round(lv * 100)}%`, animationDelay: `${i * 0.12}s` }}>
                        <span className="absolute inset-y-0 w-1/3 bg-gradient-to-r from-transparent via-white/40 to-transparent proven-art-sweep" style={{ animationDelay: `${1 + i * 0.3}s` }} />
                      </div>}
                    </div>
                    <div className={`text-right text-[15px] font-black ${v ? 'text-white' : 'text-[#4A5A76]'}`}>{v ? q.fmt(v.now) : 'not tested'}</div>
                    <div className={`text-right text-[11px] font-bold ${better == null ? 'text-[#4A5A76]' : better ? 'text-[#22C55E]' : 'text-[#EF4444]'}`}>
                      {diff == null ? '—' : `${better ? '▲' : '▼'} ${q.key === 'top' ? `${Math.abs(diff * 2.23694).toFixed(1)}` : Math.abs(diff).toFixed(2)}`}
                    </div>
                  </div>
                );
              })}
              <div className="text-[10px] text-[#8A9AB5] mt-1">Bar = where the result sits between developing and elite for PROVEN coaching standards. ▲ better · ▼ worse than the last test.</div>
            </div>
          )}
        </Panel>

        <Panel title="Progress · work done vs work to do" right={planned ? <span className="text-[12px] font-bold text-white">{done}/{planned} sessions</span> : null}>
          {!prog ? <div className="text-xs text-[#8A9AB5]">Loading…</div> : !weeks.length ? (
            <div className="text-[12px] text-[#8A9AB5]">No training plan yet. Progress shows here once the plan is set: each week's sessions done against the sessions still to do.</div>
          ) : (
            <div className="flex flex-col gap-3">
              <div className="flex items-end gap-2 h-36">
                {weeks.map((w, i) => (
                  <div key={w.week} className="flex-1 flex flex-col items-center gap-1 h-full justify-end" title={`Week ${w.week}: ${w.done} done, ${w.planned - w.done} to do`}>
                    <div className="w-full max-w-[44px] flex flex-col justify-end rounded-t-md overflow-hidden bg-[#1C2A42]" style={{ height: `${(w.planned / maxW) * 100}%` }}>
                      <div className="w-full bg-gradient-to-t from-[#16A34A] to-[#4ADE80] proven-grow" style={{ height: `${w.planned ? (w.done / w.planned) * 100 : 0}%`, animationDelay: `${i * 0.1}s` }} />
                    </div>
                    <div className="text-[10px] text-[#8A9AB5]">W{w.week}</div>
                  </div>
                ))}
              </div>
              <div className="h-2 rounded-full bg-[#1C2A42] overflow-hidden"><div className="h-full rounded-full bg-gradient-to-r from-[#FF8A2A] to-[#E8650A] proven-bar" style={{ width: `${planned ? (done / planned) * 100 : 0}%` }} /></div>
              <div className="flex gap-4 text-[11px] text-[#B8C4D8]">
                <span><span className="inline-block w-2.5 h-2.5 rounded-sm bg-[#22C55E] mr-1 align-middle" />done {done}</span>
                <span><span className="inline-block w-2.5 h-2.5 rounded-sm bg-[#1C2A42] mr-1 align-middle" />to do {planned - done}</span>
                {prog.program?.focus?.length ? <span className="text-[#8A9AB5]">focus: {prog.program.focus.join(', ')}</span> : null}
              </div>
            </div>
          )}
        </Panel>
      </div>
      <FindingsReview athleteId={athlete.id} isCoach={isCoach} onPrescribe={onPrescribe} />
      <BioChecklist athlete={athlete} isCoach={isCoach} onStartAssessment={onAssess} banner={false} />
    </div>
  );
}
