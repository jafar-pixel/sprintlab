// The Athlete App workout, full screen: open → film it (the camera counts) or start without the
// camera → rest (with the replay of the set) → next set, until the workout is done. Sprints run on
// their own screen with the drill shown whole. Every set is saved with who counted it, each rep's
// time, the clip, load, effort and the rest taken, as the coach's Training Lab saves it.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Camera, Check, Pause, Play, Repeat, Trophy, Volume2, VolumeX, X } from 'lucide-react';
import type { AthleteRow, Me } from '../api';
import { DemoImg } from '../lab/DemoImg';
import { doseFor, guideByName } from '../lab/labData';
import type { Guide } from '../lab/labData';
import { useGuides } from '../lab/useGuides';
import { useAthleteContext } from '../../proven/context';
import { findDrill } from '../DrillCard';
import { drawPose, measure, poseAt } from '../pose';
import { countVideoReps } from '../videoReps';
import type { PoseTrack } from '../pose';
import { keepClip, saveTrainingSession } from '../trainingData';
import type { PlannedExercise, PlannedSession, SetRecord, TrainingRecord } from '../trainingData';
import { modeOfDrill } from '../trainingReps';
import { exerciseFrom } from '../trainingPlan';
import { lastLoad, nextLoad, topLoads } from '../progressData';
import type { Effort } from '../progressData';
import { allowed, loadRestrictions, NONE } from '../train/adjust';
import type { Restrictions } from '../train/adjust';
import { CameraView, COUNTDOWN_S } from './CameraView';
import type { CameraClip, CameraHandle } from './CameraView';
import { useExerciseInfo } from './exerciseInfo';
import { clock, useDemo, useSpeaking } from './hooks';
import { repCue } from './liveCount';
import { loadNum, newBests, stepLoad } from './sets';
import { cameraCounts, contractFor, countingLabel } from './contracts';
import type { LiveCount } from './liveCount';
import { cueParts, introParts, restParts, say1, voice } from './voice';
import type { Part } from './voice';

const OR = '#FF7A1A';
const EFFORTS: { k: Effort; l: string }[] = [{ k: 'easy', l: 'Easy' }, { k: 'good', l: 'Good' }, { k: 'hard', l: 'Hard' }, { k: 'max', l: 'Max' }];
/** Seconds without a new rep before the screen asks whether the set is done. */
const STALL_S = 12;
const VOICE_KEY = 'proven.voice';
const voicePref = () => { try { return localStorage.getItem(VOICE_KEY) !== 'off'; } catch { return true; } };
const counted = (e: PlannedExercise | undefined) => !!e && (e.unit === 'reps' || e.unit === 'contacts');
const shadow = { textShadow: '0 2px 12px rgba(0,0,0,.85)' };
const H1 = 'font-display font-extrabold text-white leading-[1.05] tracking-[-0.01em]';

interface Replay { url: string; set: number; summary: string; by: string; state: 'sending' | 'sent' | 'saved'; track?: PoseTrack | null }
const RUNNING = new Set(['sprint', 'rhythm', 'agility', 'conditioning', 'carry', 'plyo', 'landing']);
/** The numbers saved with a clip: running numbers (steps, knee drive…) only for running and jumping work; reps for the rest. */
function clipNumbers(tr: PoseTrack | null, mode: string | null, exercise: string, heightM: number | null, auto: boolean): Record<string, number> {
  if (!tr) return {};
  if (mode && RUNNING.has(mode)) return measure(tr, heightM);
  const vr = countVideoReps(tr, mode as Parameters<typeof countVideoReps>[1], exercise);
  const n = tr.frames.length, dur = n > 1 ? tr.frames[n - 1].t - tr.frames[0].t : 0;
  return { ...(auto ? { reps: vr.reps } : {}), duration_s: +dur.toFixed(2), tracked_pct: vr.tracked_pct };
}
type Phase = 'ready' | 'camera' | 'log' | 'rest' | 'done';

export function AthletePlayer({ me, athlete, session: planned, source, programId = null, onClose, onSaved }: {
  me: Me; athlete: AthleteRow; session: PlannedSession; source: TrainingRecord['source']; programId?: string | null;
  onClose: () => void; onSaved?: (rec: TrainingRecord) => Promise<void> | void;
}) {
  const [exercises, setExercises] = useState<PlannedExercise[]>(planned.exercises);
  const [ex, setEx] = useState(0);
  const [set, setSet] = useState(1);
  const [phase, setPhase] = useState<Phase>('ready');
  const [filming, setFilming] = useState(false);
  const [count, setCount] = useState(planned.exercises[0]?.target ?? 0);
  const [load, setLoad] = useState('');
  const [last, setLast] = useState<string | null>(null);
  const [effort, setEffort] = useState<Effort | null>(null);
  const [runTime, setRunTime] = useState('');
  const [left, setLeft] = useState(0);
  const [restNext, setRestNext] = useState('');
  const [logs, setLogsState] = useState<SetRecord[]>([]);
  const logsRef = useRef<SetRecord[]>([]);
  const setLogs = (f: (l: SetRecord[]) => SetRecord[]) => { logsRef.current = f(logsRef.current); setLogsState(logsRef.current); };
  const [live, setLive] = useState<LiveCount | null>(null);
  const liveRef = useRef<LiveCount | null>(null);
  const lastRepAt = useRef(0);
  const [prompt, setPrompt] = useState<number | null>(null);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [seen, setSeen] = useState<boolean | null>(null);
  const pendingClip = useRef<CameraClip | null>(null);
  const [recount, setRecount] = useState(false);
  const setAt = useRef(Date.now());
  const cam = useRef<CameraHandle>(null);
  const [replay, setReplay] = useState<Replay | null>(null);
  const restFrom = useRef<{ at: number; change: SetRecord['rest_change'] } | null>(null);
  const uploads = useRef<Promise<void>[]>([]);
  const started = useRef(new Date().toISOString());
  const [sheet, setSheet] = useState(false);
  const [voiceOn, setVoiceOn] = useState(voicePref);
  const [err, setErr] = useState<string | null>(null);
  const [rpe, setRpe] = useState<number | null>(null);
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [prev, setPrev] = useState<Record<string, number>>({});
  const [rx, setRx] = useState<Restrictions>(NONE);
  const guides = useGuides();
  const { ctx } = useAthleteContext(athlete.id);
  const E = exercises[ex];
  const nextE = exercises[ex + 1];
  const mode = useMemo(() => (E ? modeOfDrill(E.name, findDrill(E.name)?.cat) : null), [E]);
  const run = E?.unit === 'm';
  /** the camera counts only under a released counting contract; otherwise the athlete confirms after the set */
  const auto = counted(E) && cameraCounts(E?.name);

  useEffect(() => { voice.on = voiceOn; try { localStorage.setItem(VOICE_KEY, voiceOn ? 'on' : 'off'); } catch { /* private mode */ } if (!voiceOn) voice.stop(); }, [voiceOn]);
  const say = (p: Part[]) => voice.say(p);
  useEffect(() => { if (E) say(introParts(E, 1)); return () => voice.stop(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    let on = true;
    void loadRestrictions(athlete.id).then((r) => on && setRx(r)).catch(() => undefined);
    void topLoads(athlete.id).then((m) => on && setPrev(m)).catch(() => undefined);
    return () => { on = false; };
  }, [athlete.id]);
  // The load starts from what the athlete used last time.
  useEffect(() => {
    let on = true; setLoad(''); setLast(null); setEffort(null);
    if (E && E.unit === 'reps') void lastLoad(athlete.id, E.name).then((l) => { if (on && l) { setLoad(l); setLast(l); } }).catch(() => undefined);
    return () => { on = false; };
  }, [E?.name, athlete.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const swaps = useMemo(() => (i: number) => {
    const e = exercises[i], g = e ? guideByName(guides, e.name) : null;
    if (!g) return [] as Guide[];
    const named = [g.regression, g.progression].map((n) => guideByName(guides, n)).filter((x): x is Guide => !!x);
    const same = guides.filter((x) => x.name !== g.name && x.category === g.category && x.faults.some((f) => g.faults.includes(f)));
    return [...new Map([...named, ...same].map((x) => [x.name, x])).values()].filter((x) => x.name !== g.name && allowed(rx, x) && !exercises.some((y) => y.name === x.name)).slice(0, 5);
  }, [guides, rx, exercises]);
  const swapTo = (i: number, g: Guide) => {
    const d = doseFor(g, ctx?.athlete?.stage ?? null)?.dose ?? exercises[i].dose;
    setExercises((l) => l.map((e, k) => (k === i ? { ...exerciseFrom(g.name, d), slot: e.slot } : e)));
    if (i === ex) { setSet(1); setPhase('ready'); }
  };

  // ── a set ────────────────────────────────────────────────────────────
  const beginSet = (withCamera: boolean) => {
    liveRef.current = null; setLive(null); setPrompt(null); setRunTime('');
    setCount(withCamera && auto ? 0 : E.target);
    setFilming(withCamera); setAt.current = Date.now(); setSeen(null); setRecount(false); pendingClip.current = null;
    setPhase(withCamera ? 'camera' : 'log');
  };
  const onRep = (c: LiveCount) => {
    if (!auto || c.reps <= (liveRef.current?.reps ?? 0)) return;
    liveRef.current = c; setLive(c); setCount(c.reps); lastRepAt.current = Date.now(); setPrompt(null);
    say(cueParts(repCue(c.reps, E.target)));
  };
  const onRepRef = useRef(onRep);
  useEffect(() => { onRepRef.current = onRep; });
  useEffect(() => {
    if (phase !== 'camera' || !live) return;
    const id = setInterval(() => { if (Date.now() - lastRepAt.current > STALL_S * 1000 && liveRef.current) setPrompt(liveRef.current.reps); }, 1000);
    return () => clearInterval(id);
  }, [phase, live, E]);

  const endCamera = async (done: number) => {
    const clip = await cam.current?.stop() ?? null;
    if (counted(E)) {
      // The athlete confirms the reps (prefilled with the camera's count, or the plan's when the camera doesn't count), and the clip goes with the set.
      pendingClip.current = clip; setCount(auto && liveRef.current ? done : E.target); setRecount(true); setPhase('log'); return;
    }
    finishSet({ done, clip });
  };

  const finishSet = ({ done, lead = [], clip: given = null }: { done: number; lead?: Part[]; clip?: CameraClip | null }) => {
    const clip = given ?? pendingClip.current; pendingClip.current = null; setRecount(false);
    const now = Date.now(), lv = liveRef.current;
    const t = run && runTime.trim() && Number.isFinite(Number(runTime)) ? Number(runTime) : null;
    const rec: SetRecord = {
      exercise: E.name, set, target: E.target, unit: E.unit, done,
      time_s: t, load: E.unit === 'reps' && load.trim() ? load.trim() : null, effort: E.unit === 'reps' ? effort : null,
      video: clip ? { id: null, queued: true, reps: lv?.reps ?? null, unit: 'reps', signal: lv ? 'live camera' : '', tracked_pct: lv?.tracked_pct ?? 0 } : null,
      sensor: null, started_at: new Date(setAt.current).toISOString(), ended_at: new Date(now).toISOString(),
      counted_by: lv && lv.reps === done ? 'camera' : 'athlete',
      ...(lv && lv.reps !== done ? { camera_reps: lv.reps } : {}),
      count_rule: contractFor(E.name) ? `${contractFor(E.name)!.id}@${contractFor(E.name)!.rule_version}${auto ? '' : ' (manual)'}` : null,
      ...(lv?.times.length ? { rep_times: lv.times } : {}),
      ...(counted(E) && done < E.target ? { ended_early: true } : {}),
      rest_planned_s: set < E.sets ? E.restS : nextE ? Math.min(120, E.restS) : null,
    };
    const idx = logsRef.current.length;
    setLogs((l) => [...l, rec]);
    const summary = run ? (t ? `${t} s` : `run ${set}`) : `${done}${E.unit === 's' ? ' s' : ''}${rec.load ? ` × ${rec.load}` : ''}`;
    if (clip) {
      setReplay({ url: clip.url, set, summary, by: lv ? 'counted by camera' : 'filmed', state: 'sending', track: clip.track });
      const tr = clip.track;
      uploads.current.push(keepClip(me, { athleteId: athlete.id, drill: E.name, title: `${E.name} · ${run ? 'run' : 'set'} ${set}`, recorded: true, blob: clip.blob, track: tr, measurements: clipNumbers(tr, mode, E.name, me.heightM ?? null, auto) })
        .then((id) => {
          setLogs((l) => l.map((x, i) => (i === idx && x.video ? { ...x, video: { ...x.video, id, queued: !id } } : x)));
          setReplay((r) => (r && r.url === clip.url ? { ...r, state: id ? 'sent' : 'saved' } : r));
        }));
    } else setReplay({ url: '', set, summary, by: 'you logged it', state: 'saved' });
    const up = E.unit === 'reps' && set < E.sets ? nextLoad(load, effort) : null;
    if (up) setLoad(up);
    setEffort(null); setPrompt(null); liveRef.current = null; setLive(null);
    restFrom.current = { at: now, change: null };
    if (set < E.sets) {
      setSet(set + 1); setLeft(E.restS); setRestNext(`${run ? 'Run' : 'Set'} ${set + 1} of ${E.sets}${E.unit === 'reps' ? ` · ${E.target} reps${up || load ? ` × ${up || load}` : ''}` : ''}`);
      setPhase('rest'); say([...lead, ...restParts(E.restS)]); return;
    }
    if (!nextE) { setPhase('done'); say([...lead, ...say1('session-done', 'Session done. How hard was it?')]); return; }
    const r = Math.min(120, E.restS);
    setLeft(r); setRestNext(`Next: ${nextE.name}`); setPhase('rest'); say([...lead, ...restParts(r)]);
  };

  // ── rest ─────────────────────────────────────────────────────────────
  const endRest = (skipped: boolean) => {
    const r = restFrom.current; restFrom.current = null;
    if (r) { const secs = Math.round((Date.now() - r.at) / 1000); setLogs((l) => l.map((x, i) => (i === l.length - 1 ? { ...x, rest_s: secs, rest_change: skipped ? 'skipped' : r.change ?? null } : x))); }
    const doneHere = logsRef.current.filter((l) => l.exercise === E.name).length;
    if (doneHere >= E.sets && nextE) { setEx(ex + 1); setSet(1); setCount(nextE.target); setReplay(null); setPhase('ready'); say(introParts(nextE, 1)); return; }
    if (!filming) say(introParts(E, set));
    beginSet(filming);
  };
  const endRestRef = useRef(endRest);
  useEffect(() => { endRestRef.current = endRest; });
  useEffect(() => {
    if (phase !== 'rest') return;
    const id = setInterval(() => setLeft((s) => {
      if (s <= 1) { clearInterval(id); setTimeout(() => endRestRef.current(false), 0); return 0; }
      if (s === 11) voice.say(say1('ten-seconds', 'Ten seconds.'));
      return s - 1;
    }), 1000);
    return () => clearInterval(id);
  }, [phase]);

  const jump = (i: number) => { setSheet(false); if (phase === 'camera') void cam.current?.stop(); setEx(i); setSet(1); setCount(exercises[i].target); setReplay(null); restFrom.current = null; setPhase('ready'); say(introParts(exercises[i], 1)); };
  const finishEarly = () => { setSheet(false); if (phase === 'camera') void cam.current?.stop(); setPhase('done'); };

  const save = async () => {
    setErr(null); setBusy(true);
    try {
      if (uploads.current.length) await Promise.allSettled(uploads.current);
      const rec: TrainingRecord = { source, key: planned.key, title: planned.title, week: planned.week, exercises, sets: logsRef.current, rpe: rpe ?? 0, notes, started_at: started.current, ended_at: new Date().toISOString() };
      await saveTrainingSession(me, athlete.id, rec, null, programId);
      await onSaved?.(rec);
      onClose();
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };

  const doneOf = (name: string) => logs.filter((l) => l.exercise === name).length;
  const close = () => { if (!logs.length || window.confirm('Leave this workout? Sets you did are not saved until you finish.')) onClose(); };

  const top = (
    <div className="absolute left-4 right-4 top-[max(14px,env(safe-area-inset-top))] z-20 flex items-center gap-2.5">
      <button type="button" onClick={close} aria-label="Close workout" className="w-11 h-11 rounded-full bg-[#050B16]/65 grid place-items-center text-white"><X className="w-5 h-5" strokeWidth={2.4} /></button>
      <div className="flex-1 flex gap-1" aria-label={`Exercise ${ex + 1} of ${exercises.length}`}>
        {exercises.map((e, i) => <span key={i} className="flex-1 h-1 rounded-full" style={{ background: i < ex || doneOf(e.name) >= e.sets ? '#fff' : i === ex ? '#ffffffcc' : '#ffffff40' }} />)}
      </div>
      <button type="button" onClick={() => setVoiceOn((v) => !v)} aria-label={voiceOn ? 'Voice on, tap to mute' : 'Voice off, tap to turn on'} className="w-11 h-11 rounded-full bg-[#050B16]/65 grid place-items-center text-white">
        {voiceOn ? <Volume2 className="w-5 h-5" /> : <VolumeX className="w-5 h-5" />}
      </button>
    </div>
  );

  return (
    <div className="fixed inset-0 z-50 bg-[#050B16] text-white overflow-hidden" onPointerDown={() => voice.unlock()}>
      <div className="relative mx-auto h-full w-full max-w-[520px] overflow-hidden">
        {phase === 'done' ? (
          <DoneScreen logs={logs} exercises={exercises} prev={prev} title={planned.title} rpe={rpe} setRpe={setRpe} notes={notes} setNotes={setNotes} busy={busy} err={err} onSave={() => void save()} />
        ) : E && (
          <>
            {phase === 'camera' && (
              <CameraScreen e={E} set={set} auto={auto} count={count} load={load} countdown={countdown} prompt={prompt} seen={seen}
                cam={<CameraView ref={cam} mode={mode} exercise={E.name} count={auto} onLive={(c) => onRepRef.current(c)}
                  onCountdown={(s) => { setCountdown(s); if (s === COUNTDOWN_S) say(introParts(E, set)); if (s === 0) say(say1('go', 'Go.')); }}
                  onRecording={(at) => { setAt.current = at; lastRepAt.current = Date.now(); }} onSeen={setSeen}
                  onError={(m) => { setErr(m); setFilming(false); setPhase('log'); }} />}
                onEnd={() => void endCamera(auto ? count : E.target)}
                onPromptMore={() => { lastRepAt.current = Date.now(); setPrompt(null); }} />
            )}
            {phase === 'rest' && <RestScreen e={E} left={left} next={restNext} replay={replay} nextE={exercises[Math.min(exercises.length - 1, doneOf(E.name) >= E.sets ? ex + 1 : ex)]}
              onAdd={() => { setLeft((l) => l + 15); if (restFrom.current) restFrom.current.change = 'added'; }} onSkip={() => { setLeft(0); endRest(true); }} onList={() => setSheet(true)} />}
            {(phase === 'ready' || phase === 'log') && (run
              ? <SprintScreen e={E} set={set} runTime={runTime} setRunTime={setRunTime} onFilm={() => beginSet(true)} onDone={() => finishSet({ done: E.target })} onList={() => setSheet(true)} />
              : phase === 'ready'
                ? <ReadyScreen e={E} auto={auto} ex={ex} total={exercises.length} load={load} last={last} next={nextE} onFilm={() => beginSet(true)} onStart={() => beginSet(false)} onList={() => setSheet(true)} />
                : <LogScreen e={E} set={set} recount={recount} camCount={auto && live ? live.reps : null} count={count} setCount={setCount} load={load} setLoad={setLoad} effort={effort} setEffort={setEffort} next={nextE}
                    onFilm={() => beginSet(true)} onDone={() => finishSet({ done: count })} onList={() => setSheet(true)} />)}
            {phase !== 'camera' && top}
            {phase === 'camera' && (
              <button type="button" onClick={() => setVoiceOn((v) => !v)} aria-label={voiceOn ? 'Voice on, tap to mute' : 'Voice off'} className="absolute right-4 bottom-[max(34px,env(safe-area-inset-bottom))] z-20"><CoachBubble size={64} muted={!voiceOn} /></button>
            )}
            {err && phase !== 'camera' && <div className="absolute left-4 right-4 top-20 z-30 rounded-2xl bg-black/85 border border-white/15 px-4 py-3 text-[14px]" onClick={() => setErr(null)}>{err}</div>}
            {sheet && <SessionSheet title={planned.title} exercises={exercises} ex={ex} doneOf={doneOf} swaps={swaps} onSwap={swapTo} onJump={jump} onClose={() => setSheet(false)} onFinish={finishEarly} />}
          </>
        )}
      </div>
    </div>
  );
}

// ── pieces ─────────────────────────────────────────────────────────────

function CoachBubble({ size, muted = false }: { size: number; muted?: boolean }) {
  const speaking = useSpeaking();
  return (
    <span className="relative grid place-items-center" style={{ width: size, height: size }}>
      {speaking && !muted && <span className="absolute inset-0 rounded-full animate-ping motion-reduce:animate-none" style={{ background: `${OR}66` }} />}
      <span className="relative rounded-full bg-[#0B1526] border-2 grid place-items-center" style={{ width: size, height: size, borderColor: OR, boxShadow: `0 0 18px ${OR}77` }}>
        <img src="/brand/proven-neon-p.png" alt="" style={{ width: size * 0.66, height: size * 0.66 }} className="object-contain" />
      </span>
      {muted && <span className="absolute -top-1 -right-1 w-6 h-6 rounded-full bg-black border border-white/40 grid place-items-center"><VolumeX className="w-3.5 h-3.5" /></span>}
    </span>
  );
}

function Hero({ e, height }: { e: PlannedExercise; height: string }) {
  const src = useDemo(e.name, e.dose);
  return (
    <div className="absolute inset-x-0 top-0 overflow-hidden" style={{ height }}>
      {src ? <DemoImg src={src} alt={`${e.name} demo`} className="absolute inset-0 w-full h-full object-cover" /> : <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_45%,#142038,#050B16_70%)]" />}
      <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(5,11,22,.75)_0%,rgba(5,11,22,0)_30%,rgba(5,11,22,0)_70%,#050B16_100%)]" />
    </div>
  );
}

function Handle({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="mt-auto mb-[max(14px,env(safe-area-inset-bottom))] flex flex-col items-center gap-1.5 text-[13px] font-semibold text-[#8A9AB5]">
      <span className="w-10 h-[5px] rounded-full bg-[#2A3A56]" />{label}
    </button>
  );
}

const nextLine = (next: PlannedExercise | undefined) => (next ? `Next: ${next.name}` : 'Last exercise');
const bigBtn = 'w-full rounded-[18px] flex items-center justify-center gap-2.5 font-extrabold';

function Stat({ label, value, unit }: { label: string; value: string; unit?: string }) {
  return (
    <div className="rounded-[18px] bg-[#0B1526] border border-[#1C2A42] px-3.5 py-3 min-w-0">
      <div className="text-[12px] font-semibold text-[#8A9AB5]">{label}</div>
      <div className="font-display text-[26px] font-extrabold truncate">{value}{unit && <span className="text-[14px] font-bold text-[#8A9AB5]"> {unit}</span>}</div>
    </div>
  );
}

function ReadyScreen({ e, auto, ex, total, load, last, next, onFilm, onStart, onList }: { e: PlannedExercise; auto: boolean; ex: number; total: number; load: string; last: string | null; next?: PlannedExercise; onFilm: () => void; onStart: () => void; onList: () => void }) {
  const info = useExerciseInfo(e.name);
  const n = loadNum(load);
  const sub = [info?.options[0] ?? info?.equipment, info?.muscles.join(', '), last ? `last time ${last}` : null].filter(Boolean).join(' · ');
  return (
    <>
      <Hero e={e} height="60%" />
      <div className="absolute left-5 right-5 top-[76px] z-10" style={shadow}>
        <div className="text-[14px] font-bold text-[#FF9A4A]">Exercise {ex + 1} of {total}</div>
        <h1 className={`${H1} mt-1 text-[32px]`}>{e.name}</h1>
      </div>
      <div className="absolute inset-x-0 bottom-0 top-[51%] px-5 flex flex-col gap-3.5">
        <div className={`grid gap-2.5 ${e.unit === 'reps' ? 'grid-cols-3' : 'grid-cols-2'}`}>
          <Stat label="Sets" value={String(e.sets)} />
          <Stat label={e.unit === 's' ? 'Seconds' : e.unit === 'contacts' ? 'Contacts' : 'Reps'} value={`${e.target}${e.perSide ? '' : ''}`} unit={e.perSide ? 'each' : undefined} />
          {e.unit === 'reps' && <Stat label="Weight" value={n ? String(n.v) : load || '–'} unit={n ? n.unit : undefined} />}
        </div>
        {sub && <div className="text-[13.5px] text-[#8A9AB5] -mt-1.5">{sub}</div>}
        {counted(e) && <button type="button" onClick={onFilm} className={`${bigBtn} h-[60px] text-[17px] text-[#050B16]`} style={{ background: OR, boxShadow: `0 8px 24px ${OR}59` }}><Camera className="w-[22px] h-[22px]" />{auto ? 'Film it, the camera counts' : 'Film it'}</button>}
        <button type="button" onClick={onStart} className={`${bigBtn} ${counted(e) ? 'h-[52px] text-[16px] border-[1.5px] border-[#2A3A56] bg-[#0B1526] text-white' : 'h-[60px] text-[17px] text-[#050B16]'}`} style={counted(e) ? undefined : { background: OR }}>{counted(e) ? 'Start without camera' : 'Start'}</button>
        <Handle label={next ? `${nextLine(next)} · ${total - ex - 1} more` : 'Last exercise'} onClick={onList} />
      </div>
    </>
  );
}

function Stepper({ label, value, onMinus, onPlus }: { label: string; value: string; onMinus: () => void; onPlus: () => void }) {
  const b = 'w-11 h-11 rounded-full border border-[#2A3A56] bg-[#111E33] text-[24px] leading-none text-white grid place-items-center';
  return (
    <div className="rounded-[20px] bg-[#0B1526] border border-[#1C2A42] p-3 flex flex-col items-center gap-1.5">
      <span className="text-[12.5px] font-semibold text-[#8A9AB5]">{label}</span>
      <div className="flex items-center gap-2.5">
        <button type="button" onClick={onMinus} aria-label={`Less ${label.toLowerCase()}`} className={b}>−</button>
        <span className="font-display text-[32px] font-extrabold min-w-[52px] text-center tabular-nums">{value}</span>
        <button type="button" onClick={onPlus} aria-label={`More ${label.toLowerCase()}`} className={b}>+</button>
      </div>
    </div>
  );
}

function LogScreen({ e, set, recount, camCount, count, setCount, load, setLoad, effort, setEffort, next, onFilm, onDone, onList }: {
  e: PlannedExercise; set: number; recount: boolean; camCount: number | null; count: number; setCount: (n: number) => void; load: string; setLoad: (s: string) => void;
  effort: Effort | null; setEffort: (x: Effort | null) => void; next?: PlannedExercise; onFilm: () => void; onDone: () => void; onList: () => void;
}) {
  const n = loadNum(load);
  const unitWord = e.unit === 's' ? 'seconds' : e.unit === 'contacts' ? 'contacts' : '';
  const step = e.unit === 's' ? 5 : 1;
  return (
    <>
      <Hero e={e} height="47%" />
      <div className="absolute left-5 right-20 top-[76px] z-10" style={shadow}>
        <div className="text-[14px] font-bold text-[#FF9A4A]">Set {set} of {e.sets}{e.perSide ? ' · each side' : ''}</div>
        <h1 className={`${H1} mt-1 text-[30px]`}><span style={{ color: OR }}>{e.target}{e.unit === 's' ? ' s' : '×'} </span>{e.name}</h1>
      </div>
      {counted(e) && <button type="button" onClick={onFilm} aria-label="Film this set" className="absolute right-4 top-[76px] z-20 w-11 h-11 rounded-full bg-[#050B16]/65 grid place-items-center"><Camera className="w-5 h-5" /></button>}
      <div className="absolute right-[18px] top-[calc(47%-78px)] z-10"><CoachBubble size={60} /></div>
      <div className="absolute inset-x-0 bottom-0 top-[47%] px-5 flex flex-col gap-3">
        {recount ? <div className="text-[14px] font-semibold text-[#FFB877]">{camCount != null ? `${countingLabel(e.name)}: ${camCount}. Check your reps, then tap Done.` : 'Filmed. Check your reps, then tap Done.'}</div> : <div className="text-[14px] font-medium text-[#C9D4E5]">{e.unit === 'reps' ? `Do your ${e.target}, then put the weight down and tap Done.` : `Do your ${e.target}${unitWord ? ` ${unitWord}` : ''}, then tap Done.`}</div>}
        <div className={`grid gap-2.5 ${e.unit === 'reps' ? 'grid-cols-2' : 'grid-cols-1'}`}>
          <Stepper label={e.unit === 's' ? 'Seconds' : e.unit === 'contacts' ? 'Contacts' : 'Reps'} value={String(count)} onMinus={() => setCount(Math.max(0, count - step))} onPlus={() => setCount(count + step)} />
          {e.unit === 'reps' && <Stepper label={`Weight · ${n?.unit ?? 'lb'}`} value={n ? String(n.v) : load ? load : '–'} onMinus={() => setLoad(stepLoad(load, -1))} onPlus={() => setLoad(stepLoad(load, 1))} />}
        </div>
        {e.unit === 'reps' && (
          <div>
            <div className="text-[12.5px] font-semibold text-[#8A9AB5] mb-1.5">How did it feel?</div>
            <div className="grid grid-cols-4 gap-2">
              {EFFORTS.map((x) => (
                <button key={x.k} type="button" aria-pressed={effort === x.k} onClick={() => setEffort(effort === x.k ? null : x.k)}
                  className={`h-11 rounded-[14px] text-[14px] font-bold ${effort === x.k ? 'border-[1.5px] border-[#2D7BFF] bg-[#2D7BFF]/25 text-white' : 'border border-[#2A3A56] bg-[#0B1526] text-[#C9D4E5]'}`}>{x.l}</button>
              ))}
            </div>
          </div>
        )}
        <button type="button" onClick={onDone} className={`${bigBtn} h-[60px] text-[18px] text-[#050B16]`} style={{ background: OR, boxShadow: `0 8px 24px ${OR}59` }}><Check className="w-[22px] h-[22px]" strokeWidth={3} />Done</button>
        <Handle label={`Set ${set} of ${e.sets} · ${nextLine(next)}`} onClick={onList} />
      </div>
    </>
  );
}

function CameraScreen({ e, set, auto, count, load, countdown, prompt, seen, cam, onEnd, onPromptMore }: {
  e: PlannedExercise; set: number; auto: boolean; count: number; load: string; countdown: number | null; prompt: number | null; seen: boolean | null;
  cam: React.ReactNode; onEnd: () => void; onPromptMore: () => void;
}) {
  const src = useDemo(e.name, e.dose);
  const [secs, setSecs] = useState(0);
  const recording = countdown == null || countdown <= 0;
  useEffect(() => { if (!recording) return; const t0 = Date.now(); const id = setInterval(() => setSecs(Math.floor((Date.now() - t0) / 1000)), 500); return () => clearInterval(id); }, [recording]);
  const showCount = auto;
  return (
    <>
      {cam}
      <div className="absolute inset-0 pointer-events-none bg-[linear-gradient(180deg,rgba(0,0,0,.6)_0%,rgba(0,0,0,0)_22%,rgba(0,0,0,0)_55%,rgba(0,0,0,.85)_100%)]" />
      {recording && <div className="absolute left-4 top-[max(16px,env(safe-area-inset-top))] z-10 flex items-center gap-2 px-3.5 py-2 rounded-full bg-black/55"><span className="w-2.5 h-2.5 rounded-full bg-[#FF3B30]" /><span className="text-[14px] font-bold tabular-nums">{clock(secs)}</span></div>}
      {src && <div className="absolute right-4 top-[max(16px,env(safe-area-inset-top))] z-10 w-[108px] h-[108px] rounded-[18px] overflow-hidden border-2 border-white/35"><DemoImg src={src} alt={`${e.name} demo`} className="w-full h-full object-cover" /></div>}
      <div className="absolute left-5 right-[140px] top-[70px] z-10" style={shadow}>
        <div className="text-[14px] font-bold text-[#FF9A4A]">{e.unit === 'm' ? 'Run' : 'Set'} {set} of {e.sets}</div>
        <h1 className={`${H1} mt-0.5 text-[24px]`}>{e.name}</h1>
        {load && e.unit === 'reps' && <div className="mt-1 text-[14px] text-[#C9D4E5]">{load}</div>}
      </div>
      {recording && showCount && (
        <div className="absolute inset-x-0 bottom-[150px] z-10 flex flex-col items-center gap-3.5">
          <div className="flex items-baseline gap-1.5" style={shadow}>
            <span className="font-display text-[132px] font-extrabold leading-[.9] tabular-nums">{count}</span>
            <span className="font-display text-[36px] font-bold text-[#C9D4E5]">/ {e.target}</span>
          </div>
          <div className="flex gap-2" aria-label={`${count} of ${e.target}`}>
            {Array.from({ length: Math.min(e.target, 20) }, (_, i) => <span key={i} className="h-1.5 rounded-full" style={{ width: e.target > 12 ? 12 : 26, background: i < count ? OR : 'rgba(255,255,255,.3)' }} />)}
          </div>
          <div className={`text-[13px] px-3 py-1.5 rounded-full ${seen === false ? 'bg-[#FF7A1A] text-[#050B16] font-bold' : 'bg-black/50 text-[#C9D4E5]'}`}>{seen === false ? 'Step back: the camera needs your hips to your feet in view' : count >= e.target ? 'Target reached · tap End set when you are done' : `${countingLabel(e.name)} · start when you are ready`}</div>
        </div>
      )}
      {recording && !showCount && counted(e) && (
        <div className="absolute inset-x-0 bottom-[150px] z-10 flex justify-center px-5">
          <div className={`text-[14px] px-3.5 py-2 rounded-full text-center ${seen === false ? 'bg-[#FF7A1A] text-[#050B16] font-bold' : 'bg-black/55 text-[#E6ECF5]'}`}>{seen === false ? 'Step back: the camera needs your hips to your feet in view' : 'Filming · you confirm your reps after the set'}</div>
        </div>
      )}
      {prompt != null && (
        <div className="absolute inset-x-4 bottom-[112px] z-20 rounded-2xl bg-black/85 border border-white/15 p-3 flex items-center gap-2">
          <div className="flex-1 text-[15px] font-bold">Set done? <span className="text-[#C9D4E5] font-semibold">{prompt} of {e.target}</span></div>
          <button type="button" onClick={onPromptMore} className="h-11 px-3 rounded-xl border border-white/30 text-[14px] font-semibold">Keep going</button>
          <button type="button" onClick={onEnd} className="h-11 px-4 rounded-xl text-[#050B16] text-[14px] font-black" style={{ background: OR }}>Done</button>
        </div>
      )}
      {recording && (
        <div className="absolute left-5 right-[98px] bottom-[max(34px,env(safe-area-inset-bottom))] z-10">
          <button type="button" onClick={onEnd} className={`${bigBtn} h-[58px] text-[16px] font-bold bg-white/12 border-[1.5px] border-white/30 text-white`}>
            <span className="w-4 h-4 rounded-[3px] bg-white" />{counted(e) ? 'End set' : 'Stop'}
          </button>
        </div>
      )}
    </>
  );
}

function RestScreen({ e, left, next, replay, nextE, onAdd, onSkip, onList }: {
  e: PlannedExercise; left: number; next: string; replay: Replay | null;
  nextE: PlannedExercise; onAdd: () => void; onSkip: () => void; onList: () => void;
}) {
  const vid = useRef<HTMLVideoElement>(null);
  const cv = useRef<HTMLCanvasElement>(null);
  const [paused, setPaused] = useState(false);
  const track = replay?.track ?? null;
  // The skeleton the camera saw, over the replay.
  useEffect(() => {
    if (!track) return;
    let raf = 0;
    const draw = () => {
      const v = vid.current, c = cv.current;
      if (v && c && v.videoWidth) {
        if (c.width !== v.videoWidth) { c.width = v.videoWidth; c.height = v.videoHeight; }
        const ctx = c.getContext('2d')!;
        ctx.clearRect(0, 0, c.width, c.height);
        const k = poseAt(track, v.currentTime);
        if (k) drawPose(ctx, k, c.width, c.height, track, v.currentTime);
      }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [track]);
  const [pos, setPos] = useState(0);
  const thumb = useDemo(nextE.name, nextE.dose);
  const [total] = useState(() => Math.max(left, 1));
  const C = 2 * Math.PI * 88;
  return (
    <div className="absolute inset-0 flex flex-col pt-[74px]">
      {replay?.url && (
        <div className="mx-5 rounded-[22px] overflow-hidden relative bg-black border border-[#1C2A42]" style={{ height: 250 }}>
          <video ref={vid} src={replay.url} autoPlay muted loop playsInline onTimeUpdate={(x) => { const v = x.currentTarget; if (v.duration) setPos(v.currentTime / v.duration); }} className="absolute inset-0 w-full h-full object-cover" />
          {track && <canvas ref={cv} aria-hidden="true" className="absolute inset-0 w-full h-full object-cover pointer-events-none" />}
          <div className="absolute left-3 top-3 px-3 py-1.5 rounded-full bg-black/60 text-[12.5px] font-bold">Your {e.unit === 'm' ? 'run' : 'set'} {replay.set} · replay</div>
          <div className="absolute inset-x-3 bottom-3 flex items-center gap-2.5">
            <button type="button" aria-label={paused ? 'Play replay' : 'Pause replay'} onClick={() => { const v = vid.current; if (!v) return; if (v.paused) { void v.play(); setPaused(false); } else { v.pause(); setPaused(true); } }} className="w-10 h-10 rounded-full bg-black/60 grid place-items-center">
              {paused ? <Play className="w-4 h-4" fill="currentColor" /> : <Pause className="w-4 h-4" fill="currentColor" />}
            </button>
            <span className="flex-1 h-1 rounded-full bg-white/25 relative"><span className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${pos * 100}%`, background: OR }} /></span>
            <span className="px-3 py-2 rounded-full bg-black/60 text-[12.5px] font-bold">{replay.state === 'sending' ? 'Sending to coach…' : replay.state === 'sent' ? 'Sent to coach' : 'Saved, sends when online'}</span>
          </div>
        </div>
      )}
      {replay && (
        <div className="mx-5 mt-3 flex items-center gap-2.5 px-3.5 py-3 rounded-2xl bg-[#0B1526] border border-[#1C2A42]">
          <span className="w-[30px] h-[30px] rounded-full grid place-items-center text-[#050B16]" style={{ background: OR }}><Check className="w-4 h-4" strokeWidth={3} /></span>
          <span className="flex-1 text-[15px] font-bold">{e.unit === 'm' ? 'Run' : 'Set'} {replay.set} · {replay.summary}</span>
          <span className="text-[13px] text-[#8A9AB5]">{replay.by}</span>
        </div>
      )}
      <div className="flex-1 flex flex-col items-center justify-center gap-2">
        <div className="relative w-[200px] h-[200px]">
          <svg width="200" height="200" viewBox="0 0 200 200" aria-hidden="true" className="-rotate-90">
            <circle cx="100" cy="100" r="88" fill="none" stroke="#132036" strokeWidth="12" />
            <circle cx="100" cy="100" r="88" fill="none" stroke="#2D7BFF" strokeWidth="12" strokeLinecap="round" strokeDasharray={C} strokeDashoffset={C * (1 - Math.min(1, left / total))} style={{ transition: 'stroke-dashoffset 1s linear' }} />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="text-[13px] font-bold text-[#8A9AB5]">Rest</span>
            <span className="font-display text-[52px] font-extrabold tabular-nums leading-none">{clock(left)}</span>
          </div>
        </div>
        <div className="flex gap-2.5 mt-2.5">
          <button type="button" onClick={onAdd} className="h-[46px] px-5 rounded-full border-[1.5px] border-[#2A3A56] bg-[#0B1526] text-[15px] font-bold">+15 s</button>
          <button type="button" onClick={onSkip} className="h-[46px] px-5 rounded-full border-[1.5px] border-[#2A3A56] bg-[#0B1526] text-[15px] font-bold">Skip rest</button>
        </div>
      </div>
      <button type="button" onClick={onList} className="mx-5 mb-[max(24px,env(safe-area-inset-bottom))] flex items-center gap-3 p-3 rounded-[20px] bg-[#0B1526] border border-[#1C2A42] text-left">
        {thumb ? <DemoImg src={thumb} alt="" className="w-14 h-14 rounded-[14px] object-cover" /> : <span className="w-14 h-14 rounded-[14px] bg-[#111E33]" />}
        <span className="flex-1 min-w-0"><span className="block text-[12.5px] font-bold text-[#FF9A4A]">Up next</span><span className="block text-[16px] font-bold truncate">{next}</span></span>
        <CoachBubble size={52} />
      </button>
    </div>
  );
}

function SprintScreen({ e, set, runTime, setRunTime, onFilm, onDone, onList }: { e: PlannedExercise; set: number; runTime: string; setRunTime: (s: string) => void; onFilm: () => void; onDone: () => void; onList: () => void }) {
  const src = useDemo(e.name, e.dose);
  const [typing, setTyping] = useState(false);
  return (
    <div className="absolute inset-0 flex flex-col pt-[74px]">
      <div className="px-5">
        <div className="text-[14px] font-bold text-[#FF9A4A]">Run {set} of {e.sets}</div>
        <h1 className={`${H1} mt-0.5 text-[30px]`}>{e.name}</h1>
        {e.dose && <div className="mt-1 text-[14px] text-[#8A9AB5]">{e.dose}</div>}
      </div>
      {src && <div className="mt-3.5 w-full bg-[#0B1526]"><DemoImg src={src} alt={`${e.name} demo`} className="block w-full h-auto" /></div>}
      <div className="mx-5 mt-3 rounded-[20px] bg-[#0B1526] border border-[#1C2A42] p-3.5 flex items-center gap-3">
        <span className="flex-1">
          <span className="block text-[15px] font-bold">Time</span>
          <span className="block text-[13px] text-[#8A9AB5]">From timing gates or Coach Jafar. No time? Just log the run.</span>
        </span>
        {typing || runTime ? <input autoFocus value={runTime} onChange={(x) => setRunTime(x.target.value.replace(/[^0-9.]/g, ''))} inputMode="decimal" placeholder="0.00" aria-label="Run time in seconds" className="w-24 h-11 rounded-xl bg-[#111E33] border border-[#2A3A56] text-center font-display text-[20px] font-extrabold" />
          : <button type="button" onClick={() => setTyping(true)} className="h-11 px-3.5 rounded-xl border border-[#2A3A56] text-[14px] font-semibold">Add a time</button>}
      </div>
      <div className="mx-5 mt-auto mb-2 flex gap-2.5">
        <button type="button" onClick={onFilm} aria-label="Film this run" className="w-[60px] h-[60px] rounded-[18px] border-[1.5px] border-[#2A3A56] bg-[#0B1526] grid place-items-center"><Camera className="w-6 h-6" /></button>
        <button type="button" onClick={onDone} className={`${bigBtn} flex-1 h-[60px] text-[17px] text-[#050B16]`} style={{ background: OR, boxShadow: `0 8px 24px ${OR}59` }}>Run done</button>
      </div>
      <div className="px-5 flex flex-col items-center"><Handle label="Session" onClick={onList} /></div>
    </div>
  );
}

function SheetRow({ e, state, onJump, swaps, onSwap }: { e: PlannedExercise; state: 'done' | 'now' | 'next'; onJump: () => void; swaps: Guide[]; onSwap: (g: Guide) => void }) {
  const src = useDemo(e.name, e.dose);
  const info = useExerciseInfo(e.name);
  const [open, setOpen] = useState(false);
  return (
    <div className={`rounded-[18px] ${state === 'now' ? 'border-[1.5px] bg-[#FF7A1A]/12' : 'bg-[#0B1526]'}`} style={state === 'now' ? { borderColor: OR } : undefined}>
      <div className="flex items-center gap-3 p-2.5">
        <button type="button" onClick={onJump} className="flex-1 min-w-0 flex items-center gap-3 text-left">
          {src ? <DemoImg src={src} alt="" className={`w-[52px] h-[52px] rounded-[14px] object-cover ${state === 'done' ? 'opacity-60' : ''}`} /> : <span className="w-[52px] h-[52px] rounded-[14px] bg-[#111E33]" />}
          <span className="min-w-0">
            <span className={`block text-[15.5px] font-bold truncate ${state === 'done' ? 'text-[#8A9AB5]' : ''}`}>{e.name}</span>
            <span className={`block text-[13px] truncate ${state === 'now' ? 'text-[#FF9A4A] font-semibold' : state === 'done' ? 'text-[#5F7396]' : 'text-[#8A9AB5]'}`}>{state === 'done' ? `Done · ${e.sets} ${e.unit === 'm' ? 'runs' : 'sets'}` : state === 'now' ? `Now · ${e.dose}` : [e.dose, info?.equipment].filter(Boolean).join(' · ')}</span>
          </span>
        </button>
        {state === 'done' ? <span className="w-7 h-7 rounded-full grid place-items-center text-[#050B16]" style={{ background: OR }}><Check className="w-4 h-4" strokeWidth={3} aria-label="Done" /></span>
          : swaps.length > 0 && <button type="button" onClick={() => setOpen((x) => !x)} aria-label={`Swap ${e.name}`} aria-expanded={open} className="w-11 h-11 rounded-full border border-[#2A3A56] bg-[#0B1526] grid place-items-center"><Repeat className="w-[18px] h-[18px]" /></button>}
      </div>
      {open && (
        <div className="px-2.5 pb-2.5 flex flex-col gap-1.5">
          <div className="text-[12.5px] text-[#8A9AB5] px-1">Swap for one that trains the same thing:</div>
          {swaps.map((g) => <button key={g.name} type="button" onClick={() => { onSwap(g); setOpen(false); }} className="rounded-xl bg-[#111E33] border border-[#2A3A56] px-3 py-2.5 text-left text-[14px] font-semibold">{g.name}</button>)}
        </div>
      )}
    </div>
  );
}

function SessionSheet({ title, exercises, ex, doneOf, swaps, onSwap, onJump, onClose, onFinish }: {
  title: string; exercises: PlannedExercise[]; ex: number; doneOf: (n: string) => number; swaps: (i: number) => Guide[];
  onSwap: (i: number, g: Guide) => void; onJump: (i: number) => void; onClose: () => void; onFinish: () => void;
}) {
  const finished = exercises.filter((e) => doneOf(e.name) >= e.sets).length;
  return (
    <div className="absolute inset-0 z-40 bg-black/55" onClick={onClose}>
      <div className="absolute inset-x-0 bottom-0 max-h-[82%] rounded-t-[28px] bg-[#0A1324] border-t border-[#1C2A42] shadow-[0_-20px_50px_rgba(0,0,0,.6)] px-5 pt-2.5 flex flex-col" onClick={(x) => x.stopPropagation()}>
        <button type="button" onClick={onClose} aria-label="Close list" className="self-center w-16 h-6 grid place-items-center"><span className="w-10 h-[5px] rounded-full bg-[#2A3A56]" /></button>
        <div className="mt-1.5 text-[13px] font-semibold text-[#8A9AB5]">Today · {finished} of {exercises.length} done</div>
        <h2 className={`${H1} mt-0.5 text-[26px]`}>{title.replace(/^\w{3} · /, '')}</h2>
        <div className="mt-4 flex flex-col gap-2 overflow-y-auto min-h-0">
          {exercises.map((e, i) => <SheetRow key={`${i}-${e.name}`} e={e} state={doneOf(e.name) >= e.sets ? 'done' : i === ex ? 'now' : 'next'} onJump={() => onJump(i)} swaps={doneOf(e.name) >= e.sets ? [] : swaps(i)} onSwap={(g) => onSwap(i, g)} />)}
        </div>
        <div className="mt-4 mb-[max(26px,env(safe-area-inset-bottom))] flex gap-2.5">
          <button type="button" onClick={onFinish} className="flex-1 h-[52px] rounded-2xl border-[1.5px] border-[#2A3A56] text-[15px] font-bold">Finish early</button>
          <button type="button" onClick={onClose} className="flex-1 h-[52px] rounded-2xl text-[#050B16] text-[15px] font-extrabold" style={{ background: OR }}>Back to set</button>
        </div>
      </div>
    </div>
  );
}

function DoneScreen({ logs, exercises, prev, title, rpe, setRpe, notes, setNotes, busy, err, onSave }: {
  logs: SetRecord[]; exercises: PlannedExercise[]; prev: Record<string, number>; title: string; rpe: number | null; setRpe: (n: number) => void;
  notes: string; setNotes: (s: string) => void; busy: boolean; err: string | null; onSave: () => void;
}) {
  const bests = newBests(logs, prev);
  const did = new Set(logs.map((l) => l.exercise)).size;
  const clips = logs.filter((l) => l.video).length;
  const day = new Date().toLocaleDateString(undefined, { weekday: 'long' });
  return (
    <div className="absolute inset-0 overflow-y-auto bg-[radial-gradient(circle_at_50%_0%,#12244a_0%,#050B16_55%)] px-5 flex flex-col">
      <div className="pt-11 flex flex-col items-center text-center">
        <span className="w-[84px] h-[84px] rounded-full grid place-items-center text-[#050B16]" style={{ background: OR, boxShadow: `0 0 40px ${OR}80` }}><Check className="w-[42px] h-[42px]" strokeWidth={3} /></span>
        <h1 className={`${H1} mt-4 text-[30px]`}>Workout done</h1>
        <div className="mt-1 text-[15px] text-[#C9D4E5]">{title.replace(/^\w{3} · /, '')} · {day}</div>
      </div>
      <div className="mt-5 grid grid-cols-3 gap-2.5 text-center">
        {[[logs.length, logs.length === 1 ? 'set' : 'sets'], [did, did === 1 ? 'exercise' : `of ${exercises.length} exercises`], [clips, clips === 1 ? 'clip filmed' : 'clips filmed']].map(([v, l]) => (
          <div key={String(l)} className="rounded-[18px] bg-[#0B1526] border border-[#1C2A42] py-3 px-1"><div className="font-display text-[26px] font-extrabold">{v}</div><div className="text-[12.5px] font-semibold text-[#8A9AB5]">{l}</div></div>
        ))}
      </div>
      {bests.map((b) => (
        <div key={b.exercise} className="mt-3 rounded-[20px] border-[1.5px] p-3.5 flex items-center gap-3 bg-[linear-gradient(135deg,rgba(255,122,26,.22),rgba(255,122,26,.06))]" style={{ borderColor: OR }}>
          <span className="w-11 h-11 rounded-[14px] grid place-items-center text-[#050B16]" style={{ background: OR }}><Trophy className="w-[22px] h-[22px]" /></span>
          <span className="flex-1 min-w-0">
            <span className="block text-[12.5px] font-bold text-[#FF9A4A]">New best</span>
            <span className="block text-[16px] font-bold truncate">{b.exercise} · {b.load} × {b.reps}</span>
            <span className="block text-[13px] text-[#C9D4E5]">up from {b.was} {b.unit}</span>
          </span>
        </div>
      ))}
      <div className="mt-5">
        <div className="text-[15px] font-bold">How hard was the whole workout?</div>
        <div className="mt-2 grid grid-cols-10 gap-1">
          {Array.from({ length: 10 }, (_, k) => k + 1).map((n) => (
            <button key={n} type="button" aria-pressed={rpe === n} onClick={() => setRpe(n)} className={`h-11 rounded-xl text-[14px] font-bold ${rpe === n ? 'text-[#050B16]' : 'bg-[#111E33] text-[#C9D4E5]'}`} style={rpe === n ? { background: OR } : undefined}>{n}</button>
          ))}
        </div>
        <div className="mt-1.5 flex justify-between text-[12px] text-[#8A9AB5]"><span>easy</span><span>all out</span></div>
      </div>
      <label className="mt-3.5 flex flex-col gap-1.5 text-[13px] font-semibold text-[#8A9AB5]">Note for Coach Jafar
        <textarea value={notes} onChange={(x) => setNotes(x.target.value)} rows={3} placeholder="Anything he should know?" className="rounded-2xl bg-[#0B1526] border border-[#1C2A42] text-white text-[15px] font-normal p-3 resize-none" />
      </label>
      {err && <div className="mt-2 text-[14px] text-orange-400">{err}</div>}
      <button type="button" disabled={busy || rpe == null} onClick={onSave} className={`${bigBtn} mt-auto mb-[max(28px,env(safe-area-inset-bottom))] pt-0 h-[58px] text-[17px] text-[#050B16] disabled:opacity-50 shrink-0`} style={{ background: OR, boxShadow: `0 8px 24px ${OR}59`, marginTop: 24 }}>{busy ? 'Saving…' : rpe == null ? 'Pick how hard it was' : 'Save workout'}</button>
    </div>
  );
}
