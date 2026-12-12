// Strength & Plyo: the self-guided programs, with a guided session player (sets, rest timer,
// voice cues, and the sensors switched to each drill's detector).
import { useEffect, useMemo, useRef, useState } from 'react';
import { Dumbbell, Zap, Volume2, VolumeX, Play, SkipForward, Check } from 'lucide-react';
import type { AthleteRow, Me } from './api';
import { useMuscleStatus, type GroupKey } from '../proven/muscleStatus';
import { DrillLink, findDrill } from './DrillCard';
import { SensorBar } from './SensorBar';
import type { SensorSummary } from './sensors';
import { modeOfDrill } from './trainingReps';
import { KIND_NAME, LEVEL_NAME, WEEKS, buildSession, levelOf, loadDone, saveDone, type Kind, type SetLog, type SgDone, type SgSession } from './selfGuided';
import { fmtDate } from './ui';

const CARD = 'rounded-2xl border border-[#1C2A42] bg-[#0B1526]/90 p-4';
const H = 'text-[20px] font-bold text-white';

function say(text: string, on: boolean) {
  const ss = typeof window !== 'undefined' ? window.speechSynthesis : undefined;
  if (!ss || !on) return;
  ss.cancel(); const u = new SpeechSynthesisUtterance(text); u.rate = 0.95; ss.speak(u);
}

export function SelfGuided({ me, athlete }: { me: Me; athlete: AthleteRow }) {
  const ms = useMuscleStatus(athlete.id);
  const age = athlete.date_of_birth ? Math.floor((Date.now() - new Date(athlete.date_of_birth).getTime()) / (365.25 * 864e5)) : ms?.age ?? null;
  const level = levelOf(age);
  const limiters = useMemo(() => (ms ? (Object.keys(ms.groups) as GroupKey[]).filter((k) => ms.groups[k]!.status === 'limiter') : []), [ms]);
  const [kind, setKind] = useState<Kind>(() => { try { return (localStorage.getItem(`proven.sg.kind.${athlete.id}`) as Kind) || 'strength'; } catch { return 'strength'; } });
  const [done, setDone] = useState<SgDone[]>([]);
  const [playing, setPlaying] = useState<SgSession | null>(null);
  const reload = () => { void loadDone(athlete.id).then(setDone).catch(() => setDone([])); };
  useEffect(reload, [athlete.id]);
  const pickKind = (k: Kind) => { setKind(k); try { localStorage.setItem(`proven.sg.kind.${athlete.id}`, k); } catch { /* private mode */ } };
  const doneKeys = new Set(done.map((d) => d.key));
  const sessions = Array.from({ length: WEEKS }, (_, i) => (['A', 'B'] as const).map((d) => buildSession(kind, level, i + 1, d, limiters))).flat();
  const next = sessions.find((s) => !doneKeys.has(s.key)) ?? sessions[sessions.length - 1];

  if (playing) return <Player me={me} athlete={athlete} session={playing} onClose={() => { setPlaying(null); reload(); }} />;
  return (
    <div className="flex flex-col gap-4 max-w-5xl">
      <div className="grid sm:grid-cols-2 gap-3">
        {(['strength', 'plyo'] as Kind[]).map((k) => (
          <button key={k} type="button" onClick={() => pickKind(k)}
            className={`text-left rounded-2xl border-2 p-4 flex items-center gap-4 ${kind === k ? 'border-[#FF7A1A] bg-[#FF7A1A]/10 shadow-[0_0_18px_#FF7A1A33]' : 'border-[#1C2A42] bg-[#0B1526]/90 hover:border-[#2A3A56]'}`}>
            <span className={`w-12 h-12 rounded-xl grid place-items-center ${kind === k ? 'bg-[#FF7A1A] text-black' : 'bg-[#111E33] text-[#C9D4E5]'}`}>{k === 'strength' ? <Dumbbell className="w-6 h-6" /> : <Zap className="w-6 h-6" />}</span>
            <span>
              <span className="block text-[18px] font-bold text-white">{KIND_NAME[k]}</span>
              <span className="block text-[13px] text-[#8A9AB5]">{WEEKS} weeks · 2 sessions a week · {LEVEL_NAME[level]}</span>
            </span>
          </button>
        ))}
      </div>

      <div className={`${CARD} flex flex-col gap-3`}>
        <div className="flex flex-wrap items-center gap-2">
          <div className={H}>Next: {next.title.replace(`${KIND_NAME[kind]} · `, '')}</div>
          <button type="button" onClick={() => setPlaying(next)} className="ml-auto h-11 px-5 rounded-xl bg-[#FF7A1A] text-black font-black flex items-center gap-2 shadow-[0_0_18px_#FF7A1A55]"><Play className="w-4 h-4" fill="currentColor" />Start guided session</button>
        </div>
        {limiters.length > 0 && <div className="text-[13px] text-[#8A9AB5]">Drills picked for {athlete.first_name}’s limiters from the latest assessment: {limiters.map((g) => g.replace('_', ' ')).join(', ')}.</div>}
        <div className="flex flex-col gap-1.5">
          {next.exercises.map((e, i) => (
            <div key={i} className="flex items-center gap-3 rounded-xl border border-[#1C2A42] bg-[#0D1728] px-3 py-2">
              <span className="w-24 shrink-0 text-[12px] text-[#8A9AB5]">{e.slot}</span>
              <DrillLink name={e.name} className="flex-1 min-w-0 text-[15px] font-semibold text-left truncate" />
              <span className="text-[14px] font-bold text-[#FF9A4A] whitespace-nowrap">{e.dose}</span>
            </div>
          ))}
        </div>
      </div>

      <div className={CARD}>
        <div className={H}>The {WEEKS} weeks</div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-3">
          {Array.from({ length: WEEKS }, (_, w) => (
            <div key={w} className="rounded-xl border border-[#1C2A42] bg-[#0D1728] p-3">
              <div className="text-[13px] font-bold text-white">Week {w + 1}{w === WEEKS - 1 ? ' · lighter' : ''}</div>
              {(['A', 'B'] as const).map((d) => {
                const s = sessions.find((x) => x.week === w + 1 && x.day === d)!;
                const got = done.find((x) => x.key === s.key);
                return (
                  <button key={d} type="button" onClick={() => setPlaying(s)} className="mt-1.5 w-full flex items-center gap-2 text-left text-[13px] rounded-lg px-2 py-1.5 hover:bg-[#111E33]">
                    <span className={`w-5 h-5 rounded-full grid place-items-center ${got ? 'bg-[#2BFF88] text-black' : 'border border-[#2A3A56]'}`}>{got && <Check className="w-3.5 h-3.5" />}</span>
                    Session {d}{got ? <span className="ml-auto text-[11px] text-[#8A9AB5]">{fmtDate(got.created_at)}</span> : null}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function Player({ me, athlete, session, onClose }: { me: Me; athlete: AthleteRow; session: SgSession; onClose: () => void }) {
  const [ex, setEx] = useState(0);
  const [set, setSet] = useState(1);
  const [phase, setPhase] = useState<'work' | 'rest' | 'finish'>('work');
  const [left, setLeft] = useState(0);
  const [voice, setVoice] = useState(true);
  const [logs, setLogs] = useState<SetLog[]>([]);
  const [count, setCount] = useState<number>(session.exercises[0]?.target ?? 0);
  const [sensors, setSensors] = useState<SensorSummary | null>(null);
  const [rpe, setRpe] = useState(6);
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [drillAt, setDrillAt] = useState(() => Date.now());
  const voiceRef = useRef(voice); voiceRef.current = voice;
  const E = session.exercises[ex];
  const unitWord = (e = E) => (e.unit === 'reps' ? '' : e.unit === 'contacts' ? ' contacts' : e.unit === 's' ? ' seconds' : ' metres');
  const announce = (i: number) => { const e = session.exercises[i]; if (e) say(`${e.name}. ${e.sets} sets of ${e.target}${unitWord(e)}${e.perSide ? ' each side' : ''}.`, voiceRef.current); };
  useEffect(() => { announce(0); return () => window.speechSynthesis?.cancel(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (phase !== 'rest') return;
    const id = setInterval(() => setLeft((s) => {
      if (s <= 1) { clearInterval(id); setPhase('work'); say('Go.', voiceRef.current); return 0; }
      if (s === 11) say('Ten seconds.', voiceRef.current);
      return s - 1;
    }), 1000);
    return () => clearInterval(id);
  }, [phase]);

  const setDone = () => {
    setLogs((l) => [...l, { exercise: E.name, set, done: count, counted: null }]);
    if (set < E.sets) { setSet(set + 1); setLeft(E.restS); setPhase('rest'); say(`Rest ${E.restS} seconds.`, voice); return; }
    nextExercise();
  };
  const nextExercise = () => {
    if (ex + 1 >= session.exercises.length) { setPhase('finish'); say('Session done. How hard was it?', voice); return; }
    const n = ex + 1; setEx(n); setSet(1); setCount(session.exercises[n].target); setDrillAt(Date.now());
    setLeft(Math.min(120, session.exercises[ex].restS)); setPhase('rest'); announce(n);
  };
  const save = async () => {
    setBusy(true); setErr(null);
    try { await saveDone(athlete.id, session, logs, rpe, notes, sensors); onClose(); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  const cat = findDrill(E?.name)?.cat;

  return (
    <div className="grid xl:grid-cols-[minmax(0,1fr)_420px] gap-4 items-start max-w-6xl">
      <div className="flex flex-col gap-3">
        <div className="flex items-center gap-2">
          <button type="button" onClick={onClose} className="text-sm text-[#FF9A4A] font-semibold">‹ Programs</button>
          <span className="text-[13px] text-[#8A9AB5] truncate">{session.title}</span>
          <button type="button" onClick={() => { setVoice((v) => !v); window.speechSynthesis?.cancel(); }} className="ml-auto h-9 px-3 rounded-lg border border-[#2A3A56] flex items-center gap-1.5 text-[13px]">{voice ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}Voice {voice ? 'on' : 'off'}</button>
        </div>

        {phase !== 'finish' && E && (
          <div className={`${CARD} flex flex-col gap-4`}>
            <div className="flex items-center gap-2 text-[13px] text-[#8A9AB5]">Exercise {ex + 1} of {session.exercises.length} · {E.slot}</div>
            <div className="flex flex-wrap items-baseline gap-3">
              <DrillLink name={E.name} className="text-[28px] font-black text-white text-left leading-tight" />
              <span className="text-[18px] font-bold text-[#FF9A4A]">{E.dose}</span>
            </div>
            <div className="flex gap-1.5">
              {Array.from({ length: E.sets }, (_, i) => <span key={i} className={`h-2 flex-1 rounded-full ${i + 1 < set || (i + 1 === set && phase === 'rest') ? 'bg-[#2BFF88]' : i + 1 === set ? 'bg-[#FF7A1A]' : 'bg-[#1C2A42]'}`} />)}
            </div>
            {phase === 'rest' ? (
              <div className="rounded-2xl bg-[#0D1728] border border-[#1C2A42] p-6 flex flex-col items-center gap-3">
                <div className="text-[14px] text-[#8A9AB5]">Rest, then set {set}{set === 1 ? ` of ${E.name}` : ''}</div>
                <div className="text-[64px] font-black tabular-nums text-white leading-none">{Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}</div>
                <button type="button" onClick={() => { setLeft(0); setPhase('work'); say('Go.', voice); }} className="h-10 px-4 rounded-xl border border-[#2A3A56] flex items-center gap-2 text-sm"><SkipForward className="w-4 h-4" />Skip rest</button>
              </div>
            ) : (
              <div className="rounded-2xl bg-[#0D1728] border border-[#1C2A42] p-5 flex flex-col items-center gap-4">
                <div className="text-[15px] text-[#C9D4E5]">Set {set} of {E.sets}{E.perSide ? ' · each side' : ''}</div>
                <div className="flex items-center gap-5">
                  <button type="button" onClick={() => setCount((c) => Math.max(0, c - (E.unit === 's' ? 5 : 1)))} className="w-12 h-12 rounded-full border border-[#2A3A56] text-2xl">−</button>
                  <div className="text-center"><div className="text-[56px] font-black tabular-nums leading-none">{count}</div><div className="text-[13px] text-[#8A9AB5]">{E.unit === 'reps' ? 'reps' : E.unit === 'contacts' ? 'contacts' : E.unit === 's' ? 'seconds' : 'metres'} done</div></div>
                  <button type="button" onClick={() => setCount((c) => c + (E.unit === 's' ? 5 : 1))} className="w-12 h-12 rounded-full border border-[#2A3A56] text-2xl">+</button>
                </div>
                <button type="button" onClick={setDone} className="h-12 px-8 rounded-xl bg-[#FF7A1A] text-black text-[16px] font-black shadow-[0_0_18px_#FF7A1A55]">Set done</button>
              </div>
            )}
            <button type="button" onClick={nextExercise} className="self-start text-[13px] text-[#8A9AB5] underline">Skip to the next exercise</button>
          </div>
        )}

        {phase === 'finish' && (
          <div className={`${CARD} flex flex-col gap-3`}>
            <div className={H}>Session done</div>
            <div className="text-[14px] text-[#8A9AB5]">{logs.length} sets logged.</div>
            <div className="text-[14px] font-semibold">How hard was it? (1 easy – 10 max)</div>
            <div className="grid grid-cols-10 gap-1">
              {Array.from({ length: 10 }, (_, k) => k + 1).map((n) => (
                <button key={n} type="button" onClick={() => setRpe(n)} className={`h-10 rounded-lg text-sm font-semibold ${rpe === n ? 'bg-[#FF7A1A] text-black' : 'bg-[#111E33] text-zinc-300'}`}>{n}</button>
              ))}
            </div>
            <input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder={me.role === 'athlete' ? 'Notes for coach (optional)' : 'Notes (optional)'} className="h-11 rounded-xl bg-[#111E33] border border-[#1C2A42] px-3 text-sm" />
            <button type="button" disabled={busy} onClick={() => void save()} className="h-12 rounded-xl bg-[#FF7A1A] text-black font-black disabled:opacity-40">{busy ? 'Saving…' : 'Save session'}</button>
            {err && <div className="text-sm text-orange-400">{err}</div>}
          </div>
        )}
      </div>

      <div className="flex flex-col gap-3">
        <SensorBar onSummary={setSensors} age={null} drill={E ? { name: E.name, mode: modeOfDrill(E.name, cat), at: drillAt } : null} suggested={E ? modeOfDrill(E.name, cat) : null} />
        <div className={CARD}>
          <div className="text-[15px] font-bold text-white">Today’s session</div>
          <div className="flex flex-col gap-1 mt-2">
            {session.exercises.map((e, i) => (
              <div key={i} className={`flex items-center gap-2 text-[13px] rounded-lg px-2 py-1.5 ${i === ex && phase !== 'finish' ? 'bg-[#FF7A1A]/15 text-white' : i < ex || phase === 'finish' ? 'text-[#5F7396] line-through' : 'text-[#C9D4E5]'}`}>
                <span className="flex-1 truncate">{e.name}</span><span>{e.dose}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
