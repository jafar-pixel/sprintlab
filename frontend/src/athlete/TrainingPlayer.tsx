// The Training Lab session player (Ladder layout): the exercise demo fills the top with the set on it,
// the set log sits under it, then what's next. The count follows the athlete: the voice says a number
// only when the camera (pose) or a sensor counts a rep; with neither, the set is logged after it with one
// tap, pre-filled from the plan. Every set is saved with who counted it, each rep's time, the clip, the
// sensor data, the load, effort, notes and the rest taken.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Plus, Repeat, Video as VideoIcon } from 'lucide-react';
import LIB from './drillLibrary.json';
import type { AthleteRow, Me, Video } from './api';
import { CompareStudio } from './CompareStudio';
import { DrillLink, findDrill } from './DrillCard';
import { measure } from './pose';
import type { PoseTrack } from './pose';
import { SensorBar } from './SensorBar';
import type { SensorSummary } from './sensors';
import { SetCamera } from './SetCamera';
import type { SetAnalysis, SetCameraHandle, SetClip } from './SetCamera';
import { drillHistory, keepClip, saveTrainingSession, sensorForSet } from './trainingData';
import type { PlannedExercise, PlannedSession, SetRecord, TrainingRecord } from './trainingData';
import { defaultDose, modeOfDrill } from './trainingReps';
import { exerciseFrom } from './trainingPlan';
import { useAthleteContext } from '../proven/context';
import { useGuides } from './lab/useGuides';
import { doseFor, guideByName } from './lab/labData';
import type { Guide } from './lab/labData';
import { allowed, loadRestrictions, NONE } from './train/adjust';
import type { Restrictions } from './train/adjust';
import { lastLoad, nextLoad } from './progressData';
import type { Effort } from './progressData';
import { Stage } from './workout/Stage';
import { SetLog } from './workout/SetLog';
import { useExerciseInfo } from './workout/exerciseInfo';
import { repCue } from './workout/liveCount';
import { cameraCounts, countingLabel } from './workout/contracts';
import type { LiveCount } from './workout/liveCount';
import { cueParts, introParts, restParts, say1, voice } from './workout/voice';
import type { Part } from './workout/voice';

const CARD = 'rounded-2xl border border-[#1C2A42] bg-[#0B1526]/90 p-4';
const H = 'text-[20px] font-bold text-white';
const DRILLS = [...new Set((LIB as { name: string }[]).map((d) => d.name))];
/** Seconds without a new rep before the screen asks whether the set is done. */
const STALL_S = 12;
const VOICE_KEY = 'proven.voice';
const voicePref = () => { try { return localStorage.getItem(VOICE_KEY) !== 'off'; } catch { return true; } };
const counted = (e: PlannedExercise | undefined) => !!e && (e.unit === 'reps' || e.unit === 'contacts');

/** Sensor reps inside the set so far, as seconds from the set's start. */
function sensorRepTimes(s: SensorSummary | null, fromMs: number): number[] {
  if (!s || s.t0 == null) return [];
  return (s.motion?.reps ?? []).map((r) => (s.t0! + r.start * 1000 - fromMs) / 1000).filter((t) => t >= 0).map((t) => +t.toFixed(2));
}

export function TrainingPlayer({ me, athlete, session: planned, source, programId = null, backLabel = 'Back', onClose, onSaved }: {
  me: Me; athlete: AthleteRow; session: PlannedSession; source: TrainingRecord['source']; programId?: string | null; backLabel?: string;
  onClose: () => void; onSaved?: (rec: TrainingRecord) => Promise<void> | void;
}) {
  const [exercises, setExercises] = useState<PlannedExercise[]>(planned.exercises);
  const [ex, setEx] = useState(0);
  const [set, setSet] = useState(1);
  const [phase, setPhase] = useState<'work' | 'rest' | 'finish'>('work');
  const [left, setLeft] = useState(0);
  const [voiceOn, setVoiceOn] = useState(voicePref);
  const [runTime, setRunTime] = useState('');
  const [load, setLoad] = useState('');
  const [effort, setEffort] = useState<Effort | null>(null);
  const [loadNote, setLoadNote] = useState<string | null>(null);
  const [swapping, setSwapping] = useState(false);
  const [rx, setRx] = useState<Restrictions>(NONE);
  const guides = useGuides();
  const { ctx } = useAthleteContext(athlete.id);
  const [logs, setLogsState] = useState<SetRecord[]>([]);
  const logsRef = useRef<SetRecord[]>([]);
  const setLogs = (f: (l: SetRecord[]) => SetRecord[]) => { logsRef.current = f(logsRef.current); setLogsState(logsRef.current); };
  const [count, setCount] = useState<number>(planned.exercises[0]?.target ?? 0);
  const [sensors, setSensors] = useState<SensorSummary | null>(null);
  const [rpe, setRpe] = useState(6);
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [drillAt, setDrillAt] = useState(() => Date.now());
  const [setAt, setSetAt] = useState(() => Date.now());
  const [clip, setClip] = useState<SetClip | null>(null);
  const [ai, setAi] = useState<SetAnalysis | null>(null);
  const [compare, setCompare] = useState<{ clip: SetClip; track: PoseTrack | null; clips: Video[] } | null>(null);
  const [adding, setAdding] = useState('');
  // live count (camera or sensor), the camera's state, the "set done?" prompt
  const [live, setLive] = useState<LiveCount | null>(null);
  const liveRef = useRef<LiveCount | null>(null);
  const liveTrack = useRef<PoseTrack | null>(null);
  const lastRepAt = useRef(0);
  const [prompt, setPrompt] = useState<{ done: number } | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [recording, setRecording] = useState(false);
  const usedCamera = useRef(false);
  const cam = useRef<SetCameraHandle>(null);
  const awaitClip = useRef<{ idx: number; title: string; drill: string } | null>(null);
  const [equip, setEquip] = useState<Record<string, string>>({});
  const [exNotes, setExNotes] = useState<Record<string, string>>({});
  const restFrom = useRef<{ at: number; change: SetRecord['rest_change'] } | null>(null);
  const uploads = useRef<Promise<void>[]>([]);
  const started = useRef(new Date().toISOString());
  const E = exercises[ex];
  const info = useExerciseInfo(E?.name);
  const nextE = exercises[ex + 1];
  const nextInfo = useExerciseInfo(nextE?.name);
  const mode = useMemo(() => (E ? modeOfDrill(E.name, findDrill(E.name)?.cat) : null), [E]);

  useEffect(() => { voice.on = voiceOn; try { localStorage.setItem(VOICE_KEY, voiceOn ? 'on' : 'off'); } catch { /* private mode */ } if (!voiceOn) voice.stop(); }, [voiceOn]);
  const say = (parts: Part[]) => voice.say(parts);
  useEffect(() => { if (E) say(introParts(E, 1)); return () => voice.stop(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const resetLive = () => { liveRef.current = null; liveTrack.current = null; setLive(null); setPrompt(null); };
  /** The rest just taken goes on the set before it. */
  const endRest = (skipped: boolean) => {
    const r = restFrom.current; restFrom.current = null;
    if (!r) return;
    const secs = Math.round((Date.now() - r.at) / 1000);
    const change = skipped ? 'skipped' : r.change;
    setLogs((l) => l.map((x, i) => (i === l.length - 1 ? { ...x, rest_s: secs, rest_change: change ?? null } : x)));
  };
  const go = (list = exercises, i = ex, s = set) => {
    setPhase('work'); setSetAt(Date.now()); resetLive(); setClip(null); setAi(null);
    const e = list[i]; if (e) say(introParts(e, s));
    if (usedCamera.current && cameraOpen && counted(e)) setTimeout(() => cam.current?.record(), 0);
  };
  useEffect(() => {
    if (phase !== 'rest') return;
    const id = setInterval(() => setLeft((s) => {
      if (s <= 1) { clearInterval(id); endRest(false); go(); return 0; }
      if (s === 11) say(say1('ten-seconds', 'Ten seconds.'));
      return s - 1;
    }), 1000);
    return () => clearInterval(id);
  }, [phase]); // eslint-disable-line react-hooks/exhaustive-deps
  // A clip's AI count (after the set is filmed) fills the counter; the athlete can still correct it.
  useEffect(() => { if (ai && phase === 'work' && aiTrusted(ai) && !liveRef.current && cameraCounts(E?.name)) setCount(ai.vr.reps); }, [ai]); // eslint-disable-line react-hooks/exhaustive-deps

  /** A new rep was counted: say it, and end the set at the target. */
  const onRep = (c: LiveCount) => {
    if (phase !== 'work' || !counted(E) || !cameraCounts(E.name)) return;
    if (c.reps <= (liveRef.current?.reps ?? 0)) return;
    liveRef.current = c; setLive(c); setCount(c.reps); lastRepAt.current = Date.now(); setPrompt(null);
    const cue = cueParts(repCue(c.reps, E.target));
    say(cue);
  };
  const onRepRef = useRef(onRep); onRepRef.current = onRep;
  // Sensor reps count live when the camera isn't filming the set.
  useEffect(() => {
    if (phase !== 'work' || recording || !counted(E)) return;
    const times = sensorRepTimes(sensors, setAt);
    if (times.length) onRepRef.current({ reps: times.length, times, tracked_pct: 100, source: 'sensor' });
  }, [sensors]); // eslint-disable-line react-hooks/exhaustive-deps
  // No new rep for a while: ask (quietly) whether the set is done.
  useEffect(() => {
    if (phase !== 'work' || !live || live.reps >= (E?.target ?? 0)) return;
    const id = setInterval(() => { if (Date.now() - lastRepAt.current > STALL_S * 1000 && liveRef.current) setPrompt({ done: liveRef.current.reps }); }, 1000);
    return () => clearInterval(id);
  }, [phase, live, E]);

  useEffect(() => { let on = true; void loadRestrictions(athlete.id).then((r) => on && setRx(r)).catch(() => undefined); return () => { on = false; }; }, [athlete.id]);
  // The suggested load for an exercise starts from the last load the athlete used for it.
  useEffect(() => {
    let on = true; setLoad(''); setLoadNote(null); setEffort(null);
    if (E && E.unit === 'reps') void lastLoad(athlete.id, E.name).then((l) => { if (on && l) { setLoad(l); setLoadNote(`Last time: ${l}.`); } }).catch(() => undefined);
    return () => { on = false; };
  }, [E?.name, athlete.id]); // eslint-disable-line react-hooks/exhaustive-deps
  /** Exercises that can stand in for this one: its guide's progression and regression, then guides for the same faults and type, inside the coach's restrictions. */
  const swaps = useMemo(() => {
    const g = E ? guideByName(guides, E.name) : null;
    if (!g) return [] as Guide[];
    const named = [g.regression, g.progression].map((n) => guideByName(guides, n)).filter((x): x is Guide => !!x);
    const same = guides.filter((x) => x.name !== g.name && x.category === g.category && x.faults.some((f) => g.faults.includes(f)));
    return [...new Map([...named, ...same].map((x) => [x.name, x])).values()].filter((x) => x.name !== g.name && allowed(rx, x) && !exercises.some((e) => e.name === x.name)).slice(0, 6);
  }, [E, guides, rx, exercises]);
  const swapTo = (g: Guide) => {
    const d = doseFor(g, ctx?.athlete?.stage ?? null)?.dose ?? E.dose;
    const list = exercises.map((e, i) => (i === ex ? { ...exerciseFrom(g.name, d), slot: e.slot } : e));
    setExercises(list); setSwapping(false); jump(ex, list);
  };

  const onClip = (c: SetClip | null) => {
    setClip(c);
    const w = awaitClip.current;
    if (!c || !w) return;
    // The set already ended at its last rep: keep its clip with the live pose.
    awaitClip.current = null; setClip(null);
    const tr = liveTrack.current;
    uploads.current.push(keepClip(me, { athleteId: athlete.id, drill: w.drill, title: w.title, recorded: c.recorded, blob: c.blob, track: tr, measurements: tr ? measure(tr, me.heightM ?? null) : {} })
      .then((id) => setLogs((l) => l.map((x, i) => (i === w.idx && x.video ? { ...x, video: { ...x.video, id, queued: !id } } : x)))));
  };

  const setDone = (o: { done?: number; lead?: Part[]; early?: boolean } = {}) => {
    const now = Date.now();
    const lv = liveRef.current;
    const done = o.done ?? count;
    const rec: SetRecord = {
      exercise: E.name, set, target: E.target, unit: E.unit, done,
      time_s: E.unit === 'm' && runTime.trim() && Number.isFinite(Number(runTime)) ? Number(runTime) : null,
      load: E.unit === 'reps' && load.trim() ? load.trim() : null,
      effort: E.unit === 'reps' ? effort : null,
      video: ai ? { id: null, queued: true, reps: ai.vr.reps, unit: ai.vr.unit, signal: ai.vr.signal, tracked_pct: ai.vr.tracked_pct }
        : recording && lv?.source === 'camera' ? { id: null, queued: true, reps: lv.reps, unit: 'reps', signal: 'live camera', tracked_pct: lv.tracked_pct }
          : clip ? { id: null, queued: true, reps: null, unit: 'reps', signal: '', tracked_pct: 0 } : null,
      sensor: sensorForSet(sensors, setAt, now),
      started_at: new Date(setAt).toISOString(), ended_at: new Date(now).toISOString(),
      counted_by: lv ? lv.source : 'athlete',
      ...(lv?.times.length ? { rep_times: lv.times } : {}),
      ...(counted(E) && done < E.target ? { ended_early: true } : {}),
      equipment: equip[E.name] ?? null, note: exNotes[E.name]?.trim() || null,
      rest_planned_s: set < E.sets ? E.restS : ex + 1 < exercises.length ? Math.min(120, E.restS) : null,
    };
    const idx = logsRef.current.length;
    setLogs((l) => [...l, rec]);
    if (recording) { awaitClip.current = { idx, drill: E.name, title: `${E.name} · set ${set}` }; cam.current?.stop(); }
    else if (clip) {
      const c = clip, a = ai;
      uploads.current.push(keepClip(me, { athleteId: athlete.id, drill: E.name, title: `${E.name} · set ${set}`, recorded: c.recorded, blob: c.blob, track: a?.track ?? null, measurements: a?.measurements ?? {} })
        .then((id) => setLogs((l) => l.map((x, i) => (i === idx && x.video ? { ...x, video: { ...x.video, id, queued: !id } } : x)))));
    }
    setClip(null); setAi(null); setRunTime(''); setPrompt(null);
    const up = E.unit === 'reps' && set < E.sets ? nextLoad(load, effort) : null;
    setLoadNote(up ? `Set ${set} felt easy, so set ${set + 1} goes up to ${up}.` : null);
    if (up) setLoad(up);
    setEffort(null);
    restFrom.current = { at: now, change: null };
    if (set < E.sets) { setSet(set + 1); setCount(E.target); setLeft(E.restS); setPhase('rest'); say([...(o.lead ?? []), ...restParts(E.restS)]); return; }
    nextExercise(o.lead);
  };
  const doneRef = useRef(setDone); doneRef.current = setDone;
  const jump = (n: number, list = exercises) => {
    if (recording) cam.current?.stop();
    restFrom.current = null;
    setEx(n); setSet(1); setCount(list[n].target); setDrillAt(Date.now()); go(list, n, 1);
  };
  const nextExercise = (lead: Part[] = []) => {
    resetLive();
    if (ex + 1 >= exercises.length) { setPhase('finish'); say([...lead, ...say1('session-done', 'Session done. How hard was it?')]); return; }
    const n = ex + 1, r = Math.min(120, exercises[ex].restS);
    setEx(n); setSet(1); setCount(exercises[n].target); setDrillAt(Date.now()); setClip(null); setAi(null);
    setLeft(r); setPhase('rest'); say([...lead, ...restParts(r)]);
  };
  const addExercise = (name: string) => {
    const d = findDrill(name); if (!d) return;
    const e = exerciseFrom(d.name, defaultDose(d.name, d.cat));
    const list = [...exercises, e]; setExercises(list); setAdding('');
    if (phase === 'finish') jump(list.length - 1, list);
  };
  const openCompare = async (c: SetClip, track: PoseTrack | null) => {
    const h = await drillHistory(athlete.id, E.name).catch(() => ({ clips: [] as Video[] }));
    setCompare({ clip: c, track, clips: h.clips });
  };
  const save = async () => {
    setErr(null);
    try {
      if (uploads.current.length) { setBusy('Saving clips…'); await Promise.allSettled(uploads.current); }
      setBusy('Saving session…');
      const sets = logsRef.current; // clip ids filled in by the uploads
      const rec: TrainingRecord = { source, key: planned.key, title: planned.title, week: planned.week, exercises, sets, rpe, notes, started_at: started.current, ended_at: new Date().toISOString() };
      await saveTrainingSession(me, athlete.id, rec, sensors, programId);
      await onSaved?.(rec);
      onClose();
    } catch (e) { setErr((e as Error).message); } finally { setBusy(null); }
  };
  const doneOf = (name: string) => logs.filter((l) => l.exercise === name).length;
  const queued = logs.filter((l) => l.video?.queued && l.video.id == null).length;
  const counting: 'camera' | 'sensor' | null = recording && counted(E) ? 'camera' : live?.source === 'sensor' ? 'sensor' : null;
  const restNext = E ? (set === 1 && logs.length ? `Next: ${E.name}` : `Next: ${E.unit === 'm' ? 'run' : 'set'} ${set} of ${E.sets}`) : '';

  return (
    <div className="grid xl:grid-cols-[minmax(0,1fr)_420px] gap-4 items-start max-w-7xl" onPointerDown={() => voice.unlock()}>
      <div className="flex flex-col gap-3 min-w-0">
        <div className="flex items-center gap-2">
          <button type="button" onClick={onClose} className="shrink-0 whitespace-nowrap text-sm text-[#FF9A4A] font-semibold">‹ {backLabel}</button>
          <span className="min-w-0 text-[13px] text-[#8A9AB5] truncate">{planned.title}</span>
          {E && phase !== 'finish' && <span className="ml-auto shrink-0 text-[13px] text-[#8A9AB5]">Exercise {ex + 1} of {exercises.length}{E.slot ? ` · ${E.slot}` : ''}</span>}
        </div>

        {phase !== 'finish' && E && (
          <>
            <Stage e={E} set={set} rest={phase === 'rest'} restLeft={left} restNext={restNext} prompt={prompt} counting={counting}
              voiceOn={voiceOn} onVoice={() => setVoiceOn((v) => !v)}
              onSkipRest={() => { setLeft(0); endRest(true); go(); }}
              onAddRest={() => { setLeft((l) => l + 15); if (restFrom.current) restFrom.current.change = 'added'; }}
              onPromptDone={() => setDone({ done: liveRef.current?.reps ?? count, early: true })}
              onPromptMore={() => { lastRepAt.current = Date.now(); setPrompt(null); }} />
            <SetLog e={E} set={set} resting={phase === 'rest'} done={logs.filter((l) => l.exercise === E.name)} count={count} live={!!live} onCount={setCount}
              load={load} onLoad={setLoad} loadNote={loadNote} effort={effort} onEffort={setEffort} runTime={runTime} onRunTime={setRunTime}
              onLog={() => setDone()} info={info} equipment={equip[E.name] ?? null} onEquipment={(v) => setEquip((m) => ({ ...m, [E.name]: v }))}
              note={exNotes[E.name] ?? ''} onNote={(v) => setExNotes((m) => ({ ...m, [E.name]: v }))} athleteId={athlete.id} coach={me.role !== 'athlete'}
              camera={cameraOpen} onCamera={() => setCameraOpen((x) => !x)} />
            {cameraOpen && (
              <SetCamera mode={mode} clip={clip} onClip={onClip} onAnalysis={setAi} heightM={me.heightM} onCompare={(c, tr) => void openCompare(c, tr)}
                onLive={cameraCounts(E.name) ? (c, tr) => { liveTrack.current = tr; onRepRef.current(c); } : undefined} onRecording={(r) => { setRecording(r); if (r) usedCamera.current = true; }} ref={cam} />
            )}
            {(ai || sensorForSet(sensors, setAt, Date.now())) && (
              <div className="flex flex-wrap gap-2 text-[12px]">
                {ai && cameraCounts(E.name) && (aiTrusted(ai) ? <span className="rounded-full border border-[#2BFF88]/40 px-2.5 py-1 text-[#2BFF88]">{countingLabel(E.name)}: {ai.vr.reps} {ai.vr.unit === 's' ? 's' : ai.vr.unit}</span> : <span className="rounded-full border border-[#FF9A4A]/40 px-2.5 py-1 text-[#FF9A4A]">Video: athlete not seen clearly, count yours</span>)}
                <SensorChip s={sensorForSet(sensors, setAt, Date.now())} />
              </div>
            )}
            {nextE ? (
              <button type="button" onClick={() => jump(ex + 1)} className={`${CARD} text-left flex items-center gap-3`}>
                <span className="text-[13px] font-bold text-[#8A9AB5]">Next</span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[16px] font-black text-white truncate">{nextE.name}</span>
                  <span className="block text-[13px] text-[#8A9AB5] truncate">{[nextInfo?.equipment, nextE.dose].filter(Boolean).join(' · ')}</span>
                </span>
              </button>
            ) : <div className={`${CARD} text-[13px] text-[#8A9AB5]`}>Last exercise of the session</div>}
            <div className="flex flex-wrap items-center gap-3">
              {swaps.length > 0 && <button type="button" onClick={() => setSwapping((x) => !x)} className="h-9 px-3 rounded-lg border border-[#2D7BFF]/60 flex items-center gap-1.5 text-[13px] font-semibold text-white"><Repeat className="w-4 h-4" />Swap</button>}
              <button type="button" onClick={() => nextExercise()} className="text-[13px] text-[#8A9AB5] underline">Skip to the next exercise</button>
            </div>
            {swapping && (
              <div className="flex flex-col gap-1.5" aria-label="Swap for">
                <div className="text-[12.5px] text-[#8A9AB5]">Swap {E.name} for an exercise that trains the same thing:</div>
                {swaps.map((g) => (
                  <button key={g.name} type="button" onClick={() => swapTo(g)} className="flex justify-between gap-2 rounded-xl border border-[#2D7BFF]/35 bg-[#0D1728] px-3 py-2.5 text-left text-[14px] text-white">
                    <span className="font-semibold">{g.name}</span><span className="text-[12.5px] text-[#9db0d8]">{doseFor(g, ctx?.athlete?.stage ?? null)?.dose ?? ''}</span>
                  </button>
                ))}
              </div>
            )}
          </>
        )}

        {phase === 'finish' && (
          <div className={`${CARD} flex flex-col gap-3`}>
            <div className={H}>Session done</div>
            <div className="text-[14px] text-[#8A9AB5]">{logs.length} sets · {logs.filter((l) => l.video).length} clips{queued ? ` (${queued} still uploading)` : ''}{logs.some((l) => l.sensor) ? ' · sensor data' : ''}</div>
            <div className="text-[14px] font-semibold">How hard was it? (1 easy – 10 max)</div>
            <div className="grid grid-cols-10 gap-1">
              {Array.from({ length: 10 }, (_, k) => k + 1).map((n) => (
                <button key={n} type="button" onClick={() => setRpe(n)} className={`h-10 rounded-lg text-sm font-semibold ${rpe === n ? 'bg-[#FF7A1A] text-black' : 'bg-[#111E33] text-zinc-300'}`}>{n}</button>
              ))}
            </div>
            <input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder={me.role === 'athlete' ? 'Notes for coach (optional)' : 'Notes (optional)'} className="h-11 rounded-xl bg-[#111E33] border border-[#1C2A42] px-3 text-sm" />
            <button type="button" disabled={!!busy} onClick={() => void save()} className="h-12 rounded-xl bg-[#FF7A1A] text-black font-black disabled:opacity-40">{busy ?? 'Save session'}</button>
            {err && <div className="text-sm text-orange-400">{err}</div>}
          </div>
        )}
      </div>

      <div className="flex flex-col gap-3">
        <SensorBar onSummary={setSensors} age={null} setAt={setAt} drill={E ? { name: E.name, mode, at: drillAt } : null} suggested={mode} />
        <div className={CARD}>
          <div className="text-[15px] font-bold text-white">Today’s session</div>
          <div className="flex flex-col gap-1 mt-2">
            {exercises.map((e, i) => {
              const n = doneOf(e.name), cur = i === ex && phase !== 'finish';
              return (
                <div key={i} className={`flex items-center gap-2 text-[13px] rounded-lg px-2 py-1.5 ${cur ? 'bg-[#FF7A1A]/15 text-white' : n >= e.sets ? 'text-[#5F7396]' : 'text-[#C9D4E5]'}`}>
                  <button type="button" onClick={() => jump(i)} className={`flex-1 truncate text-left ${n >= e.sets && !cur ? 'line-through' : ''}`}>{e.name}</button>
                  {logs.some((l) => l.exercise === e.name && l.video) && <VideoIcon className="w-3.5 h-3.5 text-[#8A9AB5]" />}
                  <span className="tabular-nums">{n ? `${n}/${e.sets} · ` : ''}{e.dose}</span>
                  <DrillLink name="Card" alias={e.name} className="text-[11px] text-[#FF9A4A]" />
                </div>
              );
            })}
          </div>
          <div className="mt-3 flex gap-2">
            <input list="tp-drills" value={adding} onChange={(e) => setAdding(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && addExercise(adding)} placeholder="Add an exercise…" className="flex-1 h-9 rounded-lg bg-[#111E33] border border-[#1C2A42] px-3 text-[13px]" />
            <button type="button" onClick={() => addExercise(adding)} disabled={!findDrill(adding)} aria-label="Add" className="w-9 h-9 rounded-lg border border-[#2A3A56] grid place-items-center disabled:opacity-40"><Plus className="w-4 h-4" /></button>
            <datalist id="tp-drills">{DRILLS.map((d) => <option key={d} value={d} />)}</datalist>
          </div>
        </div>
      </div>

      {compare && <CompareStudio me={me} athleteId={athlete.id} drill={E?.name ?? ''} left={{ url: compare.clip.url, label: 'This set' }} leftTrack={compare.track} clips={compare.clips} onClose={() => setCompare(null)} />}
    </div>
  );
}

/** The AI's count is used only when it saw the athlete in most of the clip. */
export const aiTrusted = (a: SetAnalysis) => a.vr.tracked_pct >= 50 && (a.vr.reps > 0 || a.vr.unit === 's');

function SensorChip({ s }: { s: ReturnType<typeof sensorForSet> }) {
  if (!s) return null;
  return <span className="rounded-full border border-[#22D3EE]/40 px-2.5 py-1 text-[#22D3EE]">Sensor: {s.reps ? `${s.reps} reps` : ''}{s.reps && s.hr_peak ? ' · ' : ''}{s.hr_peak ? `HR ${s.hr_avg}–${s.hr_peak}` : ''}</span>;
}
