// Live Coaching: run today's session with the athlete in front of you.
// Drill by drill: set counter, rep / set timer and rest countdown, the cue for that drill
// (spoken on tap), "Complete rep" / "Needs work" logged to the athlete's training record.
import { useCallback, useEffect, useRef, useState } from 'react';
import { sb } from '../proven/cloud';
import type { Me } from './api';
import { setsOf } from './Prescribe';
import { finishSession, loadProgram, logSet, pickSession } from './training';
import type { Log, Program, RepRow } from './training';
import { Panel, Tag } from './ui';

const mmss = (s: number) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export function LiveCoaching({ me, athleteId, athleteName }: { me: Me; athleteId: string; athleteName: string }) {
  const [st, setSt] = useState<{ program: Program | null; logs: Log[]; reps: RepRow[] } | null>(null);
  const [d, setD] = useState(0);
  const [clock, setClock] = useState(0);
  const [running, setRunning] = useState(false);
  const [rest, setRest] = useState(0);
  const [restLen, setRestLen] = useState(90);
  const [cues, setCues] = useState<Record<string, string>>({});
  const [err, setErr] = useState<string | null>(null);
  const [rpe, setRpe] = useState(7);
  const [done, setDone] = useState(false);
  const tick = useRef<number | null>(null);

  const load = useCallback(async () => { try { setSt(await loadProgram(athleteId)); } catch (e) { setErr((e as Error).message); } }, [athleteId]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    tick.current = window.setInterval(() => {
      setClock((c) => (running ? c + 1 : c));
      setRest((r) => (r > 0 ? r - 1 : 0));
    }, 1000);
    return () => { if (tick.current) window.clearInterval(tick.current); };
  }, [running]);

  const pick = st?.program ? pickSession(st.program, st.logs) : null;
  const blocks = pick?.session.blocks ?? [];
  useEffect(() => {
    if (!sb || !blocks.length) return;
    void sb.from('exercise_library').select('name, cue').in('name', blocks.map((b) => b.name)).then(({ data }) => setCues(Object.fromEntries((data ?? []).filter((x) => x.cue).map((x) => [x.name, x.cue as string]))));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pick?.session.key]);

  if (!st) return <div className="text-sm text-[#8A9AB5]">Loading…</div>;
  if (!st.program || !pick) return <Panel title="Live Coaching"><div className="text-[12px] text-[#8A9AB5]">No training plan yet — create one on Prescribe.</div></Panel>;
  const { program, reps } = st;
  const { week, session } = pick;
  const b = blocks[d];
  const total = b ? setsOf(b.dose) : 0;
  const mine = (i: number) => reps.filter((r) => r.week === week.week && r.session_key === session.key && r.drill_index === i);
  const doneSets = b ? mine(d).length : 0;
  const cue = b ? (cues[b.name] ?? b.note?.replace(/^(Fix|Exploit): /, '') ?? 'Stay tall, push the ground back') : '';

  const rep = async (result: 'completed' | 'needs_work') => {
    if (!b) return;
    setErr(null);
    try {
      await logSet(me.userId, program, week.week, session.key, d, doneSets + 1, result);
      await load();
      if (doneSets + 1 >= total && d < blocks.length - 1) { setD(d + 1); setRest(restLen); }
      else setRest(restLen);
    } catch (e) { setErr((e as Error).message); }
  };
  const speak = () => { try { const u = new SpeechSynthesisUtterance(cue); u.rate = 0.95; speechSynthesis.cancel(); speechSynthesis.speak(u); } catch { /* no speech */ } };
  const finish = async () => { try { await finishSession(program, week.week, session.key, rpe, `Live coached · ${mmss(clock)}`, null, me.profileId); setDone(true); await load(); } catch (e) { setErr((e as Error).message); } };

  return (
    <div className="grid lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] gap-3">
      <Panel title={`Training Session – ${session.title}`} right={<Tag tone="muted">Week {week.week} · {athleteName}</Tag>} glow>
        {!b ? <div className="text-[13px] text-[#8A9AB5]">This session has no drills.</div> : (
          <div className="flex flex-col gap-3">
            <div className="flex items-baseline gap-3">
              <div className="text-[22px] font-black text-white">{b.name}</div>
              <div className="text-[13px] text-[#8A9AB5]">{b.dose}</div>
              <div className="ml-auto text-[13px] font-bold text-[#FF9A4A]">Drill {d + 1} of {blocks.length}</div>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div className="rounded-xl border border-[#1C2A42] bg-[#0A1424] p-3 text-center">
                <div className="text-[11px] text-[#8A9AB5]">Set</div>
                <div className="text-[44px] font-black text-white leading-none">{Math.min(doneSets + 1, total)}<span className="text-[20px] text-[#8A9AB5]">/{total}</span></div>
              </div>
              <div className="rounded-xl border border-[#1C2A42] bg-[#0A1424] p-3 text-center">
                <div className="text-[11px] text-[#8A9AB5]">Session time</div>
                <div className="text-[34px] font-black text-white leading-tight font-mono">{mmss(clock)}</div>
                <button type="button" onClick={() => setRunning((r) => !r)} className="text-[11px] font-bold text-[#22D3EE]">{running ? 'Pause' : clock ? 'Resume' : 'Start'}</button>
              </div>
              <div className={`rounded-xl border p-3 text-center ${rest > 0 ? 'border-[#FF7A1A] bg-[#FF7A1A]/10' : 'border-[#1C2A42] bg-[#0A1424]'}`}>
                <div className="text-[11px] text-[#8A9AB5]">Rest</div>
                <div className={`text-[34px] font-black leading-tight font-mono ${rest > 0 ? 'text-[#FF9A4A]' : 'text-white'}`}>{mmss(rest)}</div>
                <select value={restLen} onChange={(e) => setRestLen(Number(e.target.value))} className="bg-transparent text-[11px] text-[#8A9AB5]">
                  {[30, 60, 90, 120, 180, 240].map((s) => <option key={s} value={s}>{s}s rest</option>)}
                </select>
              </div>
            </div>
            <div className="rounded-xl border border-[#22D3EE]/40 bg-[#22D3EE]/5 p-3 flex items-center gap-3">
              <button type="button" onClick={speak} className="w-10 h-10 rounded-full bg-[#22D3EE]/20 text-[18px]" title="Say the cue out loud">🔊</button>
              <div><div className="text-[11px] font-bold text-[#67E8F9]">Real-time cue</div><div className="text-[14px] text-white">“{cue}”</div></div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" disabled={doneSets >= total} onClick={() => void rep('completed')} className="h-14 rounded-xl bg-gradient-to-b from-[#22C55E] to-[#15803D] text-white text-[16px] font-black disabled:opacity-40">✓ Complete Rep</button>
              <button type="button" disabled={doneSets >= total} onClick={() => void rep('needs_work')} className="h-14 rounded-xl border border-[#FF7A1A] text-[#FF9A4A] text-[15px] font-black disabled:opacity-40">! Needs work</button>
            </div>
            <div className="flex gap-2">
              <button type="button" disabled={d === 0} onClick={() => setD(d - 1)} className="h-10 px-4 rounded-lg border border-[#1C2A42] text-[13px] text-[#B8C4D8] disabled:opacity-40">‹ Previous drill</button>
              <button type="button" disabled={d >= blocks.length - 1} onClick={() => { setD(d + 1); setRest(0); }} className="h-10 px-4 rounded-lg bg-[#FF7A1A] text-black text-[13px] font-bold disabled:opacity-40">Next drill ›</button>
            </div>
          </div>
        )}
        {err && <div className="text-xs text-orange-400 mt-2">{err}</div>}
      </Panel>
      <div className="flex flex-col gap-3">
        <Panel title="Session drills">
          <div className="flex flex-col gap-1">
            {blocks.map((x, i) => {
              const n = setsOf(x.dose), got = mine(i);
              const good = got.filter((r) => r.result === 'completed').length;
              return (
                <button key={i} type="button" onClick={() => setD(i)} className={`flex items-center gap-2 px-2 py-1.5 rounded-lg border text-left ${i === d ? 'border-[#FF7A1A] bg-[#FF7A1A]/10' : 'border-[#1C2A42]'}`}>
                  <span className={`w-5 h-5 rounded-full grid place-items-center text-[10px] font-black ${got.length >= n ? 'bg-[#22C55E] text-black' : 'bg-[#1C2A42] text-[#8A9AB5]'}`}>{got.length >= n ? '✓' : i + 1}</span>
                  <span className="flex-1 text-[12px] text-white truncate">{x.name}</span>
                  <span className="text-[11px] text-[#8A9AB5]">{got.length}/{n}{got.length > good ? ` · ${got.length - good}!` : ''}</span>
                </button>
              );
            })}
          </div>
        </Panel>
        <Panel title="Finish session">
          {done || pick.done ? <div className="text-[13px] text-[#4ADE80] font-bold">✓ Session logged</div> : (
            <div className="flex items-center gap-2">
              <span className="text-[12px] text-[#8A9AB5]">Effort (RPE)</span>
              <input type="range" min={1} max={10} value={rpe} onChange={(e) => setRpe(Number(e.target.value))} className="flex-1 accent-[#FF7A1A]" />
              <span className="w-6 text-[14px] font-black text-white">{rpe}</span>
              <button type="button" onClick={() => void finish()} className="h-10 px-4 rounded-lg bg-[#FF7A1A] text-black text-[13px] font-bold">Finish</button>
            </div>
          )}
        </Panel>
      </div>
    </div>
  );
}
