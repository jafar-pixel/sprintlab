// Athlete App · Progress, one place: new bests, a chart per exercise, and the journal of every
// workout, for lifts and sprints. The assessment and reassessment sit under them.
import { useEffect, useMemo, useState } from 'react';
import type { AthleteRow, Me } from '../api';
import { liftHistory, loadWorkouts, sprintHistory } from '../progressData';
import type { TrainingRecord } from '../trainingData';
import { ProgressTab } from '../WorkspaceTabs';

const OR = '#FF7A1A', BLUE = '#2D7BFF';
type Tab = 'lifts' | 'sprints';
interface Pt { date: string; value: number; label: string; best: boolean; was: number | null }
const dayOf = (s: string) => new Date(s).toLocaleDateString(undefined, { weekday: 'short' });
const mdOf = (s: string) => new Date(s).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

export function AthleteProgress({ me, athlete, onAssess }: { me: Me; athlete: AthleteRow; onAssess: (plan?: string[]) => void }) {
  const [ws, setWs] = useState<{ date: string; rec: TrainingRecord }[] | null>(null);
  const [tab, setTab] = useState<Tab>('lifts');
  const [pick, setPick] = useState<string | null>(null);
  const [choosing, setChoosing] = useState(false);
  useEffect(() => { let on = true; void loadWorkouts(athlete.id).then((r) => on && setWs(r)).catch(() => on && setWs([])); return () => { on = false; }; }, [athlete.id]);

  const series = useMemo(() => {
    const m = new Map<string, Pt[]>();
    if (!ws) return m;
    if (tab === 'lifts') for (const [k, l] of liftHistory(ws)) m.set(k, l.map((t) => ({ date: t.date, value: t.value, label: `${t.value} ${t.unit} × ${t.reps}`, best: t.best, was: t.was })));
    else for (const [k, l] of sprintHistory(ws)) m.set(k, l.map((t) => ({ date: t.date, value: t.value, label: `${t.value.toFixed(2)} s`, best: t.best, was: t.was })));
    return m;
  }, [ws, tab]);
  const names = [...series.keys()].sort((a, b) => series.get(b)!.length - series.get(a)!.length);
  const cur = pick && series.has(pick) ? pick : names[0] ?? null;
  const bests = [...series].flatMap(([k, l]) => l.filter((p) => p.best).map((p) => ({ k, p }))).sort((a, b) => b.p.date.localeCompare(a.p.date)).slice(0, 8);
  const journal = (ws ?? []).slice().reverse().slice(0, 20);

  return (
    <div className="mx-auto w-full max-w-[560px] min-w-0 flex flex-col pb-4">
      <h1 className="px-1 font-display text-[30px] font-extrabold tracking-[-0.01em] text-white">Progress</h1>
      <div className="mt-3.5 grid grid-cols-2 gap-1 p-1 rounded-2xl bg-[#0B1526]" role="tablist" aria-label="Progress type">
        {([['lifts', 'Lifts'], ['sprints', 'Sprints']] as const).map(([k, l]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => { setTab(k); setPick(null); }}
            className={`h-10 rounded-xl text-[14px] font-bold ${tab === k ? 'text-white' : 'text-[#8A9AB5]'}`} style={tab === k ? { background: BLUE } : undefined}>{l}</button>
        ))}
      </div>

      {ws === null ? <div className="mt-4 h-[300px] rounded-[22px] bg-[#0B1526] animate-pulse motion-reduce:animate-none" aria-label="Loading" />
        : !names.length ? (
          <div className="mt-4 rounded-[22px] border border-[#1C2A42] bg-[#0B1526] p-4 text-[14px] text-[#C9D4E5]">
            {tab === 'lifts' ? 'Your lifts show here after you log a weight in a workout.' : 'Your sprint times show here after a run is timed.'}
          </div>
        ) : (
          <>
            {bests.length > 0 && <>
              <div className="mt-4 px-1 text-[13px] font-bold text-[#8A9AB5]">New bests</div>
              <div className="mt-2 -mx-3 px-3 flex gap-2.5 overflow-x-auto snap-x pb-1">
                {bests.map(({ k, p }, i) => (
                  <button key={`${k}${p.date}`} type="button" onClick={() => setPick(k)} className="snap-start shrink-0 w-[150px] rounded-[18px] p-3 text-left border"
                    style={i === 0 ? { borderColor: OR, borderWidth: 1.5, background: 'linear-gradient(135deg,rgba(255,122,26,.22),rgba(255,122,26,.05))' } : { borderColor: '#1C2A42', background: '#0B1526' }}>
                    <div className="text-[12.5px] font-bold" style={{ color: i === 0 ? '#FF9A4A' : '#8A9AB5' }}>{dayOf(p.date)} {mdOf(p.date)}</div>
                    <div className="mt-0.5 text-[14px] font-bold text-white truncate">{k}</div>
                    <div className="mt-1 font-display text-[20px] font-extrabold text-white truncate">{p.label}</div>
                  </button>
                ))}
              </div>
            </>}

            {cur && <Chart name={cur} pts={series.get(cur)!} lowerBetter={tab === 'sprints'} onChange={() => setChoosing(true)} />}
            {choosing && (
              <div className="mt-2 rounded-[18px] border border-[#1C2A42] bg-[#0B1526] p-2 flex flex-col max-h-[260px] overflow-y-auto">
                {names.map((n) => <button key={n} type="button" onClick={() => { setPick(n); setChoosing(false); }} className={`text-left px-3 py-2.5 rounded-xl text-[14.5px] ${n === cur ? 'bg-[#2D7BFF]/20 text-white font-bold' : 'text-[#C9D4E5]'}`}>{n}<span className="text-[#8A9AB5]"> · {series.get(n)!.length}</span></button>)}
              </div>
            )}
          </>
        )}

      {!!journal.length && (
        <>
          <div className="mt-5 px-1 text-[13px] font-bold text-[#8A9AB5]">Journal</div>
          <div className="mt-1.5 px-1 flex flex-col">
            {journal.map(({ date, rec }, i) => {
              const clips = rec.sets.filter((s) => s.video).length;
              return (
                <div key={`${date}${i}`} className={`flex items-center gap-3 py-2.5 ${i < journal.length - 1 ? 'border-b border-[#132036]' : ''}`}>
                  <span className="w-[42px] text-center shrink-0"><span className="block text-[11px] font-bold text-[#8A9AB5] uppercase">{dayOf(date)}</span><span className="block font-display text-[18px] font-extrabold text-white">{new Date(date).getDate()}</span></span>
                  <span className="flex-1 min-w-0">
                    <span className="block text-[15px] font-bold text-white truncate">{rec.title.replace(/^\w{3} · /, '')}</span>
                    <span className="block text-[13px] text-[#8A9AB5] truncate">{rec.notes ? `“${rec.notes}”` : `${rec.sets.length} sets${rec.rpe ? ` · effort ${rec.rpe}` : ''}`}</span>
                  </span>
                  {clips > 0 && <span className="text-[12px] font-bold text-[#FF9A4A] shrink-0">{clips} {clips === 1 ? 'clip' : 'clips'}</span>}
                </div>
              );
            })}
          </div>
        </>
      )}

      <div className="mt-6 min-w-0 max-w-full overflow-x-hidden"><ProgressTab view={me} athlete={athlete} isCoach={false} onAssess={onAssess} /></div>
    </div>
  );
}

function Chart({ name, pts, lowerBetter, onChange }: { name: string; pts: Pt[]; lowerBetter: boolean; onChange: () => void }) {
  const p = pts.slice(-8), W = 330, H = 140, L = 30, T = 20, B = 110;
  const v = p.map((x) => x.value), lo = Math.min(...v), hi = Math.max(...v), span = hi - lo || 1;
  const xs = p.map((_, i) => (p.length === 1 ? (L + W) / 2 : L + (i * (W - L - 10)) / (p.length - 1)));
  // Up always means better: for times, faster plots higher.
  const ys = v.map((x) => (lowerBetter ? T + ((x - lo) / span) * (B - T) : B - ((x - lo) / span) * (B - T)));
  const fmt = (x: number) => (lowerBetter ? x.toFixed(2) : String(Math.round(x)));
  const top = lowerBetter ? lo : hi, bottom = lowerBetter ? hi : lo;
  return (
    <div className="mt-4 rounded-[22px] bg-[#0B1526] border border-[#1C2A42] px-3.5 pt-3.5 pb-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0"><div className="text-[15px] font-bold text-white truncate">{name}</div><div className="text-[12.5px] text-[#8A9AB5]">{lowerBetter ? 'Best time' : 'Top set'}, last {p.length} {p.length === 1 ? 'workout' : 'workouts'}</div></div>
        <button type="button" onClick={onChange} className="shrink-0 h-9 px-3 rounded-full border border-[#2A3A56] bg-[#111E33] text-[13px] font-semibold text-white">Change</button>
      </div>
      <svg width="100%" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${name}: ${p.map((x) => x.label).join(', ')}`} className="mt-1.5">
        {[T, (T + B) / 2, B].map((y) => <line key={y} x1={L} y1={y} x2={W} y2={y} stroke="#132036" />)}
        <text x="0" y={T + 4} fill="#8A9AB5" fontSize="11">{fmt(top)}</text>
        <text x="0" y={B + 4} fill="#8A9AB5" fontSize="11">{fmt(bottom)}</text>
        {p.length > 1 && <polyline points={xs.map((x, i) => `${x},${ys[i]}`).join(' ')} fill="none" stroke={BLUE} strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />}
        {xs.map((x, i) => <circle key={i} cx={x} cy={ys[i]} r={i === p.length - 1 ? 6 : 4} fill={i === p.length - 1 ? OR : BLUE} />)}
        <text x={xs[0]} y={H - 8} fill="#8A9AB5" fontSize="11" textAnchor={p.length === 1 ? 'middle' : 'start'}>{mdOf(p[0].date)}</text>
        {p.length > 1 && <text x={xs[xs.length - 1]} y={H - 8} fill="#8A9AB5" fontSize="11" textAnchor="end">{mdOf(p[p.length - 1].date)}</text>}
      </svg>
      <div className="text-[13px] text-[#C9D4E5]">Latest: <b className="text-white">{p[p.length - 1].label}</b></div>
    </div>
  );
}
