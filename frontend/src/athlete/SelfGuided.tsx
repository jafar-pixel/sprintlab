// Strength & Plyo: the self-guided programs, with a guided session player (sets, rest timer,
// voice cues, and the sensors switched to each drill's detector).
import { useEffect, useMemo, useState } from 'react';
import { Dumbbell, Zap, Play, Check } from 'lucide-react';
import type { AthleteRow, Me } from './api';
import { useMuscleStatus, type GroupKey } from '../proven/muscleStatus';
import { DrillLink } from './DrillCard';
import { KIND_NAME, LEVEL_NAME, WEEKS, buildSession, levelOf, loadDone, type Kind, type SgDone, type SgSession } from './selfGuided';
import { TrainingPlayer } from './TrainingPlayer';
import { fmtDate } from './ui';

const CARD = 'rounded-2xl border border-[#1C2A42] bg-[#0B1526]/90 p-4';
const H = 'text-[20px] font-bold text-white';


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

  if (playing) return <TrainingPlayer me={me} athlete={athlete} session={playing} source="self_guided" backLabel="Programs" onClose={() => { setPlaying(null); reload(); }} />;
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
              <span className="hidden sm:block w-24 shrink-0 text-[12px] text-[#8A9AB5]">{e.slot}</span>
              <DrillLink name={e.name} className="flex-1 min-w-0 text-[15px] font-semibold text-left" />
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
