// Exercise Lab: Body (the scan, from the athlete's assessment) · Drills & Exercises (limiter →
// muscles → the athlete's drills and exercises) · Calculators (filled from the athlete's data).
// A drill or exercise opens its card as a pop-up; the card starts the set in the Training Lab.
import { useEffect, useMemo, useState } from 'react';
import { ChevronRight, Plus, Search } from 'lucide-react';
import type { AthleteRow, Me } from '../api';
import { useAthleteContext } from '../../proven/context';
import { TrainingPlayer } from '../TrainingPlayer';
import { exerciseFrom } from '../trainingPlan';
import { BodyScan } from './BodyScan';
import { LabCard } from './LabCard';
import { DemoImg } from './DemoImg';
import { MediaUpload } from './MediaUpload';
import { Calculators } from './Calculators';
import { bestSide, loadScanData, ROLE_WORD } from './scan';
import type { Lit, ScanData, Side } from './scan';
import { CATEGORY, doseFor, drillsFor, exercisesByMuscle, isExercise, limitersOf, loadFaultMuscles, loadGuides, onGuidesChange } from './labData';
import type { FaultMuscles, Guide, Limiter } from './labData';

type Tab = 'body' | 'drills' | 'calc';
const LBL = 'font-label text-[10px] tracking-[.08em] text-[#8ea3cf] uppercase';
const SELECT = 'h-11 rounded-xl border border-[#2D7BFF]/50 bg-[#071027] px-3 text-[14px] font-semibold text-white';

export function ExerciseLab({ me, athlete, isCoach }: { me: Me; athlete: AthleteRow; isCoach: boolean }) {
  const { ctx, err: ctxErr } = useAthleteContext(athlete.id);
  const [data, setData] = useState<ScanData | null>(null);
  const [guides, setGuides] = useState<Guide[] | null>(null);
  const [fm, setFm] = useState<FaultMuscles>({});
  const [err, setErr] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('body');
  const [side, setSide] = useState<Side>('front');
  const [focus, setFocus] = useState<string | null>(null); // a limiter's fault key, or '*' for all
  const [muscle, setMuscle] = useState<number | null>(null);
  const [card, setCard] = useState<Guide | null>(null);
  const [adding, setAdding] = useState(false);
  const [playing, setPlaying] = useState<{ g: Guide; dose: string | null } | null>(null);
  const [narrow, setNarrow] = useState(() => typeof window !== 'undefined' && window.innerWidth < 640);
  useEffect(() => { const f = () => setNarrow(window.innerWidth < 640); addEventListener('resize', f); return () => removeEventListener('resize', f); }, []);

  useEffect(() => {
    let on = true;
    Promise.all([loadScanData(), loadGuides(), loadFaultMuscles()])
      .then(([d, g, f]) => { if (on) { setData(d); setGuides(g); setFm(f); } })
      .catch((e) => on && setErr((e as Error).message));
    const off = onGuidesChange(() => { void loadGuides().then((g) => on && setGuides(g)).catch(() => undefined); });
    return () => { on = false; off(); };
  }, []);

  const limiters: Limiter[] = useMemo(() => {
    if (!ctx || !data) return [];
    const all = limitersOf(ctx.findings, fm, data);
    return isCoach ? all : all.filter((l) => l.confirmed); // athletes see coach-confirmed limiters only
  }, [ctx, data, fm, isCoach]);
  const byMuscle = useMemo(() => (data ? exercisesByMuscle(data) : new Map()), [data]);
  const stage = ctx?.athlete?.stage ?? null;

  const focusIds = useMemo(() => {
    if (!focus) return [];
    const ls = focus === '*' ? limiters : limiters.filter((l) => l.fault === focus);
    return [...new Set(ls.flatMap((l) => l.muscles.filter((m) => m.role <= 2).map((m) => m.idx)))];
  }, [focus, limiters]);

  const lit = useMemo(() => {
    const L = new Map<number, Lit>();
    for (const l of limiters) for (const m of l.muscles) if (m.role <= 2) L.set(m.idx, 'W');
    if (muscle != null) L.set(muscle, 0);
    return L;
  }, [limiters, muscle]);

  if (playing) {
    return <TrainingPlayer me={me} athlete={athlete} source="self_guided" backLabel="Exercise Lab"
      session={{ key: `lab-${playing.g.name}`, week: null, title: playing.g.name, exercises: [exerciseFrom(playing.g.name, playing.dose)] }}
      onClose={() => setPlaying(null)} />;
  }
  if (err || ctxErr) return <div className="text-sm text-orange-400">{err ?? ctxErr}</div>;
  if (!data || !guides) return <div className="text-[13px] text-[#8ea3cf]">Loading the Exercise Lab…</div>;

  const pickMuscle = (m: number) => { setMuscle((cur) => (cur === m ? null : m)); setFocus(null); };
  const pickFocus = (f: string) => {
    const next = focus === f ? null : f; setFocus(next); setMuscle(null);
    if (next) { const ls = next === '*' ? limiters : limiters.filter((l) => l.fault === next); setSide(bestSide(data, ls.flatMap((l) => l.muscles.filter((m) => m.role === 1).map((m) => m.idx)))); }
  };
  const openLimiterDrills = (f: string) => { setFocus(f); setTab('drills'); };
  const labels = muscle != null ? [muscle, ...focusIds] : focusIds.length ? focusIds : limiters.flatMap((l) => l.muscles.filter((m) => m.role === 1).map((m) => m.idx));

  return (
    <div className="mx-auto w-full max-w-[1100px] text-[#dbe7ff]">
      <div className="mb-3 flex items-center gap-2">
      <div className="grid flex-1 grid-cols-3 gap-1 rounded-full border border-[#2D7BFF]/35 bg-[#0a1534] p-1 max-w-[520px]" role="tablist" aria-label="Exercise Lab">
        {([['body', 'Body'], ['drills', 'Drills & Ex.'], ['calc', 'Calculators']] as const).map(([k, n]) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
            className={`h-10 rounded-full text-[14px] font-semibold ${tab === k ? 'bg-[#13214a] text-white shadow-[inset_0_0_0_1px_#2D7BFF,0_0_12px_rgba(45,123,255,.4)]' : 'text-[#8ea3cf]'}`}>{n}</button>
        ))}
      </div>
      {isCoach && (
        <button type="button" onClick={() => setAdding(true)}
          className="ml-auto flex h-11 items-center gap-1.5 rounded-full border border-[#00E5FF]/60 bg-[#00E5FF]/10 px-4 text-[13.5px] font-bold text-white shadow-[0_0_12px_rgba(0,229,255,.25)]">
          <Plus className="w-4 h-4" />Add exercise or demo
        </button>
      )}
      </div>
      {adding && <MediaUpload me={me} onClose={() => setAdding(false)} />}

      {tab === 'body' && (
        <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-5">
          <div className="rounded-[20px] bg-[radial-gradient(ellipse_70%_60%_at_50%_45%,#0c2257_0%,#050b1a_70%)] px-2 pt-3 pb-2 overflow-visible">
            <BodyScan data={data} lit={lit} side={side} onSide={setSide} onPick={pickMuscle} labels={labels} height={narrow ? 380 : 440} />
            {limiters.length > 1 && (
              <div className="mt-2 flex flex-wrap justify-center gap-1.5">
                {limiters.map((l) => <Chip key={l.fault} on={focus === l.fault} onClick={() => pickFocus(l.fault)}>{l.name}</Chip>)}
                <Chip on={focus === '*'} onClick={() => pickFocus('*')}>All my limiters</Chip>
              </div>
            )}
            <div className="mt-2 text-center text-[12px] text-[#6f84ad]">Swipe to turn · tap a muscle</div>
          </div>
          <div className="mt-4 lg:mt-0 flex flex-col gap-2">
            {muscle != null ? (
              <MuscleSheet data={data} muscle={muscle} limiters={limiters} guides={guides} byMuscle={byMuscle} stage={stage} onCard={setCard} onClose={() => setMuscle(null)} />
            ) : (
              <>
                <div className={LBL}>From your latest assessment</div>
                {!ctx?.assessment ? (
                  <div className="rounded-[14px] border border-[#2D7BFF]/30 bg-[#0a1534] px-3 py-3 text-[13.5px] text-[#c9d6e8]">No assessment yet. The body scan fills in from {isCoach ? "the athlete's" : 'your'} assessment.</div>
                ) : !limiters.length ? (
                  <div className="rounded-[14px] border border-[#2D7BFF]/30 bg-[#0a1534] px-3 py-3 text-[13.5px] text-[#c9d6e8]">{isCoach ? 'No limiters in this assessment yet.' : 'Your limiters show here once Coach Jafar confirms your assessment.'}</div>
                ) : limiters.map((l) => (
                  <button key={l.fault} type="button" onClick={() => openLimiterDrills(l.fault)}
                    className="flex items-center gap-3 rounded-[14px] border border-[#FF4D00]/70 bg-[#FF4D00]/10 px-3 py-3 text-left shadow-[0_0_14px_rgba(255,77,0,.18)]">
                    <span className="w-2.5 h-2.5 rounded-full bg-[#FF4D00] shadow-[0_0_8px_#FF4D00]" />
                    <span className="flex-1 min-w-0">
                      <span className="block font-bold text-[16px] text-white">{l.name}{!l.confirmed && <span className="ml-2 text-[11px] font-semibold text-[#ffb38a]">not confirmed</span>}</span>
                      <span className="block text-[12.5px] text-[#ffb38a]">Limiter · {l.muscles.filter((m) => m.role === 1).map((m) => data.muscles[m.idx].n.toLowerCase()).join(', ')}</span>
                    </span>
                    <ChevronRight className="w-5 h-5 text-[#FF7A1F]" />
                  </button>
                ))}
              </>
            )}
          </div>
        </div>
      )}

      {tab === 'drills' && (
        <DrillSearch data={data} guides={guides} limiters={limiters} byMuscle={byMuscle} stage={stage} fault={focus && focus !== '*' ? focus : null} onFault={(f) => setFocus(f)} onCard={setCard} />
      )}

      {tab === 'calc' && <Calculators athlete={athlete} ctx={ctx} limiters={limiters} />}

      {card && (
        <LabCard g={card} data={data} stage={stage} limiters={limiters} athleteId={athlete.id} guides={guides}
          onOpen={setCard} onClose={() => setCard(null)} onStart={(g, dose) => { setCard(null); setPlaying({ g, dose }); }} />
      )}
    </div>
  );
}

function Chip({ on, onClick, children, tone = 'w' }: { on: boolean; onClick: () => void; children: React.ReactNode; tone?: 'w' | 'b' }) {
  const c = tone === 'w'
    ? (on ? 'border-[#FF4D00] bg-[#FF4D00]/30 text-white shadow-[0_0_12px_rgba(255,77,0,.5)]' : 'border-[#FF4D00]/60 text-[#ffd0b8]')
    : (on ? 'border-[#7A00FF] bg-[#7A00FF]/30 text-white shadow-[0_0_12px_rgba(122,0,255,.5)]' : 'border-[#2D7BFF]/50 text-[#c9d6e8]');
  return <button type="button" aria-pressed={on} onClick={onClick} className={`rounded-full border px-3 h-8 text-[13px] font-semibold ${c}`}>{children}</button>;
}

function Row({ g, stage, sub, onClick }: { g: Guide; stage: string | null; sub?: string; onClick: () => void }) {
  const d = doseFor(g, stage);
  const ex = isExercise(g.category);
  return (
    <button type="button" onClick={onClick} className="flex items-center gap-3 rounded-[14px] border border-[#2D7BFF]/30 bg-[#0a1534] px-3 py-2.5 text-left hover:border-[#2D7BFF]/70">
      {g.gif ? <DemoImg src={g.gif} alt="" className="w-11 h-11 rounded-lg bg-[#02060f] object-cover shrink-0" />
        : <span className={`w-11 h-11 shrink-0 rounded-lg grid place-items-center font-label text-[9px] ${ex ? 'bg-[#13214a] text-[#4D8DFF]' : 'bg-[#0d2a3a] text-[#00E5FF]'}`}>{ex ? 'EXER.' : 'DRILL'}</span>}
      <span className="flex-1 min-w-0">
        <span className="block font-semibold text-white text-[15px] truncate">{g.name}</span>
        <span className="block text-[12.5px] text-[#8ea3cf] truncate">{CATEGORY[g.category ?? ''] ?? 'Drill'}{d ? ` · ${d.dose}` : ''}{sub ? ` · ${sub}` : ''}</span>
      </span>
      <ChevronRight className="w-4 h-4 text-[#4D8DFF] shrink-0" />
    </button>
  );
}

function MuscleSheet({ data, muscle, limiters, guides, byMuscle, stage, onCard, onClose }: {
  data: ScanData; muscle: number; limiters: Limiter[]; guides: Guide[]; byMuscle: Map<number, Map<string, 1 | 2 | 3>>; stage: string | null; onCard: (g: Guide) => void; onClose: () => void;
}) {
  const m = data.muscles[muscle];
  const mine = limiters.filter((l) => l.muscles.some((x) => x.idx === muscle));
  const [show, setShow] = useState<'mine' | 'all'>(mine.length ? 'mine' : 'all');
  const [role, setRole] = useState<0 | 1 | 2 | 3>(0);
  useEffect(() => { setShow(mine.length ? 'mine' : 'all'); setRole(0); }, [muscle]); // eslint-disable-line react-hooks/exhaustive-deps
  const picks = (show === 'mine' && mine.length ? mine.flatMap((l) => drillsFor(guides, { fault: l.fault, muscles: [muscle], byMuscle })) : drillsFor(guides, { muscles: [muscle], byMuscle }))
    .filter((p, i, a) => a.findIndex((x) => x.guide.id === p.guide.id) === i)
    .filter((p) => !role || p.role === role);
  return (
    <div className="rounded-[18px] border border-[#7A00FF]/60 bg-[#071027] p-3 flex flex-col gap-2.5 shadow-[0_0_18px_rgba(122,0,255,.25)]">
      <div className="flex items-start gap-2">
        <div className="flex-1">
          <div className="font-metric text-[20px] font-bold text-[#c9a6ff]">{m.n}</div>
          <div className="text-[12px] text-[#8ea3cf]">{m.sci} · {m.g}</div>
        </div>
        <button type="button" onClick={onClose} className="text-[13px] text-[#8ea3cf] underline">Close</button>
      </div>
      {mine.length > 0 && (
        <div className="rounded-xl border border-[#FF4D00]/60 bg-[#FF4D00]/10 px-3 py-2 text-[13px]">
          {mine.map((l) => <div key={l.fault}><b className="text-white">{l.name}</b> <span className="text-[#ffb38a]">· limiter · {ROLE_WORD[l.muscles.find((x) => x.idx === muscle)!.role].toLowerCase()} muscle</span></div>)}
        </div>
      )}
      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1"><span className={LBL}>Show</span>
          <select className={SELECT} value={show} onChange={(e) => setShow(e.target.value as 'mine' | 'all')}>
            {mine.length > 0 && <option value="mine">For my limiter</option>}
            <option value="all">Every drill for it</option>
          </select>
        </label>
        <label className="flex flex-col gap-1"><span className={LBL}>Role</span>
          <select className={SELECT} value={role} onChange={(e) => setRole(Number(e.target.value) as 0 | 1 | 2 | 3)}>
            <option value={0}>Any role</option><option value={1}>Primary</option><option value={2}>Secondary</option><option value={3}>Stabilizer</option>
          </select>
        </label>
      </div>
      <div className={LBL}>{picks.length} drills & exercises</div>
      <div className="flex flex-col gap-1.5 max-h-[420px] overflow-y-auto pr-1">
        {picks.map((p) => <Row key={p.guide.id} g={p.guide} stage={stage} sub={p.role ? ROLE_WORD[p.role].toLowerCase() : undefined} onClick={() => onCard(p.guide)} />)}
        {!picks.length && <div className="text-[13px] text-[#8ea3cf]">No approved drill works this muscle{role ? ` as ${ROLE_WORD[role].toLowerCase()}` : ''}.</div>}
      </div>
    </div>
  );
}

function DrillSearch({ data, guides, limiters, byMuscle, stage, fault, onFault, onCard }: {
  data: ScanData; guides: Guide[]; limiters: Limiter[]; byMuscle: Map<number, Map<string, 1 | 2 | 3>>; stage: string | null;
  fault: string | null; onFault: (f: string | null) => void; onCard: (g: Guide) => void;
}) {
  const [q, setQ] = useState('');
  const [kind, setKind] = useState<'all' | 'drills' | 'exercises'>('all');
  const lim = limiters.find((l) => l.fault === fault) ?? null;
  const tied = lim ? lim.muscles.filter((m) => m.role <= 2) : [];
  const [mus, setMus] = useState<number[]>([]);
  useEffect(() => { setMus([]); }, [fault]);
  const picks = drillsFor(guides, { fault, kind, q, muscles: mus, byMuscle });
  const toggle = (i: number) => setMus((cur) => (cur.includes(i) ? cur.filter((x) => x !== i) : [...cur, i]));
  return (
    <div className="max-w-[720px] flex flex-col gap-3">
      <label className="flex items-center gap-2 h-12 rounded-[14px] border border-[#2D7BFF]/50 bg-[#071027] px-3">
        <Search className="w-4 h-4 text-[#8ea3cf]" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search drills and exercises" aria-label="Search drills and exercises" className="flex-1 bg-transparent outline-none text-[15px] text-white placeholder:text-[#6f84ad]" />
      </label>
      <div className="grid grid-cols-[1.2fr_1fr] gap-2">
        <label className="flex flex-col gap-1"><span className={LBL}>1 · My limiter</span>
          <select className={`${SELECT} ${lim ? '!border-[#FF4D00] text-[#ffd0b8]' : ''}`} value={fault ?? ''} onChange={(e) => onFault(e.target.value || null)}>
            <option value="">Any</option>
            {limiters.map((l) => <option key={l.fault} value={l.fault}>{l.name}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1"><span className={LBL}>Type</span>
          <select className={SELECT} value={kind} onChange={(e) => setKind(e.target.value as typeof kind)}>
            <option value="all">Drills & exercises</option><option value="drills">Drills</option><option value="exercises">Exercises</option>
          </select>
        </label>
      </div>
      {tied.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <span className={LBL}>2 · Muscles tied to it</span>
          <div className="flex flex-wrap gap-1.5">
            {tied.map((m) => <Chip key={m.idx} tone="b" on={mus.includes(m.idx)} onClick={() => toggle(m.idx)}>{data.muscles[m.idx].n}</Chip>)}
          </div>
        </div>
      )}
      <div className="flex items-center justify-between">
        <span className={LBL}>{lim ? 'Your drills & exercises' : 'Drills & exercises'} · {picks.length}</span>
        {(q || fault || mus.length || kind !== 'all') && <button type="button" onClick={() => { setQ(''); onFault(null); setMus([]); setKind('all'); }} className="text-[13px] text-[#4D8DFF]">Clear filters</button>}
      </div>
      <div className="flex flex-col gap-1.5">
        {picks.slice(0, 120).map((p) => <Row key={p.guide.id} g={p.guide} stage={stage} sub={p.role ? ROLE_WORD[p.role].toLowerCase() : undefined} onClick={() => onCard(p.guide)} />)}
        {!picks.length && <div className="text-[13px] text-[#8ea3cf]">No approved drill matches these filters.</div>}
      </div>
    </div>
  );
}
