// Coach edits the athlete's workout plan (proven_programs.plan): weeks → sessions → drills.
// Works with or without an assessment; the athlete's Today screen reads the same plan.

import { useEffect, useMemo, useState } from 'react';
import { activeProgram, drillNames, saveProgram } from './profile';
import type { Block, PlanSession, PlanWeek, Program } from './training';
import { Btn, Card, Label } from './ui';
import { DrillLink, findDrill } from './DrillCard';
import { defaultDose } from './trainingReps';

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const today = () => new Date().toISOString().slice(0, 10);
const keyFor = (w: number, i: number) => `w${w}s${i + 1}_${Date.now().toString(36).slice(-4)}`;
const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x));

export function PlanEditor({ athleteId }: { athleteId: string }) {
  const [prog, setProg] = useState<Program | null | undefined>(undefined);
  const [weeks, setWeeks] = useState<PlanWeek[]>([]);
  const [start, setStart] = useState(today());
  const [focus, setFocus] = useState('');
  const [wk, setWk] = useState(1);
  const [names, setNames] = useState<string[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    setProg(undefined);
    void activeProgram(athleteId).then((p) => {
      setProg(p);
      setWeeks(clone(p?.plan?.weeks ?? []));
      setStart(p?.start_date ?? today());
      setFocus((p?.focus ?? p?.plan?.focus ?? []).join(', '));
      setWk(1); setDirty(false);
    });
    void drillNames().then(setNames);
  }, [athleteId]);

  const week = useMemo(() => weeks.find((w) => w.week === wk), [weeks, wk]);
  const edit = (f: (ws: PlanWeek[]) => void) => { setWeeks((ws) => { const c = clone(ws); f(c); return c; }); setDirty(true); };
  const W = (ws: PlanWeek[]) => ws.find((w) => w.week === wk)!;

  const addWeek = () => edit((ws) => {
    const n = (ws.reduce((m, w) => Math.max(m, w.week), 0) || 0) + 1;
    const prev = ws.find((w) => w.week === n - 1);
    ws.push(prev ? { week: n, theme: prev.theme, sessions: prev.sessions.map((s, i) => ({ ...clone(s), key: keyFor(n, i) })) } : { week: n, theme: '', sessions: [] });
    setWk(n);
  });
  const removeWeek = () => { if (!confirm(`Remove week ${wk}?`)) return; edit((ws) => { const i = ws.findIndex((w) => w.week === wk); ws.splice(i, 1); }); setWk(1); };
  const addSession = () => edit((ws) => { const w = W(ws); w.sessions.push({ key: keyFor(wk, w.sessions.length), day: DAYS[w.sessions.length % 7].toLowerCase(), kind: 'training', title: 'Speed session', blocks: [] }); });

  const save = async () => {
    setBusy(true); setMsg(null);
    try {
      const sorted = [...weeks].sort((a, b) => a.week - b.week);
      const p = await saveProgram({ id: prog?.id, athlete_id: athleteId, start_date: start, weeks: Math.max(1, sorted.length), focus: focus.split(',').map((x) => x.trim()).filter(Boolean), plan: { weeks: sorted } });
      setProg(p); setDirty(false); setMsg('Saved. The athlete’s Today screen uses this plan now.');
    } catch (e) { setMsg((e as Error).message); } finally { setBusy(false); }
  };

  if (prog === undefined) return <div className="text-sm text-[#8A9AB5]">Loading plan…</div>;

  return (
    <div className="flex flex-col gap-3">
      <datalist id="proven-drills">{names.map((n) => <option key={n} value={n} />)}</datalist>
      <Card className="flex flex-col gap-2">
        <div className="flex items-center gap-2">
          <Label>{prog ? 'Workout plan' : 'No plan yet — build one (no assessment needed)'}</Label>
          {dirty && <span className="ml-auto text-[10px] text-orange-300">Unsaved changes</span>}
        </div>
        <div className="grid grid-cols-2 gap-2">
          <label className="flex flex-col gap-1 text-[11px] text-[#8A9AB5]">Start date
            <input type="date" value={start} onChange={(e) => { setStart(e.target.value); setDirty(true); }} className="h-10 rounded-lg bg-[#111E33] border border-[#1C2A42] px-2 text-sm text-zinc-100" />
          </label>
          <label className="flex flex-col gap-1 text-[11px] text-[#8A9AB5]">Focus (comma separated)
            <input value={focus} onChange={(e) => { setFocus(e.target.value); setDirty(true); }} placeholder="acceleration, ground contact" className="h-10 rounded-lg bg-[#111E33] border border-[#1C2A42] px-2 text-sm text-zinc-100" />
          </label>
        </div>
        <div className="flex flex-wrap gap-1.5 items-center">
          {[...weeks].sort((a, b) => a.week - b.week).map((w) => (
            <button key={w.week} type="button" onClick={() => setWk(w.week)}
              className={`h-8 px-3 rounded-md text-xs border ${wk === w.week ? 'border-proven bg-proven/20 text-white' : 'border-[#1C2A42] text-zinc-400'}`}>Week {w.week}</button>
          ))}
          <button type="button" onClick={addWeek} className="h-8 px-3 rounded-md text-xs border border-dashed border-[#2A3A56] text-zinc-300">+ Week{weeks.length ? ' (copy last)' : ''}</button>
        </div>
      </Card>

      {week && (
        <>
          <Card className="flex items-center gap-2 p-2">
            <input value={week.theme ?? ''} onChange={(e) => edit((ws) => { W(ws).theme = e.target.value; })} placeholder={`Week ${wk} theme`}
              className="flex-1 h-9 rounded-lg bg-[#111E33] border border-[#1C2A42] px-2 text-sm" />
            <button type="button" onClick={removeWeek} className="text-[11px] text-orange-400 px-2">Remove week</button>
          </Card>
          {week.sessions.map((s, si) => (
            <SessionEditor key={s.key} s={s}
              onChange={(f) => edit((ws) => f(W(ws).sessions[si]))}
              onRemove={() => edit((ws) => { W(ws).sessions.splice(si, 1); })}
              onMove={(d) => edit((ws) => { const ss = W(ws).sessions; const j = si + d; if (j < 0 || j >= ss.length) return; [ss[si], ss[j]] = [ss[j], ss[si]]; })} />
          ))}
          <Btn kind="ghost" onClick={addSession}>+ Session</Btn>
        </>
      )}
      {msg && <div className="text-xs text-[#FF9A4A]">{msg}</div>}
      <Btn onClick={() => void save()} disabled={busy || !weeks.length || !dirty}>{busy ? 'Saving…' : prog ? 'Save plan' : 'Create plan'}</Btn>
    </div>
  );
}

function SessionEditor({ s, onChange, onRemove, onMove }: { s: PlanSession; onChange: (f: (s: PlanSession) => void) => void; onRemove: () => void; onMove: (d: number) => void }) {
  const setBlock = (i: number, patch: Partial<Block>) => onChange((x) => { x.blocks[i] = { ...x.blocks[i], ...patch }; });
  return (
    <Card className="flex flex-col gap-2">
      <div className="flex gap-2">
        <select value={s.day?.toLowerCase()} onChange={(e) => onChange((x) => { x.day = e.target.value; })} className="h-9 rounded-lg bg-[#111E33] border border-[#1C2A42] px-2 text-xs">
          {DAYS.map((d) => <option key={d} value={d.toLowerCase()}>{d}</option>)}
        </select>
        <input value={s.title} onChange={(e) => onChange((x) => { x.title = e.target.value; })} className="flex-1 h-9 rounded-lg bg-[#111E33] border border-[#1C2A42] px-2 text-sm font-semibold" />
        <select value={s.kind} onChange={(e) => onChange((x) => { x.kind = e.target.value; })} className="h-9 rounded-lg bg-[#111E33] border border-[#1C2A42] px-2 text-xs">
          <option value="training">Training</option><option value="assessment">Assessment</option><option value="recovery">Recovery</option>
        </select>
      </div>
      {s.blocks.map((b, i) => (
        <div key={i} className="flex flex-col gap-1 rounded-lg bg-[#111E33]/60 p-2">
          <div className="flex gap-1.5">
            <input list="proven-drills" value={b.name} onChange={(e) => { const name = e.target.value, d = findDrill(name); setBlock(i, d && !b.dose ? { name, dose: defaultDose(name, d.cat) } : { name }); }} placeholder="Drill" className="flex-1 h-9 rounded-md bg-[#111E33] border border-[#1C2A42] px-2 text-sm" />
            <input value={b.dose ?? ''} onChange={(e) => setBlock(i, { dose: e.target.value })} placeholder="3×20 m" className="w-24 h-9 rounded-md bg-[#111E33] border border-[#1C2A42] px-2 text-sm" />
            {findDrill(b.name) && <DrillLink name="Card" alias={b.name} className="h-9 px-2 text-[12px] text-[#FF9A4A]" />}
            <button type="button" onClick={() => onChange((x) => { x.blocks.splice(i, 1); })} className="w-8 text-[#8A9AB5]">✕</button>
          </div>
          <input value={b.note ?? ''} onChange={(e) => setBlock(i, { note: e.target.value })} placeholder="Coach note / cue (optional)" className="h-8 rounded-md bg-[#111E33] border border-[#1C2A42] px-2 text-xs" />
        </div>
      ))}
      <div className="flex gap-2 items-center">
        <button type="button" onClick={() => onChange((x) => { x.blocks.push({ name: '', dose: '' }); })} className="h-8 px-3 rounded-md text-xs border border-dashed border-[#2A3A56] text-zinc-300">+ Drill</button>
        <button type="button" onClick={() => onMove(-1)} className="h-8 px-2 text-xs text-[#8A9AB5]">↑</button>
        <button type="button" onClick={() => onMove(1)} className="h-8 px-2 text-xs text-[#8A9AB5]">↓</button>
        <button type="button" onClick={() => { if (confirm('Remove this session?')) onRemove(); }} className="ml-auto text-[11px] text-orange-400">Remove session</button>
      </div>
    </Card>
  );
}
