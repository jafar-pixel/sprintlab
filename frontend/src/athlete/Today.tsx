// Today's training: the session from my program, drill by drill, with set checks,
// a quick video per drill, and "done" with how hard it felt (RPE).

import { useCallback, useEffect, useState } from 'react';
import type { Me } from './api';
import { drillKey, finishSession, loadProgram, logSet, pickSession, setsOf } from './training';
import type { Log, Program, RepRow } from './training';
import { BLUE, Btn, Card, Label, ORANGE } from './ui';
import { CardView, useCards } from './Cards';
import { SensorBar } from './SensorBar';
import { MODES, defaultDose, modeOfDrill, type Mode } from './trainingReps';
import type { SensorSummary } from './sensors';
import { DrillLink, findDrill } from './DrillCard';
import { TrainingPlayer } from './TrainingPlayer';
import { planFromProgram } from './trainingPlan';
import { Play } from 'lucide-react';

export function Today({ me, onRecord }: { me: Me; onRecord: (drillKey: string, drillName: string) => void }) {
  const athleteId = me.athlete?.id;
  const [state, setState] = useState<{ program: Program | null; logs: Log[]; reps: RepRow[] } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [rpe, setRpe] = useState(6);
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState<string | null>(null);
  const [openCard, setOpenCard] = useState<number | null>(null);
  const [sensors, setSensors] = useState<SensorSummary | null>(null);
  const [active, setActive] = useState<{ i: number; name: string; mode: Mode | null; at: number } | null>(null);
  const [playing, setPlaying] = useState(false);

  const modeOf = (name: string) => { const d = findDrill(name); return modeOfDrill(d?.name ?? name, d?.cat ?? (/warm-?up|mobility/i.test(name) ? 'Warm-up' : null)); };
  const load = useCallback(async () => {
    if (!athleteId) return;
    try { setState(await loadProgram(athleteId)); } catch (e) { setErr((e as Error).message); }
  }, [athleteId]);
  useEffect(() => { void load(); }, [load]);

  const pickNow = state?.program ? pickSession(state.program, state.logs) : null;
  const cardsReq = pickNow && pickNow.session.kind === 'training'
    ? { kind: 'workout' as const, athleteId, week: pickNow.week.week, sessionKey: pickNow.session.key, session: { title: pickNow.session.title, blocks: pickNow.session.blocks } }
    : null;
  const ai = useCards(cardsReq);

  if (!athleteId) return <Card className="text-sm text-zinc-400">Your account isn't linked to an athlete profile yet.</Card>;
  if (!state) return <div className="text-sm text-[#8A9AB5]">Loading…</div>;
  const { program, logs, reps } = state;
  if (!program) return <Card className="text-sm text-zinc-400">No training program yet. Your coach builds it from your assessment.</Card>;
  const pick = pickSession(program, logs);
  if (!pick) return <Card className="text-sm text-zinc-400">Your program has no sessions yet.</Card>;
  const { week, session, isToday, done } = pick;
  const total = (program.plan.weeks ?? []).reduce((n, w) => n + w.sessions.filter((s) => s.kind !== 'assessment' && s.blocks?.length).length, 0);
  const completed = logs.filter((l) => l.completed_at).length;
  const repOf = (d: number, r: number) => reps.find((x) => x.week === week.week && x.session_key === session.key && x.drill_index === d && x.rep_index === r);

  const tick = async (d: number, r: number, result: 'completed' | 'needs_work') => {
    setErr(null);
    try { await logSet(me.userId, program, week.week, session.key, d, r, result); await load(); } catch (e) { setErr((e as Error).message); }
  };
  const finish = async () => {
    setBusy(true); setErr(null);
    try { await finishSession(program, week.week, session.key, rpe, notes, sensors, me.profileId); await load(); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };

  if (playing && me.athlete) return (
    <TrainingPlayer me={me} athlete={me.athlete} session={planFromProgram(session, week.week)} source="program" programId={program.id} backLabel="Today"
      onSaved={async (r) => { await finishSession(program, week.week, session.key, r.rpe ?? 6, r.notes, null, me.profileId); }}
      onClose={() => { setPlaying(false); void load(); }} />
  );

  return (
    <div className="flex flex-col gap-3">
      <Card className="bg-gradient-to-br from-proven/15 to-transparent">
        <div className="flex items-baseline gap-2">
          <Label>{isToday ? 'Today' : 'Next session'}</Label>
          <span className="text-[11px] text-[#8A9AB5]">Week {week.week}{week.theme && week.theme !== `Week ${week.week}` ? ` · ${week.theme}` : ''} · {session.day}</span>
        </div>
        <div className="mt-1 text-lg font-bold leading-tight">{session.title}</div>
        <div className="mt-2 h-1.5 rounded-full bg-[#111E33] overflow-hidden">
          <div className="h-full bg-proven" style={{ width: `${total ? (100 * completed) / total : 0}%` }} />
        </div>
        <div className="mt-1 text-[11px] text-[#8A9AB5]">{completed} of {total} program sessions done{program.focus?.length ? ` · ${program.focus.join(', ')}` : ''}</div>
        {session.kind === 'training' && !done && session.blocks.length > 0 && (
          <button type="button" onClick={() => setPlaying(true)} className="mt-3 h-11 px-5 rounded-xl bg-[#FF7A1A] text-black font-black flex items-center gap-2 shadow-[0_0_18px_#FF7A1A55]"><Play className="w-4 h-4" fill="currentColor" />Start session</button>
        )}
      </Card>

      {session.kind === 'training' && !done && <SensorBar onSummary={setSensors} drill={active} suggested={modeOf(session.blocks.find((b) => modeOf(b.name))?.name ?? '')} />}
      {ai.busy && !ai.cards && <div className="text-[11px] text-[#FF9A4A] animate-pulse px-1">PROVEN Coach is writing your workout cards…</div>}
      {ai.err && <div className="text-[11px] text-[#8A9AB5] px-1">Workout cards: {ai.err}</div>}

      {session.blocks.map((b, i) => {
        const card = ai.cards?.find((c) => String(c.ref) === String(i));
        const dose = b.dose || defaultDose(b.name, findDrill(b.name)?.cat);
        const sets = setsOf(dose);
        const isWarmup = /warm-?up/i.test(b.name);
        const bm = modeOf(b.name);
        return (
          <Card key={i} className="flex flex-col gap-2">
            <div className="flex items-start gap-2">
              <div className="flex-1">
                <DrillLink name={b.name} className="text-sm font-semibold" />
                {dose && <div className="text-xs text-[#FF9A4A]">{dose}</div>}
                {b.note && <div className="text-[11px] text-[#8A9AB5] mt-0.5">{b.note}</div>}
                {session.kind === 'training' && <div className="text-[10px] text-[#5F7396] mt-0.5">Sensors: {bm ? MODES.find((m) => m.key === bm)!.name.toLowerCase() : 'heart rate only'}</div>}
              </div>
              {card && (
                <button type="button" onClick={() => setOpenCard(openCard === i ? null : i)}
                  className={`h-8 px-2.5 rounded-full border text-[11px] font-semibold ${openCard === i ? 'border-proven bg-proven/20 text-sky-200' : 'border-[#2A3A56] text-[#FF9A4A]'}`}>Why · What · How</button>
              )}
              {session.kind === 'training' && !done && (
                <button type="button" onClick={() => setActive({ i, name: b.name, mode: bm, at: Date.now() })} title="Sensors measure this drill from now"
                  className={`h-8 px-2.5 rounded-full border text-[11px] ${active?.i === i ? 'border-proven bg-proven/20 text-sky-100 font-semibold' : 'border-[#2A3A56] text-zinc-300'}`}>{active?.i === i ? '● Now' : '▶ Start'}</button>
              )}
              {!isWarmup && session.kind === 'training' && (
                <button type="button" onClick={() => onRecord(drillKey(b.name), b.name)} className="h-8 px-2.5 rounded-full border border-[#2A3A56] text-[11px] text-zinc-300">● Film</button>
              )}
            </div>
            {card && openCard === i && <div className="mt-1 pt-3 border-t border-[#1C2A42]"><CardView c={card} compact /></div>}
            {session.kind === 'training' && (
              <div className="flex flex-wrap gap-1.5">
                {Array.from({ length: sets }, (_, k) => k + 1).map((r) => {
                  const row = repOf(i, r);
                  const color = row?.result === 'completed' ? BLUE : row?.result === 'needs_work' ? ORANGE : undefined;
                  return (
                    asking === `${i}:${r}` ? (
                      <span key={r} className="flex gap-1">
                        <button type="button" onClick={() => { setAsking(null); void tick(i, r, 'completed'); }} className="h-9 px-2.5 rounded-lg text-xs font-semibold bg-proven text-white">Good ✓</button>
                        <button type="button" onClick={() => { setAsking(null); void tick(i, r, 'needs_work'); }} className="h-9 px-2.5 rounded-lg text-xs font-semibold border border-orange-500/60 text-orange-300">Needs work</button>
                      </span>
                    ) :
                    <button key={r} type="button" disabled={!!row || done}
                      onClick={() => setAsking(`${i}:${r}`)}
                      className="h-9 min-w-9 px-2 rounded-lg border text-xs font-semibold"
                      style={color ? { borderColor: color, color, background: `${color}22` } : { borderColor: '#3f3f46', color: '#a1a1aa' }}>
                      {row?.result === 'completed' ? '✓' : row?.result === 'needs_work' ? '!' : sets > 1 ? `Set ${r}` : 'Done'}
                    </button>
                  );
                })}
              </div>
            )}
          </Card>
        );
      })}

      {session.kind === 'training' && (
        <Card className="flex flex-col gap-2">
          {done ? (
            <div className="text-sm text-[#FF9A4A]">Session logged ✓ {(() => { const l = logs.find((x) => x.week === week.week && x.session_key === session.key); return l?.rpe ? `· effort ${l.rpe}/10` : ''; })()}</div>
          ) : (
            <>
              <Label>How hard was it? (1 easy – 10 max)</Label>
              <div className="grid grid-cols-10 gap-1">
                {Array.from({ length: 10 }, (_, k) => k + 1).map((n) => (
                  <button key={n} type="button" onClick={() => setRpe(n)}
                    className={`h-9 rounded-md text-xs font-semibold ${rpe === n ? 'bg-proven text-white' : 'bg-[#111E33] text-zinc-400'}`}>{n}</button>
                ))}
              </div>
              <input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Notes for coach (optional)" className="h-11 rounded-lg bg-[#111E33] border border-[#1C2A42] px-3 text-sm" />
              <Btn onClick={() => void finish()} disabled={busy}>{busy ? 'Saving…' : 'Finish session'}</Btn>
            </>
          )}
        </Card>
      )}
      {session.kind === 'assessment' && <Card className="text-xs text-zinc-400">This is an assessment day. Your coach runs the tests at the field.</Card>}
      {err && <div className="text-xs text-orange-400">{err}</div>}
      <div className="text-[10px] text-zinc-600 text-center">Tap a set when it's done, then pick Good or Needs work.</div>
    </div>
  );
}
