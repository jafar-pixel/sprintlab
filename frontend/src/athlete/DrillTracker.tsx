// The drill card's tracker: this athlete's sets, counts, sensor data and clips for one drill,
// session by session.
import { useEffect, useState } from 'react';
import { Video as VideoIcon } from 'lucide-react';
import { drillHistory } from './trainingData';
import type { DrillHistory } from './trainingData';
import { Clip, fmtDate } from './ui';
import { sb } from '../proven/cloud';

const PANEL = 'rounded-2xl border border-[#2D7BFF]/35 bg-[#030a14]/80';
const u = (unit: string) => (unit === 's' ? 's' : unit === 'm' ? 'm' : '');

export function DrillTracker({ athleteId, drill }: { athleteId: string; drill: string }) {
  const [h, setH] = useState<DrillHistory | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => { let on = true; void drillHistory(athleteId, drill).then((x) => on && setH(x)).catch(() => on && setH({ days: [], clips: [] })); return () => { on = false; }; }, [athleteId, drill]);
  if (!h) return null;
  const days = h.days, sets = days.reduce((n, d) => n + d.sets.length, 0);
  const trend = [...days].reverse().slice(-12);
  const max = Math.max(1, ...trend.map((d) => d.best ?? 0));
  const best = days.length ? Math.max(...days.map((d) => d.best ?? 0)) : null;
  // Sprints: the best run time (lower is better) is what counts, not metres.
  const times = days.map((d) => d.bestTime).filter((x): x is number => typeof x === 'number');
  const bestTime = times.length ? Math.min(...times) : null;
  const timed = bestTime != null;
  const clip = h.clips.find((c) => c.id === open);

  return (
    <section className={`${PANEL} p-3 sm:p-4 flex flex-col gap-3`}>
      <div className="flex items-baseline gap-2"><span className="text-[18px] font-black italic uppercase">My tracking</span><span className="text-[12px] text-[#8fa6c0]">every set, count and clip of this drill</span></div>
      {!days.length && !h.clips.length ? <div className="text-[13px] text-[#c9d6e8]">Nothing logged for this drill yet. Do it in a training session and every set is tracked here.</div> : (
        <>
          <div className="grid grid-cols-4 gap-2">
            {[['Sessions', days.length], [timed ? 'Runs' : 'Sets', sets], timed ? ['Best time', `${bestTime!.toFixed(2)} s`] : ['Best set', best != null ? `${best}${u(days[0]?.unit ?? '')}` : '–'], ['Clips', h.clips.length]].map(([k, v]) => (
              <div key={k} className="rounded-xl border border-[#8fa6c0]/30 bg-[#02060c] px-2 py-2 text-center"><div className="text-[20px] font-black tabular-nums">{v}</div><div className="text-[11px] text-[#8fa6c0]">{k}</div></div>
            ))}
          </div>
          {trend.length > 1 && (
            <div className="flex items-end gap-1 h-16" title={timed ? 'Best time per session (taller is faster)' : 'Best set per session'}>
              {trend.map((d, i) => <div key={i} className="flex-1 rounded-t bg-gradient-to-t from-[#FF7A1A]/60 to-[#FF7A1A]" style={{ height: `${Math.max(6, timed ? (d.bestTime ? 100 * (bestTime! / d.bestTime) : 0) : (100 * (d.best ?? 0)) / max)}%` }} />)}
            </div>
          )}
          <div className="flex flex-col gap-1.5">
            {days.slice(0, 8).map((d, i) => (
              <div key={i} className="rounded-xl border border-[#8fa6c0]/25 bg-[#02060c] px-3 py-2 text-[13px]">
                <div className="flex items-baseline gap-2"><span className="font-bold">{fmtDate(d.date.slice(0, 10))}</span><span className="text-[11px] text-[#8fa6c0] truncate">{d.title}</span></div>
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {d.sets.map((s, k) => (
                    <span key={k} className="rounded-md border border-[#8fa6c0]/30 px-2 py-0.5 text-[12px] tabular-nums">
                      {s.unit === 'm' ? (s.time_s ? `${s.time_s.toFixed(2)} s` : `run ${s.set}`) : <>{s.done ?? '–'}{u(s.unit)}{s.target ? <span className="text-[#8fa6c0]">/{s.target}</span> : null}</>}{s.load ? <span className="text-[#8fa6c0]"> · {s.load}</span> : null}
                      {s.video?.reps != null && <span className="text-[#2BFF88]"> · vid {s.video.reps}</span>}
                      {s.sensor && <span className="text-[#22D3EE]"> · {s.sensor.reps ? `sen ${s.sensor.reps}` : ''}{s.sensor.hr_peak ? ` HR ${s.sensor.hr_peak}` : ''}</span>}
                      {s.video?.id && <button type="button" onClick={() => setOpen(s.video!.id)} className="ml-1 text-[#FF9A4A]"><VideoIcon className="inline w-3.5 h-3.5 -mt-0.5" /></button>}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
          {h.clips.length > 0 && (
            <div className="flex gap-2 overflow-x-auto pb-1">
              {h.clips.slice(0, 20).map((c) => (
                <button key={c.id} type="button" onClick={() => setOpen(c.id)} className={`shrink-0 rounded-lg border px-2.5 py-1.5 text-[12px] ${open === c.id ? 'border-[#FF7A1A] text-white' : 'border-[#8fa6c0]/35 text-[#c9d6e8]'}`}>
                  <VideoIcon className="inline w-3.5 h-3.5 -mt-0.5 mr-1" />{c.recorded_on ?? c.created_at.slice(0, 10)}{c.title ? ` · ${c.title.replace(`${drill} · `, '')}` : ''}
                </button>
              ))}
            </div>
          )}
          {clip && <div className="rounded-xl overflow-hidden bg-black"><Clip path={clip.storage_path} className="w-full max-h-[60vh]" /></div>}
        </>
      )}
    </section>
  );
}

type Measure = { metric: string; label: string; unit: string; source: string; better: 'up' | 'down' | 'even' };
type Guide = { measures: Measure[]; working_when: string | null; progress_when: string | null; fault_keys: string[] | null };

/** How this drill is measured: the numbers that show it's working, from the coach's drill guide. */
export function DrillMeasure({ drill }: { drill: string }) {
  const [g, setG] = useState<Guide | null>(null);
  useEffect(() => {
    let on = true;
    if (!sb) return;
    void sb.from('proven_drill_guides').select('measures, working_when, progress_when, fault_keys, exercise_library!inner(name)').ilike('exercise_library.name', drill).neq('status', 'retired').limit(1)
      .then(({ data }) => { if (on) setG(((data ?? [])[0] as unknown as Guide) ?? null); });
    return () => { on = false; };
  }, [drill]);
  if (!g?.measures?.length) return null;
  const arrow = (b: Measure['better']) => (b === 'up' ? '↑' : b === 'down' ? '↓' : '=');
  return (
    <section className={`${PANEL} p-3 sm:p-4 flex flex-col gap-2`}>
      <div className="flex items-baseline gap-2"><span className="text-[18px] font-black italic uppercase">How it's measured</span>{g.fault_keys?.length ? <span className="text-[12px] text-[#8fa6c0]">works on: {g.fault_keys.map((f) => FAULT_WORDS[f] ?? f).join(' · ')}</span> : null}</div>
      <div className="flex flex-wrap gap-1.5">
        {g.measures.map((m) => (
          <span key={m.metric} className="rounded-lg border border-[#22D3EE]/40 bg-[#02060c] px-2.5 py-1 text-[13px]">
            <span className={m.better === 'down' ? 'text-[#2BFF88]' : 'text-[#FF9A4A]'}>{arrow(m.better)}</span> {m.label}{m.unit ? ` (${m.unit})` : ''}
            <span className="ml-1 text-[11px] text-[#8fa6c0]">{m.source}</span>
          </span>
        ))}
      </div>
      {g.working_when && <div className="text-[13px] text-[#c9d6e8]"><b className="text-white">Working when:</b> {g.working_when}</div>}
      {g.progress_when && <div className="text-[13px] text-[#c9d6e8]"><b className="text-white">Move up when:</b> {g.progress_when}</div>}
    </section>
  );
}
const FAULT_WORDS: Record<string, string> = {
  popping_up: 'acceleration power', long_contact: 'ground contact / stiffness', overstride: 'overstriding', trunk_control: 'trunk control',
  low_knee_drive: 'knee drive', left_right: 'left–right balance', backside_recovery: 'back-side mechanics', arm_swing: 'arm swing', rhythm_break: 'rhythm',
};
