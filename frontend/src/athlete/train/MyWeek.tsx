// Train · My week → Training day → workout card (the Training Lab player).
// The week comes from buildWeek(): research-spaced days around the coach's Saturday sprint and
// Sunday strength & conditioning sessions, each own day filled from the athlete's confirmed
// limiters with drills from approved guides, dosed for their stage, where the equipment is.
import { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Play } from 'lucide-react';
import type { AthleteRow, Me } from '../api';
import { useAthleteContext } from '../../proven/context';
import { TrainingPlayer } from '../TrainingPlayer';
import { exerciseFrom } from '../trainingPlan';
import { sessionsSince } from '../trainingData';
import { LabCard } from '../lab/LabCard';
import { faultName, limitersOf, loadFaultMuscles, loadGuides } from '../lab/labData';
import type { FaultMuscles, Guide } from '../lab/labData';
import { loadScanData } from '../lab/scan';
import type { ScanData } from '../lab/scan';
import { buildWeek, FIELD } from './week';
import type { Day, Identity, Venue } from './week';
import EQUIPMENT from './equipment.json';

const LBL = 'font-label text-[10px] tracking-[.08em] text-[#8ea3cf] uppercase';
const EQ = EQUIPMENT as Record<string, { equipment: string; track: boolean; gym: boolean; own: boolean; light_at_track: boolean }>;
const canDo = (drill: string, venue: Venue) => EQ[drill]?.[venue] ?? true;
const VENUE: Record<Venue, string> = { track: 'Track', gym: 'Box gym', own: 'On my own' };

/** PROVEN identity from the profile: track sprinters and jumpers run straight; field sports also cut and decelerate. */
export function identityOf(a: AthleteRow): Identity {
  const sport = (a.sport ?? '').toLowerCase(), pos = (a.position ?? '').toLowerCase();
  if (/track/.test(sport)) return /jump|vault/.test(pos) ? 'jumper' : 'sprinter';
  if (/basketball|volleyball/.test(sport)) return 'movement';
  return sport ? 'runs_with_speed' : 'sprinter';
}
const ageOf = (dob: string | null | undefined) => (dob ? Math.floor((Date.now() - new Date(dob).getTime()) / (365.25 * 864e5)) : null);
const mondayOf = (d = new Date()) => { const x = new Date(d); const k = (x.getDay() + 6) % 7; x.setDate(x.getDate() - k); x.setHours(0, 0, 0, 0); return x; };
const dateOfDow = (mon: Date, dow: number) => { const x = new Date(mon); x.setDate(mon.getDate() + ((dow + 6) % 7)); return x; };
const keyOf = (mon: Date, dow: number) => `week-${dateOfDow(mon, dow).toISOString().slice(0, 10)}`;

export function MyWeek({ me, athlete, isCoach, startToday = false }: { me: Me; athlete: AthleteRow; isCoach: boolean; startToday?: boolean }) {
  const { ctx, err: ctxErr } = useAthleteContext(athlete.id);
  const [scan, setScan] = useState<ScanData | null>(null);
  const [guides, setGuides] = useState<Guide[] | null>(null);
  const [fm, setFm] = useState<FaultMuscles>({});
  const [err, setErr] = useState<string | null>(null);
  const [open, setOpen] = useState<number | null>(startToday ? new Date().getDay() : null);
  const [card, setCard] = useState<Guide | null>(null);
  const [play, setPlay] = useState<Day | null>(null);
  const [done, setDone] = useState<Set<string>>(new Set());
  const mon = useMemo(() => mondayOf(), []);

  useEffect(() => {
    let on = true;
    Promise.all([loadScanData(), loadGuides(), loadFaultMuscles()]).then(([s, g, f]) => { if (on) { setScan(s); setGuides(g); setFm(f); } }).catch((e) => on && setErr((e as Error).message));
    return () => { on = false; };
  }, []);
  const reloadDone = () => void sessionsSince(athlete.id, mon.toISOString()).then((r) => setDone(new Set(r.map((x) => x.key))));
  useEffect(reloadDone, [athlete.id, mon]); // eslint-disable-line react-hooks/exhaustive-deps

  const limiters = useMemo(() => (ctx && scan ? limitersOf(ctx.findings, fm, scan).filter((l) => l.confirmed) : []), [ctx, scan, fm]);
  const identity = identityOf(athlete);
  const week = useMemo(() => (guides && scan ? buildWeek({
    stage: ctx?.athlete?.stage ?? null, limiters: limiters.map((l) => l.fault), strengths: [], guides, scan,
    age: ctx?.athlete?.age ?? ageOf(athlete.date_of_birth), identity, canDo,
  }) : null), [guides, scan, ctx, limiters, identity, athlete.date_of_birth]);

  if (err || ctxErr) return <div className="text-sm text-orange-400">{err ?? ctxErr}</div>;
  if (!week || !guides || !scan) return <div className="text-[13px] text-[#8ea3cf]">Building your week…</div>;

  const today = new Date().getDay();
  const byName = (n: string) => guides.find((g) => g.name === n) ?? null;

  if (play) {
    const items = play.blocks.flatMap((b) => b.items);
    return <TrainingPlayer me={me} athlete={athlete} source="self_guided" backLabel="My week"
      session={{ key: keyOf(mon, play.dow), week: null, title: `${play.label} · ${play.title}`, exercises: items.map((i) => exerciseFrom(i.name, i.dose)) }}
      onClose={() => { setPlay(null); reloadDone(); }} onSaved={() => { reloadDone(); }} />;
  }

  // ── Training day ──────────────────────────────────────────────────────────
  if (open != null) {
    const d = week.days.find((x) => x.dow === open)!;
    const isDone = done.has(keyOf(mon, d.dow));
    const coachDay = d.kind === 'coach_sprint' || d.kind === 'coach_sc';
    return (
      <div className="mx-auto w-full max-w-[640px] text-[#dbe7ff] flex flex-col gap-3">
        <div className="flex items-center gap-3">
          <button type="button" aria-label="Back to my week" onClick={() => setOpen(null)} className="w-9 h-9 rounded-full border border-[#2D7BFF]/50 grid place-items-center text-white"><ChevronLeft className="w-5 h-5" /></button>
          <div>
            <div className={LBL}>{d.label} {dateOfDow(mon, d.dow).getDate()} · {d.venue ? VENUE[d.venue] : 'Rest'}</div>
            <div className="font-metric text-[20px] font-bold text-white">{d.title}</div>
          </div>
        </div>
        {d.faults.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {week.general ? <span className="rounded-full border border-[#2D7BFF]/60 px-2.5 py-0.5 text-[12px] text-[#c9d6e8]">General development until your assessment</span>
              : d.faults.map((f) => <span key={f} className="rounded-full border border-[#FF4D00] bg-[#FF4D00]/15 px-2.5 py-0.5 text-[12px] font-semibold text-[#ffd0b8]">{faultName(f)}</span>)}
            {ctx?.athlete?.stage && <span className="rounded-full border border-[#2D7BFF]/60 px-2.5 py-0.5 text-[12px] text-[#c9d6e8]">Stage {ctx.athlete.stage}</span>}
          </div>
        )}
        {coachDay ? (
          <div className="rounded-[14px] border border-[#FF4D00]/60 bg-[#FF4D00]/[.08] px-3 py-3 text-[14px]">
            {d.kind === 'coach_sprint' ? 'Sprint work at the track with Coach Jafar, grouped by limiter.' : 'Strength & conditioning circuits at the track with Coach Jafar, grouped by limiter.'} Every set is recorded there.
          </div>
        ) : d.kind === 'rest' ? (
          <div className="rounded-[14px] border border-[#2D7BFF]/30 bg-[#0a1534] px-3 py-3 text-[14px]">Rest before Saturday's sprint session.</div>
        ) : (
          <>
            {d.blocks.map((b) => (
              <div key={b.key} className="flex flex-col gap-1.5">
                <div className={LBL}>{b.title}</div>
                {b.items.map((i) => {
                  const g = byName(i.name);
                  return (
                    <button key={i.name} type="button" onClick={() => g && setCard(g)} className="flex items-center gap-3 rounded-[12px] border border-[#2D7BFF]/30 bg-[#0a1534] px-3 py-2.5 text-left">
                      {g?.gif ? <img src={g.gif} alt="" className="w-10 h-10 rounded-lg bg-[#02060f] object-cover shrink-0" /> : null}
                      <span className="flex-1 min-w-0">
                        <span className="flex justify-between gap-2"><span className="font-semibold text-white text-[15px] truncate">{i.name}</span><span className="text-[12.5px] text-[#b9c8ea] shrink-0">{i.dose}</span></span>
                        <span className="flex gap-1.5 mt-0.5">
                          {i.forFault && <span className={`rounded-full border px-2 text-[11px] font-semibold ${i.keeps ? 'border-[#00D45A]/70 text-[#8ff0b8]' : 'border-[#FF4D00]/70 text-[#ffd0b8]'}`}>{i.keeps ? 'Keeps: ' : ''}{faultName(i.forFault)}</span>}
                          {d.venue === 'track' && EQ[i.name]?.light_at_track && <span className="text-[11px] text-[#8ea3cf]">weighted bar</span>}
                        </span>
                      </span>
                      <ChevronRight className="w-4 h-4 text-[#4D8DFF] shrink-0" />
                    </button>
                  );
                })}
              </div>
            ))}
            {!d.blocks.length && <div className="text-[13px] text-[#8ea3cf]">No approved drill fits this day's limiters and equipment at this stage.</div>}
            {d.blocks.length > 0 && (
              <button type="button" onClick={() => setPlay(d)} className="mt-1 h-12 rounded-[14px] bg-[#2D7BFF] text-white font-bold text-[15px] shadow-[0_0_18px_rgba(45,123,255,.55)] flex items-center justify-center gap-2">
                <Play className="w-4 h-4" />{isDone ? 'Do it again' : d.dow === today ? 'Start today' : 'Start this session'}
              </button>
            )}
          </>
        )}
        {card && <LabCard g={card} data={scan} stage={ctx?.athlete?.stage ?? null} limiters={limiters} athleteId={athlete.id} guides={guides} onOpen={setCard} onClose={() => setCard(null)} />}
      </div>
    );
  }

  // ── My week ───────────────────────────────────────────────────────────────
  const order = [1, 2, 3, 4, 5, 6, 0];
  return (
    <div className="mx-auto w-full max-w-[640px] text-[#dbe7ff] flex flex-col gap-3">
      <div className="flex items-baseline justify-between">
        <div><div className={LBL}>Train</div><div className="font-metric text-[22px] font-bold text-white">My week</div></div>
        <div className="text-[13px] text-[#8ea3cf]">{dateOfDow(mon, 1).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} – {dateOfDow(mon, 0).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</div>
      </div>
      {week.general && (
        <div className="rounded-[14px] border border-[#2D7BFF]/40 bg-[#0a1534] px-3 py-2.5 text-[13px] text-[#c9d6e8]">
          {isCoach ? 'No confirmed limiters yet: the week covers every drill family evenly until the assessment is confirmed.' : 'Your week covers every drill family evenly until Coach Jafar confirms your assessment. Then it follows your limiters.'}
        </div>
      )}
      <div className="flex flex-col gap-1.5">
        {order.map((dow) => {
          const d = week.days.find((x) => x.dow === dow)!;
          const isToday = dow === today, isDone = done.has(keyOf(mon, dow));
          const coach = d.kind === 'coach_sprint' || d.kind === 'coach_sc';
          const bar = isDone ? '#00D45A' : isToday ? '#7A00FF' : coach ? '#FF4D00' : d.kind === 'rest' ? '#3a4a72' : '#2D7BFF';
          const n = d.blocks.reduce((k, b) => k + b.items.length, 0);
          return (
            <button key={dow} type="button" onClick={() => setOpen(dow)} style={{ borderLeftColor: bar }}
              className={`flex items-center gap-3 rounded-[12px] border border-l-4 px-3 py-2.5 text-left ${isToday ? 'border-[#7A00FF] bg-[#7A00FF]/15' : 'border-[#2D7BFF]/25 bg-[#0a1534]'}`}>
              <span className="w-10 shrink-0"><span className="block text-[11px] font-semibold text-[#8ea3cf]">{d.label.toUpperCase()}</span><span className="block font-metric text-[16px] font-bold text-white">{dateOfDow(mon, dow).getDate()}</span></span>
              <span className="flex-1 min-w-0">
                <span className={`block text-[12px] ${coach ? 'text-[#ffb38a]' : 'text-[#8ea3cf]'}`}>{coach ? 'Coach Jafar · track' : d.venue ? VENUE[d.venue] : 'Rest'}</span>
                <span className="block font-semibold text-white text-[14.5px]">{d.title}</span>
                {!week.general && d.faults.length > 0 && <span className="flex flex-wrap gap-1 mt-0.5">{d.faults.map((f) => <span key={f} className="rounded-full border border-[#FF4D00]/70 px-1.5 text-[10.5px] font-semibold text-[#ffd0b8]">{faultName(f)}</span>)}</span>}
                <span className={`block text-[12px] ${isDone ? 'text-[#2BEA7A]' : isToday ? 'text-[#c9a6ff]' : 'text-[#8ea3cf]'}`}>{isDone ? 'Done' : isToday ? 'Today' : ''}{n ? `${isDone || isToday ? ' · ' : ''}${n} exercises` : ''}</span>
              </span>
              <ChevronRight className="w-4 h-4 text-[#4D8DFF] shrink-0" />
            </button>
          );
        })}
      </div>
      {FIELD.includes(identity) && <div className="text-[12px] text-[#6f84ad]">Field-sport speed: change of direction and deceleration on the high-intensity days.</div>}
    </div>
  );
}
