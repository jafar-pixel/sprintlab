// The Training Lab session player: one exercise at a time, sets, rest timer and voice, with the
// set's camera / player (AI rep count) and the sensors. Every set is saved with the athlete's
// count, the AI's count, the sensor reps and heart rate, and its clip.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Plus, Repeat, SkipForward, Video as VideoIcon, Volume2, VolumeX } from 'lucide-react';
import LIB from './drillLibrary.json';
import type { AthleteRow, Me, Video } from './api';
import { CompareStudio } from './CompareStudio';
import { DrillLink, findDrill } from './DrillCard';
import { ExerciseDemo } from './lab/ExerciseDemo';
import type { PoseTrack } from './pose';
import { SensorBar } from './SensorBar';
import type { SensorSummary } from './sensors';
import { SetCamera } from './SetCamera';
import type { SetAnalysis, SetClip } from './SetCamera';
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

const CARD = 'rounded-2xl border border-[#1C2A42] bg-[#0B1526]/90 p-4';
const H = 'text-[20px] font-bold text-white';
const DRILLS = [...new Set((LIB as { name: string }[]).map((d) => d.name))];

function say(text: string, on: boolean) {
  const ss = typeof window !== 'undefined' ? window.speechSynthesis : undefined;
  if (!ss || !on) return;
  ss.cancel(); const u = new SpeechSynthesisUtterance(text); u.rate = 0.95; ss.speak(u);
}
const unitWord = (e: PlannedExercise) => (e.unit === 'reps' ? 'reps' : e.unit === 'contacts' ? 'contacts' : e.unit === 's' ? 'seconds' : 'metres');

export function TrainingPlayer({ me, athlete, session: planned, source, programId = null, backLabel = 'Back', onClose, onSaved }: {
  me: Me; athlete: AthleteRow; session: PlannedSession; source: TrainingRecord['source']; programId?: string | null; backLabel?: string;
  onClose: () => void; onSaved?: (rec: TrainingRecord) => Promise<void> | void;
}) {
  const [exercises, setExercises] = useState<PlannedExercise[]>(planned.exercises);
  const [ex, setEx] = useState(0);
  const [set, setSet] = useState(1);
  const [phase, setPhase] = useState<'work' | 'rest' | 'finish'>('work');
  const [left, setLeft] = useState(0);
  const [voice, setVoice] = useState(false);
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
  const uploads = useRef<Promise<void>[]>([]);
  const started = useRef(new Date().toISOString());
  const voiceRef = useRef(voice); voiceRef.current = voice;
  const E = exercises[ex];
  const mode = useMemo(() => (E ? modeOfDrill(E.name, findDrill(E.name)?.cat) : null), [E]);
  const announce = (i: number, list = exercises) => { const e = list[i]; if (e) say(`${e.name}. ${e.sets} sets of ${e.target} ${unitWord(e)}${e.perSide ? ' each side' : ''}.`, voiceRef.current); };
  useEffect(() => { announce(0); return () => window.speechSynthesis?.cancel(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (phase !== 'rest') return;
    const id = setInterval(() => setLeft((s) => {
      if (s <= 1) { clearInterval(id); setPhase('work'); setSetAt(Date.now()); say('Go.', voiceRef.current); return 0; }
      if (s === 11) say('Ten seconds.', voiceRef.current);
      return s - 1;
    }), 1000);
    return () => clearInterval(id);
  }, [phase]);
  // The AI's count fills the counter; the athlete can still correct it.
  useEffect(() => { if (ai && phase === 'work' && aiTrusted(ai)) setCount(ai.vr.reps); }, [ai]); // eslint-disable-line react-hooks/exhaustive-deps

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
  const go = () => { setPhase('work'); setSetAt(Date.now()); };
  const setDone = () => {
    const now = Date.now();
    const rec: SetRecord = {
      exercise: E.name, set, target: E.target, unit: E.unit, done: count,
      time_s: E.unit === 'm' && runTime.trim() && Number.isFinite(Number(runTime)) ? Number(runTime) : null,
      load: E.unit === 'reps' && load.trim() ? load.trim() : null,
      effort: E.unit === 'reps' ? effort : null,
      video: ai ? { id: null, queued: true, reps: ai.vr.reps, unit: ai.vr.unit, signal: ai.vr.signal, tracked_pct: ai.vr.tracked_pct } : clip ? { id: null, queued: true, reps: null, unit: 'reps', signal: '', tracked_pct: 0 } : null,
      sensor: sensorForSet(sensors, setAt, now),
      started_at: new Date(setAt).toISOString(), ended_at: new Date(now).toISOString(),
    };
    const idx = logs.length;
    setLogs((l) => [...l, rec]);
    if (clip) {
      const c = clip, a = ai;
      uploads.current.push(keepClip(me, { athleteId: athlete.id, drill: E.name, title: `${E.name} · set ${set}`, recorded: c.recorded, blob: c.blob, track: a?.track ?? null, measurements: a?.measurements ?? {} })
        .then((id) => setLogs((l) => l.map((x, i) => (i === idx && x.video ? { ...x, video: { ...x.video, id, queued: !id } } : x)))));
    }
    setClip(null); setAi(null); setRunTime('');
    const up = E.unit === 'reps' && set < E.sets ? nextLoad(load, effort) : null;
    setLoadNote(up ? `Set ${set} felt easy, so set ${set + 1} goes up to ${up}.` : null);
    if (up) setLoad(up);
    setEffort(null);
    if (set < E.sets) { setSet(set + 1); setCount(E.target); setLeft(E.restS); setPhase('rest'); say(`Rest ${E.restS} seconds.`, voice); return; }
    nextExercise();
  };
  const jump = (n: number, list = exercises) => {
    setEx(n); setSet(1); setCount(list[n].target); setDrillAt(Date.now()); setClip(null); setAi(null); go(); announce(n, list);
  };
  const nextExercise = () => {
    if (ex + 1 >= exercises.length) { setPhase('finish'); say('Session done. How hard was it?', voice); return; }
    const n = ex + 1; setEx(n); setSet(1); setCount(exercises[n].target); setDrillAt(Date.now()); setClip(null); setAi(null);
    setLeft(Math.min(120, exercises[ex].restS)); setPhase('rest'); announce(n);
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

  return (
    <div className="grid xl:grid-cols-[minmax(0,1fr)_420px] gap-4 items-start max-w-7xl">
      <div className="flex flex-col gap-3 min-w-0">
        <div className="flex items-center gap-2">
          <button type="button" onClick={onClose} className="shrink-0 whitespace-nowrap text-sm text-[#FF9A4A] font-semibold">‹ {backLabel}</button>
          <span className="min-w-0 text-[13px] text-[#8A9AB5] truncate">{planned.title}</span>
          <button type="button" onClick={() => { setVoice((v) => !v); window.speechSynthesis?.cancel(); }} className="ml-auto shrink-0 whitespace-nowrap h-9 px-3 rounded-lg border border-[#2A3A56] flex items-center gap-1.5 text-[13px]">{voice ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}Voice {voice ? 'on' : 'off'}</button>
        </div>

        {phase !== 'finish' && E && (
          <div className={`${CARD} flex flex-col gap-4`}>
            <div className="flex items-center gap-2 text-[13px] text-[#8A9AB5]">Exercise {ex + 1} of {exercises.length}{E.slot ? ` · ${E.slot}` : ''}</div>
            <div className="flex flex-wrap items-baseline gap-3">
              <DrillLink name={E.name} className="text-[28px] font-black text-white text-left leading-tight" />
              <span className="text-[18px] font-bold text-[#FF9A4A]">{E.dose}</span>
            </div>
            {phase !== 'rest' && <ExerciseDemo name={E.name} dose={E.dose} />}
            <div className="flex gap-1.5">
              {Array.from({ length: E.sets }, (_, i) => <span key={i} className={`h-2 flex-1 rounded-full ${i + 1 < set || (i + 1 === set && phase === 'rest') ? 'bg-[#2BFF88]' : i + 1 === set ? 'bg-[#FF7A1A]' : 'bg-[#1C2A42]'}`} />)}
            </div>

            {phase === 'rest' ? (
              <div className="rounded-2xl bg-[#0D1728] border border-[#1C2A42] p-6 flex flex-col items-center gap-3">
                <div className="text-[14px] text-[#8A9AB5]">Rest, then set {set}{set === 1 ? ` of ${E.name}` : ''}</div>
                <div className="text-[64px] font-black tabular-nums text-white leading-none">{Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}</div>
                {logs.length > 0 && <LastSet r={logs[logs.length - 1]} />}
                <button type="button" onClick={() => { setLeft(0); go(); say('Go.', voice); }} className="h-10 px-4 rounded-xl border border-[#2A3A56] flex items-center gap-2 text-sm"><SkipForward className="w-4 h-4" />Skip rest</button>
              </div>
            ) : (
              <>
                <SetCamera mode={mode} clip={clip} onClip={setClip} onAnalysis={setAi} heightM={me.heightM} onCompare={(c, tr) => void openCompare(c, tr)} />
                <div className="rounded-2xl bg-[#0D1728] border border-[#1C2A42] p-5 flex flex-col items-center gap-4">
                  {E.unit === 'm' ? (
                    // A sprint: each set is one run. Record the run and its time, not metres.
                    <>
                      <div className="text-[15px] text-[#C9D4E5]">Run {set} of {E.sets}{E.target ? ` · ${E.target} m` : ''}</div>
                      <label className="flex flex-col items-center gap-1">
                        <span className="text-[13px] text-[#8A9AB5]">Time (s) · from the gates, a sensor or a stopwatch</span>
                        <input value={runTime} onChange={(e) => setRunTime(e.target.value.replace(/[^0-9.]/g, ''))} inputMode="decimal" placeholder="–.––" aria-label="Run time in seconds"
                          className="w-40 h-14 rounded-xl bg-[#111E33] border border-[#2A3A56] text-center text-[32px] font-black tabular-nums" />
                      </label>
                    </>
                  ) : (
                    <>
                      <div className="text-[15px] text-[#C9D4E5]">Set {set} of {E.sets}{E.perSide ? ' · each side' : ''}</div>
                      <div className="flex items-center gap-5">
                        <button type="button" aria-label="One less" onClick={() => setCount((c) => Math.max(0, c - (E.unit === 's' ? 5 : 1)))} className="w-12 h-12 rounded-full border border-[#2A3A56] text-2xl">−</button>
                        <div className="text-center"><div className="text-[56px] font-black tabular-nums leading-none">{count}</div><div className="text-[13px] text-[#8A9AB5]">{E.unit === 's' ? 'seconds held' : E.unit === 'contacts' ? 'contacts' : 'reps'}{ai && aiTrusted(ai) ? ' · counted by video' : ''}</div></div>
                        <button type="button" aria-label="One more" onClick={() => setCount((c) => c + (E.unit === 's' ? 5 : 1))} className="w-12 h-12 rounded-full border border-[#2A3A56] text-2xl">+</button>
                      </div>
                      {E.unit === 'reps' && (
                        <>
                          <label className="flex items-center gap-2 text-[13px] text-[#8A9AB5]">Load
                            <input value={load} onChange={(e) => setLoad(e.target.value)} placeholder="BW, 20 kg, red band" aria-label="Load"
                              className="w-40 h-10 rounded-lg bg-[#111E33] border border-[#2A3A56] px-2 text-[15px] text-white" />
                          </label>
                          {loadNote && <div className="text-[12.5px] text-[#8ff0b8]">{loadNote}</div>}
                          <div className="w-full">
                            <div className="text-center text-[12px] text-[#8A9AB5] mb-1.5">How hard was this set?</div>
                            <div className="grid grid-cols-4 gap-1.5" role="radiogroup" aria-label="How hard was this set">
                              {([['easy', 'Easy', '#3DDC97'], ['good', 'Good', '#2D7BFF'], ['hard', 'Hard', '#FF7A1F'], ['max', 'Max', '#ff4d6d']] as const).map(([k, l, c]) => (
                                <button key={k} type="button" role="radio" aria-checked={effort === k} onClick={() => setEffort(k)}
                                  className="h-11 rounded-xl border text-[13.5px] font-bold text-white" style={{ borderColor: `${c}${effort === k ? '' : '77'}`, background: effort === k ? `${c}40` : `${c}12` }}>{l}</button>
                              ))}
                            </div>
                          </div>
                        </>
                      )}
                    </>
                  )}
                  {(ai || sensorForSet(sensors, setAt, Date.now())) && (
                    <div className="flex flex-wrap justify-center gap-2 text-[12px]">
                      {ai && (aiTrusted(ai) ? <span className="rounded-full border border-[#2BFF88]/40 px-2.5 py-1 text-[#2BFF88]">Video: {ai.vr.reps} {ai.vr.unit === 's' ? 's' : ai.vr.unit}</span> : <span className="rounded-full border border-[#FF9A4A]/40 px-2.5 py-1 text-[#FF9A4A]">Video: athlete not seen clearly, count yours</span>)}
                      <SensorChip s={sensorForSet(sensors, setAt, Date.now())} />
                    </div>
                  )}
                  <button type="button" onClick={setDone} className="h-12 px-8 rounded-xl bg-[#FF7A1A] text-black text-[16px] font-black shadow-[0_0_18px_#FF7A1A55]">{E.unit === 'm' ? 'Run done' : 'Set done'}</button>
                </div>
              </>
            )}
            <div className="flex flex-wrap items-center gap-3">
              {swaps.length > 0 && <button type="button" onClick={() => setSwapping((x) => !x)} className="h-9 px-3 rounded-lg border border-[#2D7BFF]/60 flex items-center gap-1.5 text-[13px] font-semibold text-white"><Repeat className="w-4 h-4" />Swap</button>}
              <button type="button" onClick={nextExercise} className="text-[13px] text-[#8A9AB5] underline">Skip to the next exercise</button>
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
          </div>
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
function LastSet({ r }: { r: SetRecord }) {
  return (
    <div className="flex flex-wrap justify-center gap-2 text-[12px] text-[#C9D4E5]">
      <span>Last set: {r.done} {r.unit === 's' ? 's' : r.unit}</span>
      {r.video?.reps != null && <span className="text-[#2BFF88]">video {r.video.reps}</span>}
      {r.sensor && <span className="text-[#22D3EE]">sensor {r.sensor.reps || ''}{r.sensor.hr_peak ? ` HR ${r.sensor.hr_peak}` : ''}</span>}
    </div>
  );
}
