// Athlete App · Calendar: the whole program by date, coloured by the work that leads each day.
// Tap a day to see it; program days can move to another day of the same week (the coach sees
// every change). Coach days and testing days stay where the coach put them.
import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { Guide } from '../lab/labData';
import type { PlanWeek, Program } from '../training';
import { saveProgram } from '../profile';
import { DAYS, dateOf, iso, metaOf, moveSession, typeOf, withChange } from './program';
import type { ProgramSession } from './program';

export const TYPE_COLOR: Record<NonNullable<ProgramSession['type']>, string> = { speed: '#FF7A1F', plyo: '#00E5FF', strength: '#2D7BFF', coach: '#FF4D00', test: '#FFC233' };
export const TYPE_LABEL: Record<NonNullable<ProgramSession['type']>, string> = { speed: 'Speed', plyo: 'Plyo', strength: 'Strength', coach: 'With Coach Jafar', test: 'Test' };
const LBL = 'font-label text-[10px] tracking-[.08em] text-[#8ea3cf] uppercase';

export interface Slot { date: Date; week: number; s: ProgramSession }
export function slotsOf(p: Program): Slot[] {
  return (p.plan?.weeks ?? []).flatMap((w) => w.sessions.map((s) => ({ date: dateOf(p, w.week, s.day), week: w.week, s: s as ProgramSession })));
}

export function Calendar({ program, guides, onChanged, onOpenDay, onBack }: {
  program: Program; guides: Guide[]; onChanged: (p: Program) => void; onOpenDay?: (d: Date) => void; onBack: () => void;
}) {
  const slots = useMemo(() => slotsOf(program), [program]);
  const byDate = useMemo(() => new Map(slots.map((x) => [iso(x.date), x])), [slots]);
  const first = slots.length ? slots.reduce((a, b) => (a.date < b.date ? a : b)).date : new Date();
  const today = new Date();
  const [month, setMonth] = useState(() => { const t = today >= first ? today : first; return new Date(t.getFullYear(), t.getMonth(), 1); });
  const [sel, setSel] = useState<string>(iso(today));
  const [moving, setMoving] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const meta = metaOf(program);

  const cells: (Date | null)[] = [];
  const lead = (month.getDay() + 6) % 7;
  for (let i = 0; i < lead; i++) cells.push(null);
  for (let d = 1; d <= new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate(); d++) cells.push(new Date(month.getFullYear(), month.getMonth(), d));
  const pick = byDate.get(sel);
  const canMove = !!pick && pick.s.kind === 'training';

  const move = async (toDay: string) => {
    if (!pick) return;
    setBusy(true); setErr(null);
    try {
      const weeks = moveSession((program.plan?.weeks ?? []) as PlanWeek[], pick.week, pick.s.day, toDay);
      const next = withChange(meta, 'athlete', `Moved ${pick.s.day.slice(0, 3)} → ${toDay.slice(0, 3)} (week ${pick.week}): ${pick.s.title}`);
      const saved = await saveProgram({ id: program.id, athlete_id: program.athlete_id, start_date: program.start_date, weeks: program.weeks, focus: program.focus ?? [], plan: { weeks, meta: next } });
      onChanged(saved); setMoving(false);
      setSel(iso(dateOf(program, pick.week, toDay)));
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };

  return (
    <div className="mx-auto w-full max-w-[640px] text-[#dbe7ff] flex flex-col gap-3 pb-48">
      <div className="flex items-center gap-3">
        <button type="button" aria-label="Back" onClick={onBack} className="w-9 h-9 rounded-full border border-[#2D7BFF]/50 grid place-items-center text-white"><ChevronLeft className="w-5 h-5" /></button>
        <div className="font-metric text-[20px] font-bold text-white flex-1">Calendar</div>
        {meta.peak && <span className="text-[12.5px] font-semibold text-[#FFC233]">Peak {new Date(meta.peak.date + 'T00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</span>}
      </div>
      <WeekBar program={program} />
      <div className="flex items-center justify-between">
        <div className="font-metric text-[16px] font-bold text-white">{month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</div>
        <div className="flex gap-1">
          <button type="button" aria-label="Previous month" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))} className="w-9 h-9 rounded-full border border-[#2D7BFF]/40 grid place-items-center"><ChevronLeft className="w-4 h-4" /></button>
          <button type="button" aria-label="Next month" onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))} className="w-9 h-9 rounded-full border border-[#2D7BFF]/40 grid place-items-center"><ChevronRight className="w-4 h-4" /></button>
        </div>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center text-[10.5px] font-bold text-[#8ea3cf]">{['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => <span key={i}>{d}</span>)}</div>
      <div className="grid grid-cols-7 gap-1">
        {cells.map((d, i) => {
          if (!d) return <span key={i} />;
          const k = iso(d), x = byDate.get(k), on = k === sel, isToday = k === iso(today);
          const t = x ? typeOf(x.s, guides) : null;
          return (
            <button key={i} type="button" onClick={() => { setSel(k); setMoving(false); }} aria-label={`${d.toDateString()}${x ? ` · ${x.s.title}` : ''}`}
              className={`h-[52px] rounded-[10px] border p-1.5 flex flex-col justify-between text-left ${on ? 'border-[#FF7A1F] bg-[#FF7A1F]/15' : isToday ? 'border-[#7A00FF] bg-[#7A00FF]/10' : 'border-[#2D7BFF]/20 bg-[#0a1534]'}`}>
              <span className={`text-[11.5px] font-bold ${on ? 'text-white' : 'text-[#b9c8ea]'}`}>{d.getDate()}</span>
              {t && <span className="h-[5px] rounded-full" style={{ background: TYPE_COLOR[t], opacity: d < new Date(today.getFullYear(), today.getMonth(), today.getDate()) ? 0.45 : 1 }} />}
            </button>
          );
        })}
      </div>
      <div className="flex flex-wrap gap-3">{(Object.keys(TYPE_COLOR) as (keyof typeof TYPE_COLOR)[]).map((k) => <span key={k} className="flex items-center gap-1.5 text-[11.5px] text-[#b9c8ea]"><span className="w-3 h-1 rounded-full" style={{ background: TYPE_COLOR[k] }} />{TYPE_LABEL[k]}</span>)}</div>

      <div className="fixed inset-x-0 bottom-[68px] md:bottom-0 md:left-[230px] z-10 rounded-t-[22px] border-t border-[#FF7A1F]/50 bg-[#0c1838] px-4 pt-3 pb-4">
        <div className="mx-auto max-w-[640px]">
          <div className="flex justify-between"><span className={`${LBL} !text-[#FF9A4D]`}>{new Date(sel + 'T00:00').toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}{pick ? ` · week ${pick.week}` : ''}</span>{pick && <span className="text-[12px] text-[#9db0d8]">{pick.s.blocks.length ? `${pick.s.blocks.length} exercises` : ''}</span>}</div>
          <div className="font-metric text-[16px] font-bold text-white mt-1 mb-2">{pick ? pick.s.title : 'Rest'}</div>
          {moving && pick ? (
            <div className="flex flex-col gap-2">
              <div className="text-[12.5px] text-[#c9d6e8]">Move to (same week):</div>
              <div className="grid grid-cols-7 gap-1">
                {[1, 2, 3, 4, 5, 6, 0].map((dow) => {
                  const day = DAYS[dow], here = day === pick.s.day;
                  const other = (program.plan?.weeks ?? []).find((w) => w.week === pick.week)?.sessions.find((s) => s.day === day);
                  const locked = !!other && other.kind !== 'training';
                  return <button key={dow} type="button" disabled={here || locked || busy} onClick={() => void move(day)}
                    className={`h-10 rounded-lg border text-[12px] font-bold ${here ? 'border-[#FF7A1F] text-[#FF9A4D]' : locked ? 'border-white/10 text-[#4b5b7d]' : 'border-[#2D7BFF]/50 text-white'}`}>{day.slice(0, 2)}</button>;
                })}
              </div>
              <button type="button" onClick={() => setMoving(false)} className="h-9 rounded-lg border border-white/20 text-[12.5px] text-[#c9d6e8]">Cancel</button>
            </div>
          ) : (
            <div className="flex gap-2">
              {canMove && <button type="button" onClick={() => setMoving(true)} className="flex-1 h-11 rounded-xl border border-[#2D7BFF]/60 text-[13.5px] font-bold text-white">Move to another day</button>}
              {pick && onOpenDay && <button type="button" onClick={() => onOpenDay(new Date(sel + 'T00:00'))} className="flex-1 h-11 rounded-xl bg-[#2D7BFF] text-[13.5px] font-bold text-white">Preview</button>}
            </div>
          )}
          {err && <div className="mt-2 text-[12.5px] text-orange-400">{err}</div>}
          {!moving && <div className="mt-2 text-[11.5px] text-[#8ea3cf]">Coach Jafar sees every change you make to your plan.</div>}
        </div>
      </div>
    </div>
  );
}

/** The program's weeks as a bar: done, this week, still to come; the testing week in yellow. */
export function WeekBar({ program }: { program: Program }) {
  const weeks = program.plan?.weeks ?? [];
  const now = Math.floor((Date.now() - new Date(program.start_date + 'T00:00').getTime()) / (7 * 86_400_000)) + 1;
  return (
    <div className="flex gap-1">
      {weeks.map((w) => {
        const test = /test/i.test(w.theme ?? '');
        const c = w.week < now ? '#FF7A1F' : w.week === now ? '#FFC233' : 'rgba(255,255,255,.14)';
        return (
          <div key={w.week} className="flex-1 flex flex-col gap-1 min-w-0">
            <div className="h-1.5 rounded-full" style={{ background: c, boxShadow: test ? '0 0 0 1px #FFC233' : undefined }} />
            <span className={`text-[9.5px] font-semibold truncate ${w.week === now ? 'text-white' : 'text-[#8ea3cf]'}`}>{test ? 'Test' : `W${w.week}`}</span>
          </div>
        );
      })}
    </div>
  );
}
