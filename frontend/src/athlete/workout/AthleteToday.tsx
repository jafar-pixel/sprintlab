// Athlete App · Training: today at the top, this week as a strip of days, the selected day's
// workout as one big card with Start, then what's coming up. Start opens the workout straight away.
import { useMemo, useState } from 'react';
import { CalendarDays, Check, Play } from 'lucide-react';
import type { AthleteRow, Me } from '../api';
import { DemoImg } from '../lab/DemoImg';
import { exerciseFrom } from '../trainingPlan';
import { Calendar } from '../train/Calendar';
import { RxBanner } from '../train/MyWeek';
import { isOn } from '../train/adjust';
import type { Day } from '../train/week';
import { dateOfDow, keyOf, useWeekPlan } from '../train/useWeekPlan';
import { AthletePlayer } from './AthletePlayer';
import { useDemo } from './hooks';

const OR = '#FF7A1A';
const ORDER = [1, 2, 3, 4, 5, 6, 0];
const LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function AthleteToday({ me, athlete }: { me: Me; athlete: AthleteRow }) {
  const w = useWeekPlan(me, athlete, false);
  const today = new Date().getDay();
  const [sel, setSel] = useState(today);
  const [play, setPlay] = useState<Day | null>(null);
  const [cal, setCal] = useState(false);
  const [now] = useState(() => Date.now());
  const weekNo = useMemo(() => (w.prog ? Math.min(w.prog.weeks, Math.max(1, Math.floor((now - new Date(w.prog.start_date + 'T00:00').getTime()) / (7 * 86_400_000)) + 1)) : null), [w.prog, now]);

  if (w.err) return <div className="text-sm text-orange-400">{w.err}</div>;
  if (cal && w.prog) return <Calendar program={w.prog} guides={w.guides ?? []} onBack={() => setCal(false)} onChanged={(p) => w.setProg(p)} />;
  if (!w.week || !w.guides) return <TodaySkeleton />;
  const week = w.week;
  const day = (dow: number) => week.days.find((x) => x.dow === dow)!;
  const d = day(sel);
  const items = w.itemsOf(d);
  const isDone = w.done.has(keyOf(w.mon, d.dow));
  const coachHeld = w.coachHeld(d) && !w.coach[d.dow];
  const rest = d.kind === 'rest' && !w.coach[d.dow];
  const upcoming = [1, 2].map((k) => ORDER[(ORDER.indexOf(sel) + k) % 7]).filter((dow) => ORDER.indexOf(dow) > ORDER.indexOf(sel));

  if (play) {
    const list = w.itemsOf(play);
    return <AthletePlayer me={me} athlete={athlete} source="self_guided" programId={w.prog?.id ?? null}
      session={{ key: keyOf(w.mon, play.dow), week: weekNo, title: `${play.label} · ${w.titleOf(play)}`, exercises: list.map((i) => exerciseFrom(i.name, i.dose)) }}
      onClose={() => { setPlay(null); w.reloadDone(); }} onSaved={() => w.reloadDone()} />;
  }

  return (
    <div className="mx-auto w-full max-w-[560px] flex flex-col pb-4">
      <div className="flex items-end justify-between px-1">
        <div>
          <div className="text-[14px] font-medium text-[#8A9AB5]">{new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}</div>
          <h1 className="font-display text-[30px] font-extrabold tracking-[-0.01em] text-white leading-tight">{sel === today ? 'Today' : LONG[sel]}</h1>
        </div>
        {w.prog && <button type="button" onClick={() => setCal(true)} aria-label="Calendar" className="w-11 h-11 rounded-full border border-[#2A3A56] bg-[#0B1526] grid place-items-center text-white"><CalendarDays className="w-5 h-5" /></button>}
      </div>

      <div className="mt-3.5 grid grid-cols-7 gap-1.5" role="tablist" aria-label="This week">
        {ORDER.map((dow) => {
          const x = day(dow), done = w.done.has(keyOf(w.mon, dow)), coach = w.coachHeld(x) && !w.coach[dow], isSel = dow === sel, isToday = dow === today;
          const style: React.CSSProperties = done ? { background: OR, color: '#050B16' } : isToday ? { background: '#2D7BFF', boxShadow: '0 0 16px rgba(45,123,255,.55)' } : coach ? { border: `1.5px dashed ${OR}`, color: '#FF9A4A' } : { border: '1.5px solid #2A3A56', color: '#C9D4E5' };
          return (
            <button key={dow} type="button" role="tab" aria-selected={isSel} onClick={() => setSel(dow)} aria-label={`${LONG[dow]}${done ? ', done' : ''}${coach ? ', with Coach Jafar' : ''}`} className="flex flex-col items-center gap-1.5">
              <span className={`text-[12px] font-semibold ${isSel ? 'text-white' : 'text-[#8A9AB5]'}`}>{SHORT[dow][0]}</span>
              <span className="w-[38px] h-[38px] rounded-full grid place-items-center text-[13px] font-bold" style={{ ...style, outline: isSel && !isToday ? '2px solid #ffffff' : undefined, outlineOffset: 2 }}>
                {done ? <Check className="w-[18px] h-[18px]" strokeWidth={3} /> : dateOfDow(w.mon, dow).getDate()}
              </span>
            </button>
          );
        })}
      </div>

      {isOn(w.rx) && <div className="mt-3"><RxBanner rx={w.rx} /></div>}

      {rest ? (
        <div className="mt-4 rounded-[24px] border border-[#1C2A42] bg-[#0B1526] p-5">
          <div className="font-display text-[24px] font-extrabold text-white">Rest day</div>
          <div className="mt-1 text-[14px] text-[#C9D4E5]">Recovery before your next session.</div>
        </div>
      ) : coachHeld ? (
        <div className="mt-4 rounded-[24px] border-[1.5px] border-dashed p-5" style={{ borderColor: OR }}>
          <div className="text-[13px] font-bold text-[#FF9A4A]">With Coach Jafar</div>
          <div className="mt-1 font-display text-[24px] font-extrabold text-white leading-tight">{w.titleOf(d)}</div>
          <div className="mt-1.5 text-[14px] text-[#C9D4E5]">Every set is recorded at the session.</div>
        </div>
      ) : items.length ? (
        <HeroCard first={items[0]} title={w.titleOf(d)} names={items.map((i) => i.name)} chip={[weekNo ? `Week ${weekNo}` : null, SHORT[sel]].filter(Boolean).join(' · ')} done={isDone} onStart={() => setPlay(d)} />
      ) : (
        <div className="mt-4 rounded-[24px] border border-[#1C2A42] bg-[#0B1526] p-5 text-[14px] text-[#C9D4E5]">Coach Jafar is building this day.</div>
      )}

      {upcoming.length > 0 && (
        <div className="mt-5 px-1">
          <div className="text-[13px] font-bold text-[#8A9AB5] mb-1">Coming up</div>
          {upcoming.map((dow, i) => {
            const x = day(dow), n = w.itemsOf(x).length, coach = w.coachHeld(x) && !w.coach[dow];
            return (
              <button key={dow} type="button" onClick={() => setSel(dow)} className={`w-full flex items-center gap-3 py-2.5 text-left ${i < upcoming.length - 1 ? 'border-b border-[#132036]' : ''}`}>
                <span className="w-11 text-[13px] font-semibold text-[#8A9AB5]">{SHORT[dow]}</span>
                <span className="flex-1 min-w-0 text-[15px] font-semibold text-white truncate">{coach ? 'With Coach Jafar' : x.kind === 'rest' && !w.coach[dow] ? 'Rest' : w.titleOf(x)}</span>
                <span className={`text-[13px] shrink-0 ${coach ? 'text-[#FF9A4A]' : 'text-[#8A9AB5]'}`}>{coach ? 'Coach day' : n ? `${n} exercises` : ''}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

function HeroCard({ first, title, names, chip, done, onStart }: { first: { name: string; dose: string }; title: string; names: string[]; chip: string; done: boolean; onStart: () => void }) {
  const src = useDemo(first.name, first.dose);
  const list = names.slice(0, 3).join(', ').toLowerCase();
  return (
    <button type="button" onClick={onStart} className="mt-4 relative block w-full h-[340px] rounded-[24px] overflow-hidden bg-[#0B1526] text-left">
      {src ? <DemoImg src={src} alt={`${first.name} demo`} className="absolute inset-0 w-full h-full object-cover" /> : <span className="absolute inset-0 bg-[radial-gradient(circle_at_50%_40%,#142038,#050B16_70%)]" />}
      <span className="absolute inset-0 bg-[linear-gradient(180deg,rgba(5,11,22,0)_35%,rgba(5,11,22,.92)_78%)]" />
      <span className="absolute left-4 top-4 px-3 py-1.5 rounded-full bg-[#050B16]/70 text-[12.5px] font-semibold text-[#C9D4E5]">{chip}</span>
      <span className="absolute left-[18px] right-[18px] bottom-[18px] flex flex-col gap-3">
        <span>
          <span className="block font-display text-[26px] font-extrabold leading-[1.1] text-white">{title}</span>
          <span className="block mt-1 text-[14px] text-[#C9D4E5] truncate">{names.length} exercises · {list}{names.length > 3 ? '…' : ''}</span>
        </span>
        <span className="h-[54px] rounded-2xl flex items-center justify-center gap-2 text-[17px] font-extrabold text-[#050B16]" style={{ background: OR, boxShadow: `0 8px 24px ${OR}59` }}>
          {done ? <><Check className="w-5 h-5" strokeWidth={3} />Done · do it again</> : <><Play className="w-[18px] h-[18px]" fill="currentColor" />Start workout</>}
        </span>
      </span>
    </button>
  );
}

function TodaySkeleton() {
  return (
    <div className="mx-auto w-full max-w-[560px] flex flex-col gap-3.5 animate-pulse motion-reduce:animate-none" aria-label="Loading your week">
      <div className="h-4 w-40 rounded bg-[#0B1526]" /><div className="h-8 w-28 rounded bg-[#0B1526]" />
      <div className="grid grid-cols-7 gap-1.5">{ORDER.map((d) => <div key={d} className="mx-auto w-[38px] h-[56px] rounded-full bg-[#0B1526]" />)}</div>
      <div className="h-[340px] rounded-[24px] bg-[#0B1526]" />
    </div>
  );
}
