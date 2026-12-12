import { FAULTS } from '../proven/faults';
import { bestOnly } from '../proven/cloud';
// Prescribe: confirmed findings → Fix (limiters) and the athlete's strengths → Exploit,
// then "Create Training Plan": a 4-week block (Foundation → Develop → Integrate → Validate)
// with progressions, a training load per week, and a reassessment at the end.
import { useEffect, useMemo, useState } from 'react';
import { sb } from '../proven/cloud';
import { loadFindings } from '../proven/decisions';
import type { ReviewFinding } from '../proven/decisions';
import { activeProgram, saveProgram } from './profile';
import { QUALITIES, qualityValues } from './Overview';
import type { PlanWeek, Program } from './training';
import { Panel, Tag } from './ui';
import { DrillLink } from './DrillCard';

export interface Rx { name: string; dose: string; why: string; fault?: string }
interface Guide { fault_keys: string[]; doses: Record<string, string> | null; exercise_library: { name: string; category: string | null } | null; status: string }

/** Strength → drills that keep it and use it. */
const EXPLOIT: Record<string, Rx[]> = {
  accel: [{ name: 'Sled sprints (light)', dose: '4 × 15 yd', why: 'keep the strong start' }, { name: 'Block / 3-point starts', dose: '4 × 10 yd', why: 'use it from a game stance' }],
  top: [{ name: 'Flying 20s', dose: '3 × 20 yd fly', why: 'keep top speed sharp' }, { name: 'Wicket runs', dose: '3 × 30 yd', why: 'hold mechanics at max speed' }],
  cod: [{ name: '5-10-5 reps', dose: '4 × each way', why: 'keep cutting fast' }],
  decel: [{ name: 'Accel-to-stop', dose: '4 × 10 yd + stop', why: 'keep braking control' }],
  rsi: [{ name: 'Pogo hops', dose: '3 × 15', why: 'keep stiff, quick contacts' }, { name: 'Hurdle hops', dose: '3 × 5', why: 'use reactive strength' }],
};
/** Plan with no assessment yet: general speed and power. Order fills Acceleration, Speed, Power days in turn. */
export const GENERAL: Rx[] = [
  { name: 'Wall Drill (Knee Drive)', dose: '3 × 8 each', why: 'acceleration posture' },
  { name: 'A-Skip', dose: '3 × 20 m', why: 'rhythm and front-side mechanics' },
  { name: 'Pogo Hops', dose: '3 × 15', why: 'quick, stiff ground contacts' },
  { name: 'Light Sled Sprint (≤10% speed loss)', dose: '4 × 15 m', why: 'push the ground back' },
  { name: 'Flying 10', dose: '3 × 1', why: 'top speed' },
  { name: 'Broad Jump (Stick)', dose: '3 × 4', why: 'horizontal power' },
  { name: 'Split Squat', dose: '3 × 8 each', why: 'single-leg strength' },
  { name: 'Nordic / Eccentric Hamstring', dose: '2 × 4', why: 'hamstring strength at speed' },
  { name: 'Single-Leg Hip Thrust', dose: '3 × 8 each', why: 'hip extension' },
];
const PHASES = ['Foundation', 'Develop', 'Integrate', 'Validate'];

/** Sets in a dose ("4 × 15 yd" → 4). */
export const setsOf = (dose?: string) => { const m = dose?.match(/(\d+)\s*[×x]/); return m ? Number(m[1]) : 2; };
/** Same drill, harder each week; week 4 backs off before the retest. */
export function progress(dose: string, week: number): string {
  const s = setsOf(dose);
  const n = week === 1 ? s : week === 2 ? s + 1 : week === 3 ? s + 2 : Math.max(2, s - 1);
  return /\d+\s*[×x]/.test(dose) ? dose.replace(/\d+(\s*[×x])/, `${n}$1`) : dose;
}

/** 4-week plan from the fix and exploit lists. Training load = total sets (relative). */
export function buildPlan(fix: Rx[], exploit: Rx[]): PlanWeek[] {
  const days = ['monday', 'wednesday', 'friday'];
  return PHASES.map((theme, wi) => {
    const week = wi + 1;
    const sessions = days.map((day, di) => {
      const isRetest = week === 4 && di === 2;
      if (isRetest) return { key: `w${week}s${di + 1}`, day, kind: 'assessment', title: 'Reassess · retest the limiters', blocks: [{ name: 'Warm-up + retest the tests from the assessment', note: 'validate the improvement' }] };
      const fixHere = fix.filter((_, i) => i % days.length === di || fix.length <= 2);
      const blocks = [
        { name: 'Dynamic warm-up + sprint drills', dose: '12 min' },
        ...fixHere.slice(0, 3).map((r) => ({ name: r.name, dose: progress(r.dose, week), note: r.fault ? `Fix: ${r.why}` : r.why })),
        ...(exploit[di % Math.max(1, exploit.length)] ? [{ name: exploit[di % exploit.length].name, dose: progress(exploit[di % exploit.length].dose, week), note: `Exploit: ${exploit[di % exploit.length].why}` }] : []),
      ];
      // Week-3 checkpoint (METHODOLOGY): film one rep of each fix drill at the end of the week's last session; adjust week 4.
      if (week === 3 && di === days.length - 1 && fix.length) blocks.push({ name: 'Week-3 checkpoint · film one rep of each fix drill', dose: '1 clip each', note: 'Compare with the assessment clip; keep, progress or change the drill for week 4' });
      return { key: `w${week}s${di + 1}`, day, kind: 'training', title: `${theme} · ${['Acceleration', 'Speed', 'Power'][di]}`, blocks };
    });
    return { week, theme: `${theme}${week === 4 ? ' (lighter week + retest)' : ''}`, sessions };
  });
}
export const loadOf = (w: PlanWeek) => w.sessions.reduce((n, s) => n + s.blocks.reduce((m, b) => m + (b.dose && /[×x]/.test(b.dose) ? setsOf(b.dose) : 0), 0), 0);

export function Prescribe({ athleteId, onPlan }: { athleteId: string; onPlan: () => void }) {
  const [findings, setFindings] = useState<ReviewFinding[] | null>(null);
  const [guides, setGuides] = useState<Guide[]>([]);
  const [rows, setRows] = useState<{ exercise_key: string; metric: string; value: number; measured_at: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    void loadFindings(athleteId, 3).then((f) => setFindings(f.filter((x) => x.decision === 'confirmed'))).catch((e) => setMsg((e as Error).message));
    if (!sb) return;
    void sb.from('proven_drill_guides').select('fault_keys, doses, status, exercise_library(name, category)').neq('status', 'retired').limit(200).then(({ data }) => setGuides((data ?? []) as never));
    void sb.from('proven_measurements').select('exercise_key, metric, value, measured_at, attempt:proven_assessment_attempts(is_best)').eq('athlete_id', athleteId).order('measured_at', { ascending: false }).limit(2000).then(({ data }) => setRows(bestOnly(data) as never));
  }, [athleteId]);

  const fix: (ReviewFinding & { rx: Rx[] })[] = useMemo(() => (findings ?? []).map((f) => {
    // Screen findings have no drill of their own: use the drills for faults in the same limiter bucket.
    const keys = FAULTS[f.fault] ? [f.fault] : Object.entries(FAULTS).filter(([, v]) => v.limiter === f.limiter).map(([k]) => k);
    const g = guides.filter((x) => x.fault_keys?.some((k) => keys.includes(k)) && x.exercise_library?.name).sort((a, b) => (a.status === 'coach_approved' ? 0 : 1) - (b.status === 'coach_approved' ? 0 : 1));
    const rx = g.slice(0, 3).map((x) => ({ name: x.exercise_library!.name, dose: x.doses?.S2 ?? x.doses?.S3 ?? '3 × 5', why: f.causes.find((c) => c.key === f.cause)?.label ?? f.name, fault: f.fault }));
    return { ...f, rx };
  }), [findings, guides]);
  const strengths = useMemo(() => QUALITIES.map((q) => ({ q, v: qualityValues(q, rows) })).filter(({ q, v }) => v && (v.now - q.range[0]) / (q.range[1] - q.range[0]) >= 0.7), [rows]);

  const create = async () => {
    const fixRx = fix.flatMap((f) => f.rx);
    const exploitRx = strengths.flatMap(({ q }) => EXPLOIT[q.key] ?? []);
    const general = !fixRx.length && !exploitRx.length;
    const cur: Program | null = await activeProgram(athleteId);
    if (cur && !confirm('Replace the athlete’s current plan with this 4-week block?')) return;
    setBusy(true); setMsg(null);
    try {
      await saveProgram({ id: cur?.id, athlete_id: athleteId, start_date: new Date().toISOString().slice(0, 10), weeks: 4,
        focus: general ? ['General speed & power'] : [...fix.map((f) => f.name.split(',')[0]), ...strengths.map(({ q }) => q.name)].slice(0, 4),
        plan: { weeks: general ? buildPlan(GENERAL, []) : buildPlan(fixRx, exploitRx) } });
      onPlan();
    } catch (e) { setMsg((e as Error).message); } finally { setBusy(false); }
  };

  if (!findings) return <div className="text-sm text-[#8A9AB5]">Loading…</div>;
  return (
    <div className="flex flex-col gap-3">
      <div className="grid lg:grid-cols-2 gap-3">
        <Panel title={<span className="text-[#FF9A4A]">🔧 Fix (Limiters)</span>}>
          {!fix.length ? <div className="text-[12px] text-[#8A9AB5]">No confirmed limiters yet — confirm findings on the Overview first.</div> : fix.map((f) => (
            <div key={f.id} className="mb-3 last:mb-0">
              <div className="flex items-center gap-2"><Tag tone="red">!</Tag><span className="text-[14px] font-bold text-white">{f.name}</span><span className="text-[11px] text-[#8A9AB5]">Impact {f.impact}</span></div>
              <ul className="mt-1 ml-1 text-[12px] text-[#B8C4D8] list-disc list-inside">
                <li>Goal: fix {f.causes.find((c) => c.key === f.cause)?.label.toLowerCase() ?? f.name.toLowerCase()}</li>
                <li>Drills: {f.rx.length ? f.rx.map((r, k) => <span key={r.name}>{k > 0 && ', '}<DrillLink name={r.name} /> ({r.dose})</span>) : 'none in the library yet — add one in the plan'}</li>
              </ul>
            </div>
          ))}
        </Panel>
        <Panel title={<span className="text-[#4ADE80]">◎ Exploit (Strengths)</span>}>
          {!strengths.length ? <div className="text-[12px] text-[#8A9AB5]">No standout strength measured yet.</div> : strengths.map(({ q, v }) => (
            <div key={q.key} className="mb-3 last:mb-0">
              <div className="flex items-center gap-2"><Tag tone="green">✓</Tag><span className="text-[14px] font-bold text-white">{q.name}</span><span className="text-[11px] text-[#8A9AB5]">{q.fmt(v!.now)}</span></div>
              <ul className="mt-1 ml-1 text-[12px] text-[#B8C4D8] list-disc list-inside">
                {(EXPLOIT[q.key] ?? []).map((r) => <li key={r.name}>{r.name} ({r.dose}) — {r.why}</li>)}
              </ul>
            </div>
          ))}
        </Panel>
      </div>
      {!fix.length && !strengths.length && <div className="text-center text-[12px] text-[#B8C4D8]">No assessment yet: this builds a general speed and power plan (wall drills, A-skips, sled, flying sprints, pogos, jumps, single-leg strength). Rebuild it after the assessment to target the athlete's limiters.</div>}
      {msg && <div className="text-xs text-orange-400">{msg}</div>}
      <div className="flex justify-center">
        <button type="button" disabled={busy} onClick={() => void create()} className="h-12 px-8 rounded-lg bg-[#FF7A1A] text-black text-[16px] font-black shadow-[0_0_22px_#FF7A1A66] disabled:opacity-50">{busy ? 'Building…' : 'Create Training Plan →'}</button>
      </div>
      <div className="text-center text-[11px] text-[#8A9AB5]">4 weeks: Foundation → Develop → Integrate → Validate. Drills get harder each week; week 4 is lighter and ends with the retest. You can edit everything on the Plan tab.</div>
    </div>
  );
}

/** Week blocks + training-load chart, above the plan editor. */
export function PlanBlocks({ athleteId, refresh = 0 }: { athleteId: string; refresh?: number }) {
  const [p, setP] = useState<Program | null | undefined>(undefined);
  useEffect(() => { void activeProgram(athleteId).then(setP); }, [athleteId, refresh]);
  if (!p?.plan.weeks?.length) return null;
  const weeks = [...p.plan.weeks].sort((a, b) => a.week - b.week);
  const loads = weeks.map(loadOf), max = Math.max(1, ...loads);
  return (
    <Panel title={`Training Plan${p.focus?.length ? ` – ${p.focus[0]} Focus` : ''} (${weeks.length} Weeks)`} right={<span className="text-[11px] text-[#8A9AB5]">from {p.start_date}</span>}>
      <div className="grid grid-cols-[minmax(0,1fr)_180px] gap-4">
        <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${Math.min(weeks.length, 4)}, minmax(0,1fr))` }}>
          {weeks.slice(0, 8).map((w, i) => (
            <div key={w.week} className={`rounded-lg border px-2 py-1.5 ${i === 0 ? 'border-[#FF7A1A] bg-[#FF7A1A]/10' : 'border-[#1C2A42] bg-[#0A1424]'}`}>
              <div className="text-[12px] font-black text-white">Week {w.week}</div>
              <div className="text-[10px] text-[#8A9AB5] truncate">{w.theme || '—'}</div>
              <div className="text-[10px] text-[#B8C4D8] mt-1">{w.sessions.length} sessions</div>
            </div>
          ))}
        </div>
        <div>
          <div className="text-[11px] font-bold text-white mb-1">Training Load</div>
          <div className="flex items-end gap-2 h-20">
            {loads.map((l, i) => (
              <div key={i} className="flex-1 flex flex-col items-center gap-0.5 h-full justify-end" title={`Week ${weeks[i].week}: ${l} sets`}>
                <div className="w-full rounded-t bg-gradient-to-t from-[#0891B2] to-[#22D3EE] proven-grow" style={{ height: `${(l / max) * 100}%`, animationDelay: `${i * 0.1}s` }} />
                <span className="text-[9px] text-[#8A9AB5]">W{weeks[i].week}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </Panel>
  );
}
