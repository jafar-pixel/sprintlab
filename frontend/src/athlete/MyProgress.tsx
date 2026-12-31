// Athlete App · Progress: every sprint time and lift from saved sets (best by day, PRs), then
// the assessment, reassessment and limiter progress below.
import { useEffect, useState } from 'react';
import type { AthleteRow, Me } from './api';
import { loadTracks } from './progressData';
import type { Track } from './progressData';
import { ProgressTab } from './WorkspaceTabs';

const COLOR = { time: '#FF7A1F', max: '#2D7BFF' } as const;
const KIND = { time: 'Speed', max: 'Strength' } as const;
type Filter = 'all' | 'time' | 'max';

function Spark({ t }: { t: Track }) {
  const w = 150, h = 54, v = t.points.map((p) => p.value);
  const lo = Math.min(...v), hi = Math.max(...v), span = hi - lo || 1;
  const xs = v.map((_, i) => (v.length === 1 ? w / 2 : (i * w) / (v.length - 1)));
  // Faster is better for times: plot so that up always means better.
  const ys = v.map((x) => 4 + ((t.kind === 'time' ? x - lo : hi - x) / span) * (h - 8));
  const d = xs.map((x, i) => `${i ? 'L' : 'M'}${x.toFixed(0)},${ys[i].toFixed(0)}`).join(' ');
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true" className="shrink-0">
      <path d={d} fill="none" stroke={COLOR[t.kind]} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={xs[xs.length - 1]} cy={ys[ys.length - 1]} r="4" fill={COLOR[t.kind]} />
    </svg>
  );
}

export function MyProgress({ me, athlete, onAssess }: { me: Me; athlete: AthleteRow; onAssess: (plan?: string[]) => void }) {
  const [tracks, setTracks] = useState<Track[] | null>(null);
  const [f, setF] = useState<Filter>('all');
  useEffect(() => { let on = true; void loadTracks(athlete.id).then((t) => on && setTracks(t)).catch(() => on && setTracks([])); return () => { on = false; }; }, [athlete.id]);
  const shown = (tracks ?? []).filter((t) => f === 'all' || t.kind === f);
  return (
    <div className="mx-auto w-full max-w-[640px] min-w-0 flex flex-col gap-3">
      <div className="grid grid-cols-3 gap-1 rounded-xl border border-[#2D7BFF]/30 bg-[#050d1f] p-1" role="tablist">
        {([['all', 'All'], ['time', 'Speed'], ['max', 'Strength']] as const).map(([k, l]) => (
          <button key={k} type="button" role="tab" aria-selected={f === k} onClick={() => setF(k)}
            className={`h-9 rounded-lg text-[13px] font-semibold ${f === k ? 'bg-[#13214a] text-white shadow-[inset_0_0_0_1px_#2D7BFF]' : 'text-[#9db0d8]'}`}>{l}</button>
        ))}
      </div>
      {tracks === null ? <div className="text-[13px] text-[#8ea3cf]">Loading…</div>
        : !shown.length ? <div className="rounded-[14px] border border-[#2D7BFF]/30 bg-[#0a1534] px-3 py-3 text-[13.5px] text-[#c9d6e8]">Your times and lifts show here after you log them in a workout: a sprint time, or a load with 10 reps or fewer.</div>
        : shown.map((t) => {
          const better = t.change == null ? null : t.kind === 'time' ? t.change < 0 : t.change > 0;
          return (
            <div key={`${t.name}|${t.kind}`} className="grid grid-cols-[1fr_auto] items-center gap-2 rounded-2xl border border-[#2D7BFF]/30 bg-[#0a1534] p-3">
              <div className="min-w-0">
                <div className="flex gap-1.5">
                  <span className="rounded-full border px-2 py-0.5 text-[10.5px] font-bold" style={{ color: COLOR[t.kind], borderColor: `${COLOR[t.kind]}66`, background: `${COLOR[t.kind]}22` }}>{KIND[t.kind]}</span>
                  {t.pr && <span className="rounded-full border border-[#FFC233]/60 bg-[#FFC233]/15 px-2 py-0.5 text-[10.5px] font-bold text-[#FFC233]">PR</span>}
                </div>
                <div className="mt-1.5 text-[14px] font-bold text-white truncate">{t.name}{t.kind === 'max' ? ' · est. max' : ''}</div>
                <div className="font-metric text-[22px] font-extrabold text-white">{t.kind === 'time' ? t.last.toFixed(2) : t.last}<span className="text-[12px] font-semibold text-[#9db0d8]"> {t.unit}</span></div>
                {t.change != null && <div className={`text-[11.5px] font-bold ${better ? 'text-[#3DDC97]' : 'text-[#9db0d8]'}`}>{t.change > 0 ? '+' : ''}{t.kind === 'time' ? t.change.toFixed(2) : t.change} {t.unit} since {new Date(t.points[0].date + 'T00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</div>}
              </div>
              <Spark t={t} />
            </div>
          );
        })}
      <div className="min-w-0 max-w-full overflow-x-hidden"><ProgressTab view={me} athlete={athlete} isCoach={false} onAssess={onAssess} /></div>
    </div>
  );
}
