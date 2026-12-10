// PROVEN guided assessment: the administered process, one step at a time, full screen.
// Check-in → screening → every station (setup → explain → practice → record → result → rest)
// → close. The Lab workspace stays behind it as the analysis engine and is only shown on request.
import { useEffect, useMemo, useRef, useState } from 'react';
import { session, useSession } from '../session';
import type { Gate, Readiness, Session } from '../session';
import { useFlowFromStore } from '../flowStore';
import { CAMERAS, testById } from '../battery';
import { BODY_STEPS } from '../bodySteps';
import { dose, scoreOf, useProtocols, SCREEN_ITEMS, SCREEN_FALLBACK, CUE_SCALE } from '../protocols';
import { STATION_CUES, SCREEN_CUES, READINESS_SAY } from '../cues';
import { linkRecording, openSession, saveAssessment, saveScreens, syncAttempts, syncSession, useCloud } from '../cloud';
import { uploadVideo } from '../../athlete/api';
import { laneSetup, reloadStations, StationSetup, stationsFor, useStations, ZonesView } from '../LaneStation';
import type { Me } from '../../athlete/api';

/** Every recording saves itself: coach's private library, filed under the athlete (their Videos tab). */
type Saved = { state: 'saving' | 'saved' | 'failed'; videoId?: string; err?: string };
const saves = new Map<string, Saved>();
const saveSubs = new Set<() => void>();
const setSave = (k: string, v: Saved) => { saves.set(k, v); saveSubs.forEach((f) => f()); };
function useSave(k: string | null): Saved | null {
  const [, tick] = useState(0);
  useEffect(() => { const f = () => tick((n) => n + 1); saveSubs.add(f); return () => { saveSubs.delete(f); }; }, []);
  return k ? saves.get(k) ?? null : null;
}
async function autosave(coach: { userId: string; profileId: string; name: string }, file: File, athleteId: string | null, drill: string, title: string) {
  setSave(file.name, { state: 'saving' });
  try {
    const me = { userId: coach.userId, profileId: coach.profileId, role: 'coach', name: coach.name, athlete: null, coaches: [], heightM: null } as unknown as Me;
    const v = await uploadVideo(me, { blob: file, drill, title, library: 'private', shareWith: null, view: 'side', recorded: true, athleteId, recordedOn: new Date().toISOString().slice(0, 10) });
    setSave(file.name, { state: 'saved', videoId: v.id });
  } catch (e) { setSave(file.name, { state: 'failed', err: (e as Error).message }); }
}
import { parseHeight } from '../analysis';
import { Recorder } from './Recorder';
import { watch } from './liveDetect';
import type { Segment } from './Recorder';

const BTN = 'h-14 w-full rounded-xl bg-[#FF7A1A] text-black text-[17px] font-black disabled:opacity-40';
const BTN2 = 'h-12 w-full rounded-xl border border-[#2A3A56] bg-[#111E33] text-white text-[15px] font-bold disabled:opacity-40';

function Shell({ stage, title, children, onWorkspace, onExit }: { stage: string; title: string; children: React.ReactNode; onWorkspace: () => void; onExit: () => void }) {
  const s = useSession();
  const [paused, setPaused] = useState(false);
  const stages = ['Check-in', 'Screening', 'Stations', 'Close'];
  const at = { checkin: 0, screening: 1, testing: 2, review: 3, report: 3 }[s.stage];
  return (
    <div className="fixed inset-0 z-50 bg-[#070D18] text-white flex flex-col">
      <div className="flex items-center gap-3 px-4 h-12 border-b border-[#1C2A42]">
        <button type="button" onClick={onExit} className="text-[#FF9A4A] text-[15px] font-semibold">‹ Exit</button>
        <span className="flex-1 text-center text-[13px] text-[#8A9AB5] truncate">{s.athlete || 'Assessment'}</span>
        <button type="button" onClick={onWorkspace} className="text-[12px] text-[#8A9AB5] underline">Workspace</button>
        {s.stage !== 'report' && <button type="button" onClick={() => setPaused(true)} className="h-9 px-4 rounded-full border border-[#2A3A56] text-[14px] font-bold">❚❚ Pause</button>}
      </div>
      <div className="flex gap-1 px-4 pt-3">
        {stages.map((x, i) => (
          <div key={x} className="flex-1">
            <div className={`h-1.5 rounded-full ${i < at ? 'bg-[#22D3EE]' : i === at ? 'bg-[#FF7A1A]' : 'bg-[#1C2A42]'}`} />
            <div className={`mt-1 text-[10px] uppercase tracking-widest ${i === at ? 'text-white' : 'text-[#4A5A76]'}`}>{x}</div>
          </div>
        ))}
      </div>
      <div className="flex-1 overflow-y-auto px-4 py-4 md:px-8 md:py-6">
        <div className="max-w-xl lg:max-w-6xl mx-auto flex flex-col gap-4">
          <div>
            <div className="text-[12px] md:text-[13px] uppercase tracking-widest text-[#8A9AB5]">{stage}</div>
            <div className="text-[26px] md:text-[32px] font-black leading-tight">{title}</div>
          </div>
          {/* Tablet landscape: what to say and how on the left, the coach's controls on the right. */}
          <div className="flex flex-col gap-4 lg:grid lg:grid-cols-2 lg:gap-x-10 lg:items-start lg:[&>*:first-child]:row-span-[20] lg:[&>*:not(:first-child)]:col-start-2">
            {children}
          </div>
        </div>
      </div>
      {paused && (
        <div className="absolute inset-0 z-10 bg-black/85 grid place-items-center p-6">
          <div className="max-w-md w-full rounded-2xl border border-[#2A3A56] bg-[#0D1728] p-6 flex flex-col gap-3 text-center">
            <div className="text-[13px] uppercase tracking-widest text-[#8A9AB5]">Paused</div>
            <div className="text-[26px] font-black">Take your time</div>
            <div className="text-[15px] text-[#B8C4D8]">Everything so far is saved. Resume picks up right here: {title}.</div>
            <button type="button" onClick={() => setPaused(false)} className={BTN}>▶ Resume</button>
            <button type="button" onClick={onExit} className={BTN2}>Leave · come back later</button>
            <div className="text-[12px] text-[#8A9AB5]">Later: open {s.athlete || 'the athlete'}’s page → Start Assessment → Resume.</div>
          </div>
        </div>
      )}
    </div>
  );
}

const Say = ({ children }: { children: React.ReactNode }) => (
  <div className="rounded-xl border-l-4 border-[#FF7A1A] bg-[#111E33] px-4 py-3">
    <div className="text-[11px] uppercase tracking-widest text-[#FF9A4A]">Say to the athlete</div>
    <div className="text-[19px] leading-snug mt-1">“{children}”</div>
  </div>
);

function Pick3({ value, labels, onPick, goodFirst }: { value: number | null | undefined; labels: readonly string[]; onPick: (v: number) => void; goodFirst?: boolean }) {
  const tone = (i: number) => (goodFirst ? i === 0 : i === 2) ? 'bg-emerald-500/25 border-emerald-400' : (goodFirst ? i === 2 : i === 0) ? 'bg-red-500/25 border-red-400' : 'bg-amber-500/20 border-amber-400';
  return (
    <div className="grid grid-cols-3 gap-2">
      {labels.map((l, i) => (
        <button key={l} type="button" onClick={() => onPick(i)} className={`min-h-12 px-2 rounded-xl border text-[14px] leading-tight ${value === i ? tone(i) : 'border-[#2A3A56] text-[#B8C4D8]'}`}>{goodFirst ? l : `${i} · ${l}`}</button>
      ))}
    </div>
  );
}

// ── 1. Check-in ───────────────────────────────────────────────────────────
const READINESS: { key: keyof Omit<Readiness, 'note'>; name: string; scale: [string, string, string] }[] = [
  { key: 'sleep', name: 'Sleep last night', scale: ['Good', 'Short', 'Poor'] },
  { key: 'fatigue', name: 'Fatigue', scale: ['Fresh', 'Some', 'High'] },
  { key: 'soreness', name: 'Soreness', scale: ['None', 'Some', 'High'] },
  { key: 'pain', name: 'Pain', scale: ['None', 'Mild', 'Yes'] },
  { key: 'illness', name: 'Recent illness', scale: ['No', 'Recovering', 'Ill now'] },
  { key: 'exertion', name: 'Hard training in last 48 h', scale: ['No', 'Some', 'Yes'] },
];

function CheckIn(p: { onWorkspace: () => void; onExit: () => void }) {
  const s = useSession();
  const c = useCloud();
  const protocols = useProtocols();
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const a = c.athletes.find((x) => x.id === s.athleteId);
  const age = a?.date_of_birth ? Math.floor((Date.now() - Date.parse(a.date_of_birth)) / 31557600000) : null;
  const answered = READINESS.every((q) => s.readiness[q.key] != null);
  const red = s.readiness.pain === 2 || s.readiness.illness === 2;
  const battery = s.plan.filter((id) => id !== 'body');
  const start = async () => {
    setBusy(true); setErr(null);
    try {
      if (c.enabled) {
        const id = await openSession(session.get(), Object.fromEntries(protocols.map((x) => [x.test_key, x.version])));
        session.setCloudId(id);
      }
      session.begin();
      void syncSession(session.get());
    } catch (e) { setErr((e as Error).message); }
    setBusy(false);
  };
  if (step === 0) return (
    <Shell stage="Check-in · 1 of 3" title={`Assessing ${s.athlete || '…'}`} {...p}>
      {!s.athleteId && c.enabled && <div className="rounded-xl bg-red-950/60 px-4 py-3 text-[14px]">Open the assessment from the athlete’s page so it is saved to their file.</div>}
      <div className="rounded-xl bg-[#111E33] px-4 py-3 text-[15px] text-[#B8C4D8]">
        Today: {s.plan.includes('body') ? 'Body Check, ' : ''}6 movement screens, then {battery.length} station{battery.length === 1 ? '' : 's'}:
        <div className="text-white mt-1">{battery.map((id) => testById(id).short).join(' · ') || '—'}</div>
      </div>
      <button type="button" onClick={() => session.setConsent(!s.consent)} className="flex items-start gap-3 text-left rounded-xl border border-[#2A3A56] px-4 py-3">
        <span className={`mt-0.5 w-6 h-6 shrink-0 rounded-md border-2 grid place-items-center ${s.consent ? 'bg-[#22D3EE] border-[#22D3EE] text-black' : 'border-[#4A5A76]'}`}>{s.consent ? '✓' : ''}</span>
        <span className="text-[16px]">{age != null && age < 18 ? 'Parent or guardian consents' : `${s.athlete || 'The athlete'} consents`} to testing and video recording today.</span>
      </button>
      <button type="button" disabled={!s.consent || (c.enabled && !s.athleteId)} onClick={() => setStep(1)} className={BTN}>Next · readiness</button>
    </Shell>
  );
  if (step === 1) return (
    <Shell stage="Check-in · 2 of 3" title="Readiness" {...p}>
      <Say>{READINESS_SAY}</Say>
      {READINESS.map((q) => (
        <div key={q.key} className="flex flex-col gap-1.5">
          <div className="text-[15px] text-[#B8C4D8]">{q.name}</div>
          <Pick3 goodFirst value={s.readiness[q.key]} labels={q.scale} onPick={(v) => session.setReadiness({ [q.key]: v })} />
        </div>
      ))}
      <input value={s.readiness.note} onChange={(e) => session.setReadiness({ note: e.target.value })} placeholder="Note: where it hurts, what changed" className="h-12 px-3 rounded-xl bg-[#0D1728] border border-[#2A3A56] text-[15px]" />
      <button type="button" disabled={!answered} onClick={() => setStep(2)} className={BTN}>Next · decision</button>
      <button type="button" onClick={() => setStep(0)} className="text-[14px] text-[#8A9AB5]">‹ Back</button>
    </Shell>
  );
  return (
    <Shell stage="Check-in · 3 of 3" title="Your decision" {...p}>
      {red ? <div className="rounded-xl bg-red-950/60 border border-red-500 px-4 py-3 text-[15px]">Pain or illness reported. Don’t run maximal tests unless you have cleared it.</div>
        : <div className="rounded-xl bg-emerald-950/40 border border-emerald-600 px-4 py-3 text-[15px]">Readiness is fine to test.</div>}
      {(['proceed', 'modify', 'defer'] as Gate[]).map((g) => (
        <button key={g} type="button" onClick={() => session.setGate(g)} className={`text-left rounded-xl border px-4 py-3 ${s.gate === g ? 'border-[#FF7A1A] bg-[#FF7A1A]/15' : 'border-[#2A3A56]'}`}>
          <div className="text-[17px] font-bold capitalize">{g}</div>
          <div className="text-[13px] text-[#8A9AB5]">{g === 'proceed' ? 'Run the full plan.' : g === 'modify' ? 'Leave some stations out today.' : 'No testing today. Readiness is kept.'}</div>
        </button>
      ))}
      {s.gate === 'modify' && (
        <div className="flex flex-col gap-2">
          {[...new Set([...battery, ...s.plan])].filter((id) => id !== 'body').map((id) => (
            <button key={id} type="button" onClick={() => session.togglePlan(id)} className="flex items-center justify-between rounded-xl border border-[#2A3A56] px-4 py-2.5 text-[15px]">
              {testById(id).name}<span className={s.plan.includes(id) ? 'text-[#22D3EE]' : 'text-[#4A5A76]'}>{s.plan.includes(id) ? 'On' : 'Off'}</span>
            </button>
          ))}
        </div>
      )}
      {err && <div className="text-red-400 text-[14px]">{err}</div>}
      {s.gate === 'defer'
        ? <button type="button" onClick={p.onExit} className={BTN2}>End · no testing today</button>
        : <button type="button" disabled={!s.gate || busy} onClick={() => void start()} className={BTN}>{busy ? 'Starting…' : 'Start · movement screening'}</button>}
      <button type="button" onClick={() => setStep(1)} className="text-[14px] text-[#8A9AB5]">‹ Back</button>
    </Shell>
  );
}


type ScanPoint = { x: number; y: number; visibility?: number };
const scanViews = ['Front', 'Right', 'Back', 'Left'] as const;
type ScanView = typeof scanViews[number];
type ScanReading = Record<string, number>;
function MarkerlessScan({ onComplete }: { onComplete: (summary: string) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [active, setActive] = useState(false);
  const [error, setError] = useState('');
  const [pose, setPose] = useState<ScanPoint[]>([]);
  const [size, setSize] = useState({ w: 640, h: 480 });
  const [view, setView] = useState<ScanView>('Front');
  const [results, setResults] = useState<Partial<Record<ScanView, ScanReading>>>({});
  const [progress, setProgress] = useState(0);
  const capture = useRef<{ view: ScanView; start: number; rows: ScanReading[] } | null>(null);
  const [capturing, setCapturing] = useState(false);
  const viewRef = useRef(view);
  viewRef.current = view;
  useEffect(() => {
    if (!active) return;
    let alive = true, stream: MediaStream | undefined, stop: (() => void) | undefined;
    void (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } } });
        if (!alive) { stream.getTracks().forEach(t => t.stop()); return; }
        const v = video.current!;
        v.srcObject = stream; await v.play();
        if (!alive) return;
        setSize({ w: v.videoWidth, h: v.videoHeight });
        stop = watch(v, true, () => {}, points => {
          if (!alive) return;
          setPose(points ?? []);
          const job = capture.current;
          if (!job) return;
          const elapsed = performance.now() - job.start;
          const good = (i: number) => !!points?.[i] && (points[i].visibility ?? 0) >= .65 && points[i].x > .01 && points[i].x < .99 && points[i].y > .01 && points[i].y < .99;
          const pt = (i: number) => ({ x: points![i].x * v.videoWidth, y: points![i].y * v.videoHeight });
          const mid = (a: number, b: number) => ({ x: (pt(a).x + pt(b).x)/2, y: (pt(a).y + pt(b).y)/2 });
          const vertical = (a: {x:number;y:number}, b: {x:number;y:number}) => Math.atan2(Math.abs(a.x-b.x), Math.abs(a.y-b.y))*180/Math.PI;
          const level = (a: number,b: number) => Math.atan2(Math.abs(pt(a).y-pt(b).y), Math.abs(pt(a).x-pt(b).x))*180/Math.PI;
          const row: ScanReading = {};
          if (job.view === 'Front' || job.view === 'Back') {
            if ([11,12,23,24,25,26,27,28].every(good)) {
              row['Shoulder tilt'] = level(11,12); row['Pelvic tilt'] = level(23,24);
              row['Trunk inclination'] = vertical(mid(11,12),mid(23,24));
              row['Left shank inclination'] = vertical(pt(25),pt(27)); row['Right shank inclination'] = vertical(pt(26),pt(28));
            }
          } else {
            const ids = job.view === 'Right' ? [12,24,26,28] : [11,23,25,27];
            if (ids.every(good)) {
              row['Trunk inclination'] = vertical(pt(ids[0]),pt(ids[1]));
              row['Shank inclination'] = vertical(pt(ids[2]),pt(ids[3]));
            }
          }
          if (Object.keys(row).length && Object.values(row).every(Number.isFinite)) job.rows.push(row);
          setProgress(Math.min(100, elapsed/50));
          if (elapsed >= 5000) {
            capture.current = null; setCapturing(false);
            if (job.rows.length < 15) { setError('Insufficient visible landmarks. Reposition and repeat this view.'); return; }
            const reading: ScanReading = {};
            for (const k of Object.keys(job.rows[0])) {
              const a = job.rows.map(r => r[k]).sort((a,b)=>a-b);
              reading[k] = Math.round(a[Math.floor(a.length/2)]*10)/10;
            }
            setResults(old => ({ ...old, [job.view]: reading }));
          }
        });
      } catch (e) { if (alive) { setError((e as Error).message); setActive(false); } }
    })();
    return () => { alive = false; stop?.(); stream?.getTracks().forEach(t=>t.stop()); capture.current = null; };
  }, [active]);
  const edges = [[11,12],[11,13],[13,15],[12,14],[14,16],[11,23],[12,24],[23,24],[23,25],[25,27],[24,26],[26,28],[27,31],[28,32]];
  return <div className="rounded-xl border border-[#2A3A56] bg-[#0D1728] p-4 flex flex-col gap-3">
    <div className="font-black text-xl">Markerless Bio Scan</div>
    <div className="text-sm text-[#8A9AB5]">Four views · fixed level camera · one athlete · full body visible. Projected 2D angles, not a clinical diagnosis.</div>
    <div className="grid grid-cols-4 gap-2">{scanViews.map(v=><button type="button" key={v} disabled={capturing} onClick={()=>setView(v)} className={'rounded-lg border p-2 text-sm '+(view===v?'border-[#FF7A1A]':'border-[#2A3A56]')}>{v}{results[v]?' ✓':''}</button>)}</div>
    {active && <div className="relative bg-black" style={{aspectRatio:size.w/size.h}}>
      <video ref={video} muted playsInline className="absolute inset-0 w-full h-full object-contain"/>
      <svg viewBox={`0 0 ${size.w} ${size.h}`} className="absolute inset-0 w-full h-full pointer-events-none">
        {edges.map(([a,b])=>pose[a]&&pose[b]&&(pose[a].visibility??0)>=.65&&(pose[b].visibility??0)>=.65?<line key={a+'-'+b} x1={pose[a].x*size.w} y1={pose[a].y*size.h} x2={pose[b].x*size.w} y2={pose[b].y*size.h} stroke="#22D3EE" strokeWidth="3"/>:null)}
        {pose.map((p,i)=>(p.visibility??0)>=.65?<circle key={i} cx={p.x*size.w} cy={p.y*size.h} r="4" fill="#FF7A1A"/>:null)}
      </svg>
    </div>}
    {error && <div role="alert" className="text-red-300 text-sm">{error}</div>}
    {!active ? <button type="button" className={BTN2} onClick={()=>{setError('');setActive(true);}}>Enable camera</button> : <>
      <button type="button" className={BTN2} disabled={capturing || !pose.length} onClick={()=>{setError('');setProgress(0);capture.current={view:viewRef.current,start:performance.now(),rows:[]};setCapturing(true);}}> {capturing?`Scanning ${Math.round(progress)}%`:`Capture ${view} · 5 seconds`}</button>
      <button type="button" className={BTN2} onClick={()=>{setActive(false);setCapturing(false);setPose([]);}}>Stop camera</button>
    </>}
    {scanViews.map(v=>results[v]&&<div key={v} className="border-t border-[#2A3A56] pt-2"><div className="font-bold">{v}</div>{Object.entries(results[v]!).map(([k,n])=><div key={k} className="flex justify-between text-sm"><span>{k}</span><span>{n.toFixed(1)}°</span></div>)}</div>)}
    <button type="button" className={BTN} disabled={capturing || !scanViews.every(v=>results[v])} onClick={()=>{setActive(false);setPose([]);onComplete('Markerless 2D scan (coach-selected views): '+JSON.stringify(results));}}>Accept scan measurements</button>
  </div>;
}

// ── 2. Screening: one screen per page ─────────────────────────────────────
function Screening(p: { onWorkspace: () => void; onExit: () => void }) {
  const s = useSession();
  const protocols = useProtocols();
  const list = useMemo(() => {
    const db = protocols.filter((x) => x.stage === 'screen');
    return db.length ? db.map((x) => ({ key: x.test_key, name: x.name, setup: x.setup ?? '', focus: x.joint_focus ?? '' })) : SCREEN_FALLBACK.map((x) => ({ key: x.test_key, name: x.name, setup: x.setup, focus: '' }));
  }, [protocols]);
  const [i, setI] = useState(() => Math.max(0, list.findIndex((x) => !s.screens[x.key])));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const last = i >= list.length;
  const sc = last ? null : s.screens[list[i].key];
  const done = !!sc && (!!sc.deferred || SCREEN_ITEMS.every((it) => sc.scores[it.key] != null));
  const finish = async () => {
    setBusy(true); setErr(null);
    try { await saveScreens(session.get(), SCREEN_ITEMS, Object.fromEntries(list.map((x) => [x.key, x.name]))); session.toTesting(); await syncSession(session.get()); }
    catch (e) { setErr((e as Error).message); }
    setBusy(false);
  };
  if (last) return (
    <Shell stage="Screening · done" title="Cue responsiveness" {...p}>
      <div className="text-[15px] text-[#B8C4D8]">Across all six screens: when you gave a cue, how fast did {s.athlete || 'the athlete'} change the movement?</div>
      <Pick3 value={s.cue} labels={CUE_SCALE} onPick={(v) => session.setCue(v)} />
      {err && <div className="text-red-400 text-[14px]">{err}</div>}
      <button type="button" disabled={s.cue == null || busy} onClick={() => void finish()} className={BTN}>{busy ? 'Saving…' : 'Save screening · start the stations'}</button>
      <button type="button" onClick={() => setI(list.length - 1)} className="text-[14px] text-[#8A9AB5]">‹ Back</button>
    </Shell>
  );
  const x = list[i];
  return (
    <Shell stage={`Screen ${i + 1} of ${list.length}`} title={x.name} {...p}>
      <div className="flex flex-col gap-3"><Say>{SCREEN_CUES[x.key] ?? x.setup}</Say>{x.key === 'scr_posture' && <MarkerlessScan onComplete={summary => session.setScreen(x.key, { note: summary })} />}</div>
      <div className="text-[14px] text-[#8A9AB5]"><span className="text-white">How:</span> {x.setup}{x.focus ? <><br /><span className="text-white">Watch:</span> {x.focus}</> : null}</div>
      {SCREEN_ITEMS.map((it) => (
        <div key={it.key} className="flex flex-col gap-1.5">
          <div className="text-[15px] text-[#B8C4D8]">{it.name}</div>
          <Pick3 value={sc?.scores[it.key]} labels={it.scale} onPick={(v) => session.setScreen(x.key, { scores: { [it.key]: v }, deferred: null })} />
        </div>
      ))}
      <input value={sc?.note ?? ''} onChange={(e) => session.setScreen(x.key, { note: e.target.value })} placeholder="Scan evidence and coach notes" className="h-12 px-3 rounded-xl bg-[#0D1728] border border-[#2A3A56] text-[15px]" />
      <button type="button" disabled={!done} onClick={() => setI(i + 1)} className={BTN}>Next screen</button>
      <div className="flex justify-between">
        <button type="button" onClick={() => (i > 0 ? setI(i - 1) : null)} className="text-[14px] text-[#8A9AB5]">{i > 0 ? '‹ Back' : ''}</button>
        <button type="button" onClick={() => { const why = prompt('Why can’t this screen be done today?'); if (why) { session.setScreen(x.key, { deferred: why }); setI(i + 1); } }} className="text-[14px] text-[#8A9AB5] underline">Can’t do it today</button>
      </div>
    </Shell>
  );
}

// ── 3. Stations ────────────────────────────────────────────────────────────
type StationStep = 'setup' | 'lane' | 'explain' | 'practice' | 'record' | 'result' | 'rest';

/** The tablet's camera, live, for taking the station's cone picture (same settings as the attempts). */
function LiveCamera({ onVideo }: { onVideo: (v: HTMLVideoElement | null) => void }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    let stream: MediaStream | null = null, live = true;
    void navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 120 } } })
      .then(async (s) => { if (!live) { s.getTracks().forEach((t) => t.stop()); return; } stream = s; const v = ref.current!; v.srcObject = s; await v.play(); onVideo(v); })
      .catch((e) => setErr(`Camera not available: ${(e as Error).message}`));
    return () => { live = false; stream?.getTracks().forEach((t) => t.stop()); onVideo(null); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return <>{err && <div className="fixed bottom-4 left-4 right-4 z-[60] rounded-lg bg-red-950 text-red-200 px-3 py-2">{err}</div>}<video ref={ref} muted playsInline className="fixed -left-[9999px] w-px h-px" /></>;
}

function Station(p: { onWorkspace: () => void; onExit: () => void }) {
  const s = useSession();
  const f = useFlowFromStore();
  useProtocols();
  const t = f?.test ?? testById(s.plan[s.current]);
  const isBody = t.kind === 'body';
  const d = dose(t.id);
  const cue = STATION_CUES[t.id];
  const attempts = s.attempts[t.id] ?? [];
  const [step, setStep] = useState<StationStep>(attempts.length ? 'rest' : 'setup');
  const [checks, setChecks] = useState<number[]>([]);
  const [clip, setClip] = useState<string | null>(null);
  const lane = laneSetup(t.id);
  const laneStations = stationsFor(useStations(), t.id);
  const [cam, setCam] = useState<HTMLVideoElement | null>(null);
  const cloud = useCloud();
  const [now, setNow] = useState(Date.now());
  // New station → start at its setup.
  useEffect(() => { setStep((s.attempts[t.id] ?? []).length ? 'rest' : 'setup'); setChecks([]); }, [t.id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (step !== 'rest') return; const id = setInterval(() => setNow(Date.now()), 500); return () => clearInterval(id); }, [step]);
  const title = isBody ? 'Body Check' : t.name;
  const stage = isBody ? 'Body Check' : `Station ${s.current + 1} of ${s.plan.length} · attempt ${Math.min(attempts.length + 1, d.target)} of ${d.target}`;
  const setup = isBody
    ? ['Phone on a tripod, sideways, waist high, about 7 m from the lane', 'Two cones 10 m apart in the lane (they give the height scale)', 'Athlete in fitted clothes, shoes on, standing between the cones', 'Whole body and both cones in view']
    : cue?.setup ?? [CAMERAS[t.camera].where];
  const script: Segment[] | undefined = isBody ? BODY_STEPS.map((m) => ({ label: m.name, say: m.say, how: m.how, prep: m.prep, secs: m.secs, reps: m.reps })) : undefined;

  if (step === 'setup') return (
    <Shell stage={stage} title={title} {...p}>
      <div className="text-[15px] text-[#B8C4D8]">Set up the station. Tick each one.</div>
      {setup.map((line, k) => (
        <button key={k} type="button" onClick={() => setChecks((c) => (c.includes(k) ? c.filter((x) => x !== k) : [...c, k]))} className="flex items-start gap-3 text-left rounded-xl border border-[#2A3A56] px-4 py-3">
          <span className={`mt-0.5 w-6 h-6 shrink-0 rounded-md border-2 grid place-items-center ${checks.includes(k) ? 'bg-[#22D3EE] border-[#22D3EE] text-black' : 'border-[#4A5A76]'}`}>{checks.includes(k) ? '✓' : ''}</span>
          <span className="text-[16px]">{line}</span>
        </button>
      ))}
      {isBody && <div className="text-[13px] text-[#8A9AB5]">No cones? Tick it anyway: height then comes from the athlete’s profile and is marked as not measured.</div>}
      {lane && (laneStations.length ? (
        <div className="flex items-center gap-3 rounded-xl border border-emerald-500/40 bg-emerald-950/30 px-4 py-3">
          <span className="text-emerald-300 text-[18px]">✓</span>
          <span className="flex-1 text-[15px]">Lane set up: {laneStations[0].name}</span>
          <button type="button" onClick={() => setStep('lane')} className="text-[14px] text-[#8A9AB5] underline">Set up again</button>
        </div>
      ) : (
        <div className="flex flex-col gap-2 rounded-xl border border-amber-500/50 bg-amber-950/30 px-4 py-3">
          <span className="text-[15px] text-amber-100">Set up the lane: with the camera on the tripod and the cones out, take the camera’s view and tap every cone with its distance. Times, distances and zones are measured on it.</span>
          <button type="button" onClick={() => setStep('lane')} className={BTN2}>Set up the lane</button>
        </div>
      ))}
      <button type="button" disabled={checks.length < setup.length} onClick={() => setStep(isBody ? 'explain' : 'explain')} className={BTN}>Station is set</button>
      <button type="button" onClick={() => { if (confirm(`Skip ${title} today?`)) { session.skip(t.id); void syncSession(session.get()); } }} className="text-[14px] text-[#8A9AB5] underline">Skip this station today</button>
    </Shell>
  );
  if (step === 'lane' && lane) return (
    <>
      <LiveCamera onVideo={setCam} />
      <StationSetup setup={lane} testId={t.id} videoEl={() => cam} hasVideo={!!cam} loadClip={() => undefined} onClose={() => setStep('setup')} onSaved={() => { void reloadStations().then(() => setStep('setup')); }} />
    </>
  );
  if (step === 'explain') return (
    <Shell stage={stage} title={title} {...p}>
      {isBody ? (
        <>
          <Say>We’re going to do six short movements in one recording. I’ll call each one. Listen for the beep: it means start, the low beep means stop.</Say>
          <ol className="flex flex-col gap-2">
            {BODY_STEPS.map((m, k) => <li key={m.name} className="rounded-xl bg-[#111E33] px-4 py-2.5"><span className="text-[#FF9A4A] font-bold mr-2">{k + 1}</span><span className="text-[16px] font-bold">{m.name}</span><div className="text-[13px] text-[#8A9AB5]">{m.how} · {m.reps ? `${m.reps} reps` : `${m.secs} s`}</div></li>)}
          </ol>
        </>
      ) : (
        <>
          <Say>{cue?.say ?? 'Give your best effort on every attempt.'}</Say>
          <div className="text-[14px] text-[#8A9AB5]">Demonstrate once. The best of {d.target} attempts counts{d.rule ? `: ${d.rule.toLowerCase()}` : ''}. Rest {Math.round(d.rest_s / 60)} min between attempts.</div>
        </>
      )}
      <button type="button" onClick={() => setStep(isBody ? 'record' : 'practice')} className={BTN}>{isBody ? 'Athlete is ready · record' : 'Explained · practice rep'}</button>
    </Shell>
  );
  if (step === 'practice') return (
    <Shell stage={stage} title="Practice rep" {...p}>
      <Say>One practice at about 80%. It doesn’t count.</Say>
      <div className="text-[15px] text-[#B8C4D8]">Watch the practice. Correct the set-up if needed, then record the first scored attempt.</div>
      <button type="button" onClick={() => setStep('record')} className={BTN}>Practice done · record attempt {attempts.length + 1}</button>
    </Shell>
  );
  if (step === 'record') return (
    <Recorder
      title={`${s.athlete} · ${title}${isBody ? '' : ` · attempt ${attempts.length + 1}`}`}
      athlete={s.athlete.split(' ')[0]}
      whole={isBody || t.kind === 'jump'}
      script={script}
      goLine={cue?.go}
      maxSecs={isBody ? 120 : cue?.maxSecs ?? 12}
      fileName={`${t.id}-${(s.athlete || 'athlete').replace(/\s+/g, '-').toLowerCase()}-a${attempts.length + 1}`}
      onCancel={() => setStep(attempts.length ? 'rest' : 'practice')}
      onDone={(file) => {
        window.dispatchEvent(new CustomEvent('proven:load-file', { detail: file }));
        setClip(file.name);
        if (cloud.coach) void autosave(cloud.coach, file, s.athleteId, isBody ? 'Body Check' : t.short, `${s.athlete} · ${title}${isBody ? '' : ` · attempt ${attempts.length + 1}`}`);
        setStep('result');
      }}
    />
  );
  if (step === 'result') return <Result f={f} s={s} title={title} stage={stage} clip={clip} testId={t.id} onRetake={() => setStep('record')} onKept={() => setStep('rest')} {...p} />;
  // rest (after a kept attempt) or station complete
  const left = s.restUntil ? Math.max(0, Math.ceil((s.restUntil - now) / 1000)) : 0;
  return (
    <Shell stage={stage} title={`${title} · rest`} {...p}>
      <div className="rounded-xl bg-[#111E33] px-4 py-3">
        {attempts.map((a) => (
          <div key={a.n} className={`flex items-center gap-3 py-1 text-[16px] ${a.valid ? '' : 'line-through text-[#4A5A76]'}`}>
            <span className="text-[#8A9AB5] w-8">#{a.n}</span>
            <span className="flex-1 font-bold">{fmt(scoreOf(t.id, a.report.data as Record<string, unknown>))}</span>
            {s.results[t.id]?.savedAt === a.savedAt && <span className="text-[11px] px-2 py-0.5 rounded bg-[#22D3EE]/20 text-[#22D3EE]">best</span>}
            <button type="button" onClick={() => { session.setValid(t.id, a.n, !a.valid); void syncAttempts(session.get(), t.id); }} className="text-[12px] text-[#8A9AB5] underline">{a.valid ? 'invalid' : 'valid'}</button>
          </div>
        ))}
      </div>
      {left > 0 && <div className="text-center"><div className="text-[13px] uppercase tracking-widest text-amber-300">Rest</div><div className="text-[64px] font-black leading-none">{Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}</div></div>}
      <Say>{left > 0 ? 'Walk back and recover. Full effort on the next one.' : cue?.say ?? 'Ready for the next one.'}</Say>
      <button type="button" onClick={() => setStep('record')} className={BTN}>{left > 0 ? `Record attempt ${attempts.length + 1} (rest not over)` : `Record attempt ${attempts.length + 1}`}</button>
      <button type="button" onClick={() => { session.nextStation(); void syncSession(session.get()); }} className={BTN2}>End this station · next</button>
    </Shell>
  );
}
const fmt = (v: number | null) => (v == null ? '—' : Math.abs(v) >= 10 ? v.toFixed(1) : v.toFixed(2));

/** The analysis of the clip just recorded: progress, a calibration question if needed, then keep or retake. */
function Result({ f, s, title, stage, clip, testId, onRetake, onKept, onWorkspace, onExit }: { f: ReturnType<typeof useFlowFromStore>; s: Session; title: string; stage: string; clip: string | null; testId: string; onRetake: () => void; onKept: () => void; onWorkspace: () => void; onExit: () => void }) {
  const p = { onWorkspace, onExit };
  const saved = useSave(clip);
  const savedLine = saved && (
    <div className={`text-[14px] ${saved.state === 'saved' ? 'text-[#22D3EE]' : saved.state === 'failed' ? 'text-red-400' : 'text-[#8A9AB5]'}`}>
      {saved.state === 'saved' ? `✓ Video saved to ${s.athlete || 'the athlete'}’s videos (your private library)` : saved.state === 'failed' ? `Video not saved: ${saved.err}` : 'Saving the video…'}
    </div>
  );
  /** Kept: once the attempt is in the database, link its video to it. */
  const keep = () => {
    const n = (s.attempts[testId] ?? []).length + 1;
    f?.accept();
    onKept();
    const t0 = Date.now();
    const tryLink = () => {
      const cur = session.get();
      const a = (cur.attempts[testId] ?? []).find((x) => x.n === n);
      const v = clip ? saves.get(clip) : null;
      if (a?.attemptId && v?.state === 'saved' && cur.cloudId) { void linkRecording(cur.cloudId, a.attemptId, v.videoId!, clip!); return; }
      if (Date.now() - t0 < 120000 && v?.state !== 'failed') setTimeout(tryLink, 2000);
    };
    tryLink();
  };
  if (!f) return <Shell stage={stage} title="Loading…" {...p}><div /></Shell>;
  const pct = f.posePct;
  if (f.failure) return (
    <Shell stage={stage} title="That clip didn’t work" {...p}>
      <div className="rounded-xl bg-red-950/60 border border-red-600 px-4 py-3 text-[15px]">{f.failure}</div>
      <button type="button" onClick={onRetake} className={BTN}>Record it again</button>
      <button type="button" onClick={onWorkspace} className={BTN2}>Fix it in the workspace</button>
    </Shell>
  );
  if (f.calNeeded && !f.calSkipped && f.phase !== 'report') return (
    <Shell stage={stage} title="Scale needed" {...p}>
      <div className="text-[15px] text-[#B8C4D8]">PROVEN couldn’t find the cones or lines in this clip to set the scale.</div>
      <button type="button" onClick={f.skipCalibration} className={BTN}>Use {s.athlete || 'the athlete'}’s height on file</button>
      <button type="button" onClick={onWorkspace} className={BTN2}>Mark the cones myself (workspace)</button>
      <button type="button" onClick={onRetake} className="text-[14px] text-[#8A9AB5] underline">Record again with the cones in view</button>
    </Shell>
  );
  if (f.phase !== 'report' || !f.report) return (
    <Shell stage={stage} title="Analysing…" {...p}>
      <div className="h-3 rounded-full bg-[#1C2A42] overflow-hidden"><div className="h-full bg-[#22D3EE] transition-all" style={{ width: `${Math.round(pct ?? 5)}%` }} /></div>
      <div className="text-[15px] text-[#B8C4D8]">{f.actions.length ? f.actions[f.actions.length - 1].label : 'Finding the athlete in the clip'}{pct != null ? ` · ${Math.round(pct)}%` : ''}</div>
      <div className="text-[13px] text-[#8A9AB5]">The athlete can rest. This takes under a minute.</div>
      {savedLine}
      {f.canAnalyzeNow && <button type="button" onClick={f.kickOff} className={BTN2}>Start the analysis</button>}
    </Shell>
  );
  const r = f.report;
  const errors = r.flags.filter((x) => x.level === 'error');
  return (
    <Shell stage={stage} title={`${title} · result`} {...p}>
      <div className="grid grid-cols-2 gap-2">
        {r.metrics.slice(0, 6).map((m) => (
          <div key={m.label} className="rounded-xl bg-[#111E33] px-3 py-2.5">
            <div className="text-[11px] text-[#8A9AB5] leading-tight">{m.label}</div>
            <div className="text-[20px] font-black">{m.value}</div>
          </div>
        ))}
      </div>
      <ZonesView zones={r.zones} />
      {r.flags.length > 0 && (
        <div className="flex flex-col gap-1.5">
          {r.flags.slice(0, 4).map((x, k) => <div key={k} className={`rounded-lg px-3 py-2 text-[14px] ${x.level === 'error' ? 'bg-red-950/60 text-red-200' : 'bg-amber-950/50 text-amber-100'}`}>{x.message}</div>)}
        </div>
      )}
      {savedLine}
      <button type="button" onClick={keep} className={BTN}>{errors.length ? 'Keep it anyway (marked invalid)' : 'Keep this attempt'}</button>
      <button type="button" onClick={onRetake} className={BTN2}>Don’t keep · record again</button>
      <button type="button" onClick={f.replay} className="text-[14px] text-[#8A9AB5] underline">Replay in the workspace</button>
    </Shell>
  );
}

// ── 4. Close ───────────────────────────────────────────────────────────────
function Close(p: { onWorkspace: () => void; onExit: () => void }) {
  const s = useSession();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const done = s.plan.filter((id) => s.results[id]);
  return (
    <Shell stage="Close" title={s.savedSessionId ? 'Assessment saved' : 'Close the assessment'} {...p}>
      <div className="rounded-xl bg-[#111E33] px-4 py-3 flex flex-col gap-1">
        {s.plan.map((id) => (
          <div key={id} className="flex justify-between text-[15px]">
            <span>{testById(id).short}</span>
            <span className={s.results[id] ? 'text-[#22D3EE]' : 'text-[#4A5A76]'}>{s.results[id] ? `${(s.attempts[id] ?? []).length} attempt${(s.attempts[id] ?? []).length === 1 ? '' : 's'} · best ${fmt(scoreOf(id, s.results[id].report.data as Record<string, unknown>))}` : s.skipped.includes(id) ? 'skipped' : 'not run'}</span>
          </div>
        ))}
      </div>
      {err && <div className="text-red-400 text-[14px]">{err}</div>}
      {!s.savedSessionId ? (
        <button type="button" disabled={busy || !done.length} onClick={async () => {
          setBusy(true); setErr(null);
          try { const r = await saveAssessment(session.get(), parseHeight(s.heightText)); session.markSaved(r.sessionId); } catch (e) { setErr((e as Error).message); }
          setBusy(false);
        }} className={BTN}>{busy ? 'Saving…' : 'Close session · build findings'}</button>
      ) : (
        <>
          <div className="text-[15px] text-[#B8C4D8]">Next: confirm or reject each finding on {s.athlete || 'the athlete'}’s Overview, then build the 4-week plan in Prescribe.</div>
          <button type="button" onClick={() => window.dispatchEvent(new CustomEvent('proven:review-findings'))} className={BTN}>Review findings</button>
        </>
      )}
      {s.plan.some((id) => !s.results[id]) && !s.savedSessionId && <button type="button" onClick={() => session.backToTesting()} className={BTN2}>Back to the stations not run</button>}
    </Shell>
  );
}

export function GuidedRun({ onWorkspace, onExit }: { onWorkspace: () => void; onExit: () => void }) {
  const s = useSession();
  const p = { onWorkspace, onExit };
  if (s.stage === 'checkin') return <CheckIn {...p} />;
  if (s.stage === 'screening') return <Screening {...p} />;
  if (s.stage === 'testing') return <Station key={s.plan[s.current]} {...p} />;
  return <Close {...p} />;
}
