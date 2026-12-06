import { bestOnly } from '../proven/cloud';
// Reassess: baseline (first test) vs current (latest) for every quality and every test
// with a confirmed limiter, the trend across sessions, and "Improvement validated" when the
// number got meaningfully better and the limiter no longer shows up.
import { useEffect, useMemo, useState } from 'react';
import { sb } from '../proven/cloud';
import { loadFindings } from '../proven/decisions';
import type { ReviewFinding } from '../proven/decisions';
import { QUALITIES } from './Overview';
import type { Quality } from './Overview';
import { Panel, Tag } from './ui';

type Row = { exercise_key: string; metric: string; value: number; measured_at: string };
export interface Trend { q: Quality; points: { at: string; value: number }[]; base: number; now: number; changePct: number; better: boolean; validated: boolean }

/** One point per day for a quality (first source with data), oldest first. */
export function trendOf(q: Quality, rows: Row[]): Trend | null {
  for (const s of q.sources) {
    const byDay = new Map<string, number>();
    rows.filter((r) => r.exercise_key === s.test && r.metric === s.metric && Number.isFinite(Number(r.value)))
      .sort((a, b) => a.measured_at.localeCompare(b.measured_at))
      .forEach((r) => byDay.set(r.measured_at.slice(0, 10), Number(r.value)));
    const points = [...byDay].map(([at, value]) => ({ at, value }));
    if (points.length < 1) continue;
    const base = points[0].value, now = points[points.length - 1].value;
    const changePct = base ? (100 * (now - base)) / base : 0;
    const better = q.lowerIsBetter ? now < base : now > base;
    return { q, points, base, now, changePct, better, validated: points.length > 1 && better && Math.abs(changePct) >= 2 };
  }
  return null;
}
/** Which quality a fault is measured by. */
const FAULT_QUALITY: Record<string, string> = { popping_up: 'accel', long_contact: 'rsi', overstride: 'top', low_knee_drive: 'top', trunk_control: 'top', backside_recovery: 'top', left_right: 'cod', arm_swing: 'top', rhythm_break: 'accel' };

export function Reassess({ athleteId, onUpdatePlan }: { athleteId: string; onUpdatePlan?: () => void }) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [finds, setFinds] = useState<ReviewFinding[]>([]);
  useEffect(() => {
    if (!sb) return;
    void sb.from('proven_measurements').select('exercise_key, metric, value, measured_at, attempt:proven_assessment_attempts(is_best)').eq('athlete_id', athleteId).order('measured_at').limit(4000).then(({ data }) => setRows(bestOnly(data) as Row[]));
    void loadFindings(athleteId, 6).then(setFinds).catch(() => setFinds([]));
  }, [athleteId]);
  const trends = useMemo(() => (rows ? QUALITIES.map((q) => trendOf(q, rows)).filter(Boolean) as Trend[] : []), [rows]);
  const [sel, setSel] = useState<string | null>(null);
  if (!rows) return <div className="text-sm text-[#8A9AB5]">Loading…</div>;
  if (!trends.length) return <Panel title="Reassess"><div className="text-[12px] text-[#8A9AB5]">No test results yet. Reassessment compares the first test with the latest one.</div></Panel>;
  const latestSession = finds.map((f) => f.sessionDate).sort().pop();
  const limiterQualities = new Set(finds.filter((f) => f.decision === 'confirmed').map((f) => FAULT_QUALITY[f.fault]).filter(Boolean));
  const stillHit = new Set(finds.filter((f) => f.sessionDate === latestSession).map((f) => FAULT_QUALITY[f.fault]));
  const focus = trends.find((t) => t.q.key === sel) ?? trends.find((t) => limiterQualities.has(t.q.key)) ?? trends[0];
  const okFocus = focus.validated && !stillHit.has(focus.q.key);
  const pts = focus.points, lo = Math.min(...pts.map((p) => p.value)), hi = Math.max(...pts.map((p) => p.value));
  const y = (v: number) => (hi === lo ? 50 : 10 + 80 * (focus.q.lowerIsBetter ? (v - lo) / (hi - lo) : (hi - v) / (hi - lo)));
  const x = (i: number) => (pts.length === 1 ? 50 : 6 + (88 * i) / (pts.length - 1));

  return (
    <div className="grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-3">
      <Panel title="Key Results · baseline vs current">
        <div className="grid grid-cols-[minmax(0,1.4fr)_70px_70px_80px] gap-y-1.5 text-[12px] items-center">
          <span className="text-[10px] text-[#8A9AB5]">Quality</span><span className="text-[10px] text-[#8A9AB5] text-right">Baseline</span><span className="text-[10px] text-[#8A9AB5] text-right">Current</span><span className="text-[10px] text-[#8A9AB5] text-right">Change</span>
          {trends.map((t) => (
            <button key={t.q.key} type="button" onClick={() => setSel(t.q.key)} className={`contents text-left ${t.q.key === focus.q.key ? 'font-bold' : ''}`}>
              <span className={`flex items-center gap-1.5 ${t.q.key === focus.q.key ? 'text-[#FF9A4A]' : 'text-white'}`}>{t.q.name}{limiterQualities.has(t.q.key) && <Tag tone="red">limiter</Tag>}</span>
              <span className="text-right text-[#B8C4D8]">{t.q.fmt(t.base)}</span>
              <span className="text-right text-white">{t.q.fmt(t.now)}</span>
              <span className={`text-right font-bold ${t.points.length < 2 ? 'text-[#4A5A76]' : t.better ? 'text-[#22C55E]' : 'text-[#EF4444]'}`}>{t.points.length < 2 ? 'one test' : `${t.changePct > 0 ? '+' : ''}${t.changePct.toFixed(1)}%`}</span>
            </button>
          ))}
        </div>
      </Panel>
      <Panel title={`Progress – ${focus.q.name}`} right={<span className="text-[11px] text-[#8A9AB5]">{pts.length} test{pts.length === 1 ? '' : 's'}</span>}>
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="w-full h-40">
          <defs><linearGradient id="rf" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#22D3EE" stopOpacity="0.35" /><stop offset="1" stopColor="#22D3EE" stopOpacity="0" /></linearGradient></defs>
          {pts.length > 1 && <path d={`M${x(0)},100 ${pts.map((p, i) => `L${x(i)},${y(p.value)}`).join(' ')} L${x(pts.length - 1)},100 Z`} fill="url(#rf)" />}
          {pts.length > 1 && <polyline points={pts.map((p, i) => `${x(i)},${y(p.value)}`).join(' ')} fill="none" stroke="#22D3EE" strokeWidth="1.2" vectorEffect="non-scaling-stroke" className="proven-draw" />}
          {pts.map((p, i) => <circle key={i} cx={x(i)} cy={y(p.value)} r="1.6" fill={i === pts.length - 1 ? (focus.better ? '#22C55E' : '#EF4444') : '#22D3EE'} />)}
        </svg>
        <div className="flex justify-between text-[10px] text-[#8A9AB5]">{pts.map((p, i) => <span key={i}>{i === 0 ? 'Baseline' : i === pts.length - 1 ? 'Current' : p.at.slice(5)}</span>)}</div>
        <div className={`mt-3 rounded-xl px-3 py-2.5 flex items-center gap-3 ${okFocus ? 'bg-[#22C55E]/15 border border-[#22C55E]' : 'bg-[#111E33] border border-[#1C2A42]'}`}>
          <span className={`w-8 h-8 rounded-full grid place-items-center text-[16px] font-black ${okFocus ? 'bg-[#22C55E] text-black' : 'bg-[#1C2A42] text-[#8A9AB5]'}`}>{okFocus ? '✓' : '…'}</span>
          <div className="flex-1">
            <div className={`text-[14px] font-black ${okFocus ? 'text-[#4ADE80]' : 'text-white'}`}>{okFocus ? 'Improvement Validated' : pts.length < 2 ? 'Retest to validate' : focus.better ? 'Improving — not validated yet' : 'Not improved yet'}</div>
            <div className="text-[11px] text-[#B8C4D8]">{focus.q.fmt(focus.base)} → {focus.q.fmt(focus.now)}{pts.length > 1 ? ` (${focus.changePct > 0 ? '+' : ''}${focus.changePct.toFixed(1)}%)` : ''}{stillHit.has(focus.q.key) ? ' · limiter still found in the latest test' : ''}</div>
          </div>
          {onUpdatePlan && <button type="button" onClick={onUpdatePlan} className="h-10 px-4 rounded-lg bg-[#FF7A1A] text-black text-[13px] font-bold">Update Plan →</button>}
        </div>
      </Panel>
    </div>
  );
}
