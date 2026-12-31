// Athlete App · Training: the program (peak date, where you are in it), the calendar, the
// latest change to the plan, then this week's days with today's workout to start.
import { lazy, Suspense, useEffect, useState } from 'react';
import { CalendarDays, ChevronRight } from 'lucide-react';
import type { AthleteRow, Me } from '../api';
import type { Program } from '../training';
import { activeProgram } from '../profile';
import { useGuides } from '../lab/useGuides';
import { metaOf } from './program';
import { Calendar, WeekBar } from './Calendar';
const MyWeek = lazy(() => import('./MyWeek').then((m) => ({ default: m.MyWeek })));

const LBL = 'font-label text-[10px] tracking-[.08em] text-[#8ea3cf] uppercase';
const fmt = (s: string) => new Date(s + 'T00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
const WHO = { athlete: 'You', coach: 'Coach Jafar', ai: 'Your plan' } as const;

export function TrainingHome({ me, athlete }: { me: Me; athlete: AthleteRow }) {
  const [prog, setProg] = useState<Program | null>(null);
  const [cal, setCal] = useState(false);
  const [key, setKey] = useState(0);
  const guides = useGuides();
  useEffect(() => { let on = true; void activeProgram(athlete.id, { publishedOnly: true }).then((p) => on && setProg(p)).catch(() => undefined); return () => { on = false; }; }, [athlete.id, key]);

  if (cal && prog) return <Calendar program={prog} guides={guides} onBack={() => setCal(false)} onChanged={(p) => { setProg(p); setKey((k) => k + 1); }} />;
  const meta = metaOf(prog);
  const now = prog ? Math.min(prog.weeks, Math.max(1, Math.floor((Date.now() - new Date(prog.start_date + 'T00:00').getTime()) / (7 * 86_400_000)) + 1)) : 0;
  const last = meta.changes?.[0];
  const recent = last && Date.now() - new Date(last.at).getTime() < 7 * 86_400_000;

  return (
    <div className="mx-auto w-full max-w-[640px] flex flex-col gap-3">
      {prog && (
        <button type="button" onClick={() => setCal(true)} className="text-left rounded-[18px] border border-[#2D7BFF]/45 bg-[linear-gradient(135deg,#0f2257,#0a1534)] p-3.5">
          <div className="flex justify-between items-baseline"><span className={LBL}>My program</span><span className="flex items-center gap-1 text-[12px] font-semibold text-[#9db0d8]"><CalendarDays className="w-3.5 h-3.5" />Calendar<ChevronRight className="w-3.5 h-3.5" /></span></div>
          <div className="font-metric text-[19px] font-extrabold text-white mt-1">{meta.title || 'Speed & Strength'}</div>
          <div className="text-[12.5px] text-[#b9c8ea] mb-2.5">Week {now} of {prog.weeks}{meta.peak ? <> · {meta.peak.label || 'Peak'} <b className="text-[#FFC233]">{fmt(meta.peak.date)}</b></> : ''} · Built by Coach Jafar</div>
          <WeekBar program={prog} />
        </button>
      )}
      {recent && last && (
        <div className="rounded-[14px] border border-[#3DDC97]/40 bg-[#3DDC97]/[.08] px-3 py-2.5 text-[12.5px] text-[#c9f7e2]"><b>Plan updated.</b> {WHO[last.by]}: {last.text}</div>
      )}
      <Suspense fallback={<div className="text-[13px] text-[#8ea3cf]">Loading…</div>}><MyWeek key={key} me={me} athlete={athlete} isCoach={false} /></Suspense>
    </div>
  );
}
