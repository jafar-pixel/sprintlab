// Train · My week → Training day → workout card (the Training Lab player).
// The week comes from buildWeek(): research-spaced days around the coach's Saturday sprint and
// Sunday strength & conditioning sessions, each own day filled from the athlete's confirmed
// limiters with drills from approved guides, dosed for their stage, where the equipment is.
import { useEffect, useMemo, useState } from 'react';
import { DemoImg } from '../lab/DemoImg';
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
import { activeProgram, drillNames } from '../profile';
import type { Program } from '../training';
import { allowed, coachDays, isOn, loadRestrictions, NONE, RULES, saveCoachDay, saveRestrictions } from './adjust';
import type { Restrictions } from './adjust';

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
  const [rx, setRx] = useState<Restrictions>(NONE);
  const [prog, setProg] = useState<Program | null>(null);
  const [editRx, setEditRx] = useState(false);
  const [editDay, setEditDay] = useState<number | null>(null);
  useEffect(() => {
    let on = true;
    void loadRestrictions(athlete.id).then((r) => on && setRx(r)).catch(() => undefined);
    void activeProgram(athlete.id, { publishedOnly: !isCoach }).then((p) => on && setProg(p)).catch(() => undefined);
    return () => { on = false; };
  }, [athlete.id, isCoach]);
  const coach = useMemo(() => coachDays(prog, mon), [prog, mon]);
  /** What the day is called once coach plans and restrictions are applied. */
  const titleOf = (d: Day) => {
    const cs = coach[d.dow];
    if (cs) return cs.title;
    if (!isOn(rx) || d.kind === 'rest') return d.title;
    if (d.kind === 'coach_sprint' || d.kind === 'coach_sc') return 'Session with Coach Jafar · adjusted';
    return d.blocks.length ? d.title : isCoach ? 'Build this day' : "Coach Jafar's plan";
  };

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
    stage: ctx?.athlete?.stage ?? null, limiters: limiters.map((l) => l.fault), strengths: [], guides: guides.filter((g) => allowed(rx, g)), scan,
    age: ctx?.athlete?.age ?? ageOf(athlete.date_of_birth), identity, canDo,
  }) : null), [guides, scan, ctx, limiters, identity, athlete.date_of_birth, rx]);

  if (err || ctxErr) return <div className="text-sm text-orange-400">{err ?? ctxErr}</div>;
  if (!week || !guides || !scan) return <div className="text-[13px] text-[#8ea3cf]">Building your week…</div>;

  const today = new Date().getDay();
  const byName = (n: string) => guides.find((g) => g.name === n) ?? null;

  if (play) {
    const cs = coach[play.dow];
    const items = cs ? cs.blocks.map((b) => ({ name: b.name, dose: b.dose ?? '' })) : play.blocks.flatMap((b) => b.items);
    return <TrainingPlayer me={me} athlete={athlete} source="self_guided" backLabel="My week"
      session={{ key: keyOf(mon, play.dow), week: null, title: `${play.label} · ${cs?.title ?? play.title}`, exercises: items.map((i) => exerciseFrom(i.name, i.dose)) }}
      onClose={() => { setPlay(null); reloadDone(); }} onSaved={() => { reloadDone(); }} />;
  }

  // ── Training day ──────────────────────────────────────────────────────────
  if (open != null) {
    const d = week.days.find((x) => x.dow === open)!;
    const isDone = done.has(keyOf(mon, d.dow));
    const cs = coach[d.dow];
    const coachDay = !cs && (d.kind === 'coach_sprint' || d.kind === 'coach_sc');
    if (editDay === d.dow) return <DayEditor date={dateOfDow(mon, d.dow)} label={d.label} start={cs} rx={rx} onCancel={() => setEditDay(null)}
      onSaved={(p) => { setProg(p); setEditDay(null); }} athleteId={athlete.id} />;
    return (
      <div className="mx-auto w-full max-w-[640px] text-[#dbe7ff] flex flex-col gap-3">
        <div className="flex items-center gap-3">
          <button type="button" aria-label="Back to my week" onClick={() => setOpen(null)} className="w-9 h-9 rounded-full border border-[#2D7BFF]/50 grid place-items-center text-white"><ChevronLeft className="w-5 h-5" /></button>
          <div>
            <div className={LBL}>{d.label} {dateOfDow(mon, d.dow).getDate()} · {d.venue ? VENUE[d.venue] : 'Rest'}</div>
            <div className="font-metric text-[20px] font-bold text-white">{titleOf(d)}</div>
          </div>
          {isCoach && <button type="button" onClick={() => setEditDay(d.dow)} className="ml-auto h-9 px-3 rounded-xl border border-[#FF7A1F] text-[#FF9A4D] text-[13px] font-semibold">{cs ? 'Edit this day' : 'Build this day'}</button>}
        </div>
        {isOn(rx) && <RxBanner rx={rx} />}
        {cs ? (
          <>
            <div className="rounded-[12px] border border-[#FF4D00]/50 bg-[#FF4D00]/[.08] px-3 py-2 text-[13px] text-[#ffd0b8]">{(cs as { by?: string }).by === 'ai' ? 'From your program.' : 'Set by Coach Jafar for this day.'}</div>
            <div className="flex flex-col gap-1.5">
              {cs.blocks.map((b, k) => {
                const g = byName(b.name);
                return (
                  <button key={k} type="button" onClick={() => g && setCard(g)} className="flex items-center gap-3 rounded-[12px] border border-[#2D7BFF]/30 bg-[#0a1534] px-3 py-2.5 text-left">
                    {g?.gif ? <DemoImg src={g.gif} alt="" className="w-10 h-10 rounded-lg bg-[#02060f] object-cover shrink-0" /> : null}
                    <span className="flex-1 min-w-0">
                      <span className="flex justify-between gap-2"><span className="font-semibold text-white text-[15px]">{b.name}</span><span className="text-[12.5px] text-[#b9c8ea] shrink-0">{b.dose}</span></span>
                      {b.note && <span className="block text-[12px] text-[#9db0d8] mt-0.5">{b.note}</span>}
                    </span>
                    {g && <ChevronRight className="w-4 h-4 text-[#4D8DFF] shrink-0" />}
                  </button>
                );
              })}
            </div>
            <button type="button" onClick={() => setPlay(d)} className="mt-1 h-12 rounded-[14px] bg-[#2D7BFF] text-white font-bold text-[15px] shadow-[0_0_18px_rgba(45,123,255,.55)] flex items-center justify-center gap-2">
              <Play className="w-4 h-4" />{isDone ? 'Do it again' : d.dow === today ? 'Start today' : 'Start this session'}
            </button>
          </>
        ) : <>
        {d.faults.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {week.general ? <span className="rounded-full border border-[#2D7BFF]/60 px-2.5 py-0.5 text-[12px] text-[#c9d6e8]">General development until your assessment</span>
              : d.faults.map((f) => <span key={f} className="rounded-full border border-[#FF4D00] bg-[#FF4D00]/15 px-2.5 py-0.5 text-[12px] font-semibold text-[#ffd0b8]">{faultName(f)}</span>)}
            {ctx?.athlete?.stage && <span className="rounded-full border border-[#2D7BFF]/60 px-2.5 py-0.5 text-[12px] text-[#c9d6e8]">Stage {ctx.athlete.stage}</span>}
          </div>
        )}
        {coachDay ? (
          <div className="rounded-[14px] border border-[#FF4D00]/60 bg-[#FF4D00]/[.08] px-3 py-3 text-[14px]">
            {isOn(rx) ? 'Session with Coach Jafar, adjusted for the restrictions above.' : d.kind === 'coach_sprint' ? 'Sprint work at the track with Coach Jafar, grouped by limiter.' : 'Strength & conditioning circuits at the track with Coach Jafar, grouped by limiter.'} Every set is recorded there.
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
                      {g?.gif ? <DemoImg src={g.gif} alt="" className="w-10 h-10 rounded-lg bg-[#02060f] object-cover shrink-0" /> : null}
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
            {!d.blocks.length && <div className="text-[13px] text-[#8ea3cf]">{isOn(rx) ? (isCoach ? 'The restrictions take out every drill for this day. Build this day for the athlete.' : 'Coach Jafar is building this day around your restrictions.') : "No approved drill fits this day's limiters and equipment at this stage."}</div>}
            {d.blocks.length > 0 && (
              <button type="button" onClick={() => setPlay(d)} className="mt-1 h-12 rounded-[14px] bg-[#2D7BFF] text-white font-bold text-[15px] shadow-[0_0_18px_rgba(45,123,255,.55)] flex items-center justify-center gap-2">
                <Play className="w-4 h-4" />{isDone ? 'Do it again' : d.dow === today ? 'Start today' : 'Start this session'}
              </button>
            )}
          </>
        )}
        </>}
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
      {editRx && isCoach ? <RxEditor start={rx} onCancel={() => setEditRx(false)} onSave={async (r) => { await saveRestrictions(athlete.id, me.profileId, r); setRx(r); setEditRx(false); }} />
        : isOn(rx) ? <RxBanner rx={rx} onEdit={isCoach ? () => setEditRx(true) : undefined} />
        : isCoach && <button type="button" onClick={() => setEditRx(true)} className="self-start h-9 px-3 rounded-xl border border-[#2D7BFF]/50 text-[13px] font-semibold text-[#cfe0ff]">Add a restriction (injury, rehab)</button>}
      {week.general && (
        <div className="rounded-[14px] border border-[#2D7BFF]/40 bg-[#0a1534] px-3 py-2.5 text-[13px] text-[#c9d6e8]">
          {isCoach ? 'No confirmed limiters yet: the week covers every drill family evenly until the assessment is confirmed.' : 'Your week covers every drill family evenly until Coach Jafar confirms your assessment. Then it follows your limiters.'}
        </div>
      )}
      <div className="flex flex-col gap-1.5">
        {order.map((dow) => {
          const d = week.days.find((x) => x.dow === dow)!;
          const isToday = dow === today, isDone = done.has(keyOf(mon, dow));
          const cs = coach[dow];
          const coachD = (!!cs && (cs as { by?: string }).by !== 'ai') || d.kind === 'coach_sprint' || d.kind === 'coach_sc';
          const bar = isDone ? '#00D45A' : isToday ? '#7A00FF' : coachD ? '#FF4D00' : d.kind === 'rest' ? '#3a4a72' : '#2D7BFF';
          const n = cs ? cs.blocks.length : d.blocks.reduce((k, b) => k + b.items.length, 0);
          return (
            <button key={dow} type="button" onClick={() => setOpen(dow)} style={{ borderLeftColor: bar }}
              className={`flex items-center gap-3 rounded-[12px] border border-l-4 px-3 py-2.5 text-left ${isToday ? 'border-[#7A00FF] bg-[#7A00FF]/15' : 'border-[#2D7BFF]/25 bg-[#0a1534]'}`}>
              <span className="w-10 shrink-0"><span className="block text-[11px] font-semibold text-[#8ea3cf]">{d.label.toUpperCase()}</span><span className="block font-metric text-[16px] font-bold text-white">{dateOfDow(mon, dow).getDate()}</span></span>
              <span className="flex-1 min-w-0">
                <span className={`block text-[12px] ${coachD ? 'text-[#ffb38a]' : 'text-[#8ea3cf]'}`}>{cs ? ((cs as { by?: string }).by === 'ai' ? 'Your program' : 'Set by Coach Jafar') : coachD ? 'Coach Jafar · track' : d.venue ? VENUE[d.venue] : 'Rest'}</span>
                <span className="block font-semibold text-white text-[14.5px]">{titleOf(d)}</span>
                {!cs && !week.general && d.faults.length > 0 && <span className="flex flex-wrap gap-1 mt-0.5">{d.faults.map((f) => <span key={f} className="rounded-full border border-[#FF4D00]/70 px-1.5 text-[10.5px] font-semibold text-[#ffd0b8]">{faultName(f)}</span>)}</span>}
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

export function RxBanner({ rx, onEdit }: { rx: Restrictions; onEdit?: () => void }) {
  const on = RULES.filter((r) => rx[r.key]);
  return (
    <div className="rounded-[14px] border border-[#FFC233]/60 bg-[#FFC233]/[.08] px-3 py-2.5 text-[13px] text-[#ffe8b0] flex gap-3 items-start">
      <span className="flex-1">
        <b className="text-white">Restricted{rx.until ? ` until ${new Date(rx.until + 'T00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}` : ''}:</b> {on.map((r) => r.label).join(' · ')}
        {rx.note && <span className="block text-[12px] text-[#d9c58f] mt-0.5">{rx.note}</span>}
      </span>
      {onEdit && <button type="button" onClick={onEdit} className="h-8 px-3 rounded-lg border border-[#FFC233]/60 text-[12px] font-semibold text-white shrink-0">Change</button>}
    </div>
  );
}

export function RxEditor({ start, onSave, onCancel }: { start: Restrictions; onSave: (r: Restrictions) => Promise<void>; onCancel: () => void }) {
  const [r, setR] = useState<Restrictions>(start);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  return (
    <div className="rounded-[14px] border border-[#FFC233]/60 bg-[#0a1534] p-3 flex flex-col gap-2.5">
      <div className="font-label text-[10px] tracking-[.08em] text-[#ffdd8a] uppercase">Restrictions · the app takes these out of the week</div>
      {RULES.map((x) => (
        <label key={x.key} className="flex gap-3 items-start text-[14px] text-white cursor-pointer">
          <input type="checkbox" checked={r[x.key]} onChange={(e) => setR({ ...r, [x.key]: e.target.checked })} className="mt-1 w-4 h-4 accent-[#FFC233]" />
          <span>{x.label}<span className="block text-[12px] text-[#9db0d8]">Takes out {x.takesOut}</span></span>
        </label>
      ))}
      <label className="text-[12px] text-[#9db0d8]">Why (the athlete sees this)
        <input type="text" value={r.note} onChange={(e) => setR({ ...r, note: e.target.value })} placeholder="e.g. Foot surgery: rehab with PT" className="mt-1 w-full h-10 rounded-lg bg-[#02060f] border border-[#2D7BFF]/45 px-3 text-[14px] text-white" />
      </label>
      <label className="text-[12px] text-[#9db0d8]">Until (leave empty until you change it)
        <input type="date" value={r.until ?? ''} onChange={(e) => setR({ ...r, until: e.target.value || null })} className="mt-1 w-full h-10 rounded-lg bg-[#02060f] border border-[#2D7BFF]/45 px-3 text-[14px] text-white" />
      </label>
      {err && <div className="text-[12.5px] text-orange-400">{err}</div>}
      <div className="flex gap-2">
        <button type="button" onClick={onCancel} className="flex-1 h-10 rounded-xl border border-[#2D7BFF]/50 text-[13px] text-white">Cancel</button>
        <button type="button" disabled={busy} onClick={() => { setBusy(true); setErr(null); onSave(r).catch((e) => setErr((e as Error).message)).finally(() => setBusy(false)); }}
          className="flex-1 h-10 rounded-xl bg-[#FFC233] text-[#1a1200] font-bold text-[13px]">{busy ? 'Saving…' : 'Save'}</button>
      </div>
    </div>
  );
}

export function DayEditor({ athleteId, date, label, start, rx, onSaved, onCancel }: { athleteId: string; date: Date; label: string; start?: { title: string; blocks: { name: string; dose?: string; note?: string }[] }; rx: Restrictions; onSaved: (p: Program) => void; onCancel: () => void }) {
  const [title, setTitle] = useState(start?.title ?? '');
  const [rows, setRows] = useState<{ name: string; dose: string; note: string }[]>(start?.blocks.map((b) => ({ name: b.name, dose: b.dose ?? '', note: b.note ?? '' })) ?? [{ name: '', dose: '', note: '' }]);
  const [names, setNames] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { void drillNames().then(setNames); }, []);
  const set = (i: number, k: 'name' | 'dose' | 'note', v: string) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, [k]: v } : r)));
  const save = (blocks: { name: string; dose?: string; note?: string }[]) => {
    setBusy(true); setErr(null);
    saveCoachDay(athleteId, date, title, blocks).then(onSaved).catch((e) => setErr((e as Error).message)).finally(() => setBusy(false));
  };
  const inp = 'h-10 rounded-lg bg-[#02060f] border border-[#2D7BFF]/45 px-2.5 text-[14px] text-white min-w-0';
  return (
    <div className="mx-auto w-full max-w-[640px] text-[#dbe7ff] flex flex-col gap-3">
      <div>
        <div className="font-label text-[10px] tracking-[.08em] text-[#8ea3cf] uppercase">{label} {date.getDate()} · coach plan</div>
        <div className="font-metric text-[20px] font-bold text-white">{start ? 'Edit this day' : 'Build this day'}</div>
      </div>
      {isOn(rx) && <RxBanner rx={rx} />}
      <input type="text" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Session title, e.g. Upper body · strength" aria-label="Session title" className={inp} />
      <datalist id="drill-names">{names.map((n) => <option key={n} value={n} />)}</datalist>
      <div className="flex flex-col gap-2">
        {rows.map((r, i) => (
          <div key={i} className="rounded-[12px] border border-[#2D7BFF]/30 bg-[#0a1534] p-2 flex flex-col gap-1.5">
            <div className="flex gap-1.5">
              <input list="drill-names" value={r.name} onChange={(e) => set(i, 'name', e.target.value)} placeholder="Exercise" aria-label={`Exercise ${i + 1}`} className={`${inp} flex-1`} />
              <input value={r.dose} onChange={(e) => set(i, 'dose', e.target.value)} placeholder="4 × 4" aria-label={`Dose ${i + 1}`} className={`${inp} w-[96px]`} />
              <button type="button" aria-label={`Remove exercise ${i + 1}`} onClick={() => setRows((rs) => rs.filter((_, j) => j !== i))} className="w-10 h-10 rounded-lg border border-white/20 text-white shrink-0">×</button>
            </div>
            <input value={r.note} onChange={(e) => set(i, 'note', e.target.value)} placeholder="Note: load, rest, setup (optional)" aria-label={`Note ${i + 1}`} className={`${inp} text-[13px]`} />
          </div>
        ))}
        <button type="button" onClick={() => setRows((rs) => [...rs, { name: '', dose: '', note: '' }])} className="h-10 rounded-xl border border-dashed border-[#2D7BFF]/60 text-[13px] text-[#cfe0ff]">+ Add exercise</button>
      </div>
      {err && <div className="text-[12.5px] text-orange-400">{err}</div>}
      <div className="flex gap-2">
        <button type="button" onClick={onCancel} className="h-11 px-4 rounded-xl border border-[#2D7BFF]/50 text-[13px] text-white">Cancel</button>
        {start && <button type="button" disabled={busy} onClick={() => save([])} className="h-11 px-4 rounded-xl border border-white/25 text-[13px] text-[#ffb3b3]">Use the app's day</button>}
        <button type="button" disabled={busy || !rows.some((r) => r.name.trim())} onClick={() => save(rows.map((r) => ({ name: r.name.trim(), dose: r.dose.trim() || undefined, note: r.note.trim() || undefined })))}
          className="flex-1 h-11 rounded-xl bg-gradient-to-r from-[#FF7A1F] to-[#FF4D00] text-white font-bold text-[14px] disabled:opacity-50">{busy ? 'Saving…' : 'Save for the athlete'}</button>
      </div>
    </div>
  );
}
