// The set log under the demo: the exercise with its equipment, Notes and History, then one row per set
// (Log · Effort · Reps · Weight · Rest). The current row is pre-filled from the plan; its reps count up
// live when the camera or a sensor is counting. One tap on its circle logs the set.
import { useEffect, useState } from 'react';
import { Camera, Check, ChevronDown, History, StickyNote, X } from 'lucide-react';
import { DemoImg } from '../lab/DemoImg';
import type { Effort } from '../progressData';
import { exerciseHistory } from '../progressData';
import type { PlannedExercise, SetRecord } from '../trainingData';
import type { ExerciseInfo } from './exerciseInfo';
import { ORANGE, repGaps, useDemo } from './hooks';

const EFFORTS: { k: Effort; l: string; c: string }[] = [{ k: 'easy', l: 'Easy', c: '#3DDC97' }, { k: 'good', l: 'Good', c: '#2D7BFF' }, { k: 'hard', l: 'Hard', c: '#FF7A1F' }, { k: 'max', l: 'Max', c: '#ff4d6d' }];
const effortOf = (k: Effort | null | undefined) => EFFORTS.find((x) => x.k === k) ?? null;
const chip = 'h-8 px-3 rounded-full border border-[#2A3A56] bg-[#0D1728] flex items-center gap-1.5 text-[12.5px] font-semibold text-white';
const cell = 'h-10 rounded-lg bg-[#111E33] border border-[#2A3A56] text-center text-[15px] font-bold tabular-nums text-white w-full';

export function SetLog({ e, set, resting, done, count, live, onCount, load, onLoad, loadNote, effort, onEffort, runTime, onRunTime, onLog, info, equipment, onEquipment, note, onNote, athleteId, coach = false, camera, onCamera }: {
  e: PlannedExercise; set: number; resting: boolean; done: SetRecord[];
  count: number; live: boolean; onCount: (n: number) => void;
  load: string; onLoad: (v: string) => void; loadNote: string | null;
  effort: Effort | null; onEffort: (v: Effort | null) => void;
  runTime: string; onRunTime: (v: string) => void;
  onLog: () => void; info: ExerciseInfo | null; equipment: string | null; onEquipment: (v: string) => void;
  note: string; onNote: (v: string) => void; athleteId: string; coach?: boolean; camera: boolean; onCamera: () => void;
}) {
  const thumb = useDemo(e.name, e.dose);
  const [notes, setNotes] = useState(false);
  const [hist, setHist] = useState(false);
  const run = e.unit === 'm', hold = e.unit === 's', lift = e.unit === 'reps';
  const col = run ? 'Time' : hold ? 'Secs' : e.unit === 'contacts' ? 'Contacts' : 'Reps';
  const grid = lift ? 'grid-cols-[44px_1fr_1fr_1.2fr_52px]' : 'grid-cols-[44px_1fr_1.2fr_52px]';
  const sub = [equipment ?? info?.options[0] ?? info?.equipment, info?.muscles.join(', ')].filter(Boolean).join(' · ');
  const cur = (i: number) => i + 1 === set && !resting;

  return (
    <div className="rounded-2xl border border-[#1C2A42] bg-[#0B1526]/90 p-4 flex flex-col gap-3">
      <div className="flex items-center gap-3">
        <div className="w-14 h-14 shrink-0 rounded-xl overflow-hidden bg-[#05080f] border border-[#1C2A42]">{thumb && <DemoImg src={thumb} alt="" className="w-full h-full object-cover" />}</div>
        <div className="min-w-0">
          <div className="text-[18px] font-black text-white leading-tight truncate">{e.name}</div>
          {sub && <div className="text-[13px] text-[#8A9AB5] truncate">{sub}</div>}
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {info && info.options.length > 1 ? (
          <label className={`${chip} relative`}>
            {equipment ?? info.options[0]}<ChevronDown className="w-3.5 h-3.5" />
            <select value={equipment ?? info.options[0]} onChange={(x) => onEquipment(x.target.value)} aria-label="Equipment" className="absolute inset-0 opacity-0">
              {info.options.map((o) => <option key={o}>{o}</option>)}
            </select>
          </label>
        ) : (info?.equipment && <span className={chip}>{info.equipment}</span>)}
        <button type="button" onClick={() => setNotes((x) => !x)} className={`${chip} ${note ? 'border-[#FF7A1A]/60' : ''}`}><StickyNote className="w-3.5 h-3.5" />Notes</button>
        <button type="button" onClick={() => setHist(true)} className={chip}><History className="w-3.5 h-3.5" />History</button>
        <button type="button" onClick={onCamera} className={`${chip} ${camera ? 'border-[#FF7A1A]/70 text-[#FF9A4A]' : ''}`}><Camera className="w-3.5 h-3.5" />Camera</button>
      </div>
      {notes && <textarea value={note} onChange={(x) => onNote(x.target.value)} rows={2} placeholder="Notes on this exercise (your coach sees them)" className="rounded-xl bg-[#111E33] border border-[#2A3A56] px-3 py-2 text-[14px] text-white" />}

      <div className="flex flex-col gap-1.5" role="table" aria-label="Sets">
        <div className={`grid ${grid} gap-2 px-1 text-[12px] font-semibold text-[#8A9AB5]`} role="row">
          <span>Log</span><span className="text-center">Effort</span><span className="text-center">{col}</span>{lift && <span className="text-center">Weight</span>}<span className="text-center">Rest</span>
        </div>
        {Array.from({ length: e.sets }, (_, i) => {
          const r = done.find((x) => x.set === i + 1), c = cur(i), ef = effortOf(c ? effort : r?.effort);
          return (
            <div key={i} role="row" className={`grid ${grid} gap-2 items-center rounded-xl px-1 py-1.5 ${c ? 'bg-[#FF7A1A]/10' : ''}`} style={c ? { boxShadow: `inset 3px 0 0 ${ORANGE}` } : undefined}>
              {r ? <span className="w-9 h-9 rounded-full grid place-items-center" style={{ background: ORANGE }}><Check className="w-5 h-5 text-black" strokeWidth={3} /></span>
                : c ? <button type="button" onClick={onLog} aria-label={`Log set ${set}`} className="w-9 h-9 rounded-full border-[3px]" style={{ borderColor: ORANGE }} />
                  : <span className="w-9 h-9 rounded-full border-2 border-[#2A3A56]" />}
              {c ? (
                <button type="button" onClick={() => { const n = EFFORTS[(EFFORTS.findIndex((x) => x.k === effort) + 1) % (EFFORTS.length + 1)]; onEffort(n?.k ?? null); }}
                  aria-label="How hard was this set" className="h-10 rounded-lg border text-[13px] font-bold text-white" style={ef ? { borderColor: ef.c, background: `${ef.c}33` } : { borderColor: '#2A3A56' }}>{ef?.l ?? 'Effort'}</button>
              ) : <span className="text-center text-[13px] font-semibold" style={{ color: ef?.c ?? '#5F7396' }}>{ef?.l ?? '–'}</span>}
              {c ? (
                run ? <input value={runTime} onChange={(x) => onRunTime(x.target.value.replace(/[^0-9.]/g, ''))} inputMode="decimal" placeholder="–.––" aria-label="Run time in seconds" className={cell} />
                  : <div className="relative"><input value={String(count)} onChange={(x) => onCount(Math.max(0, Number(x.target.value.replace(/\D/g, '')) || 0))} inputMode="numeric" aria-label={col} className={`${cell} ${live ? 'pr-7' : ''}`} style={live ? { borderColor: ORANGE } : undefined} />
                    {live && <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[12px] font-bold text-[#8A9AB5]">/{e.target}</span>}</div>
              ) : <span className="text-center text-[15px] font-bold tabular-nums text-[#C9D4E5]">{r ? (run ? (r.time_s != null ? `${r.time_s}s` : '–') : `${r.done ?? '–'}${r.ended_early ? `/${e.target}` : ''}`) : run ? (e.target ? `${e.target} m` : '–') : e.target}</span>}
              {lift && (c ? <input value={load} onChange={(x) => onLoad(x.target.value)} placeholder="lb / BW" aria-label="Weight" className={`${cell} text-[14px]`} />
                : <span className="text-center text-[14px] font-semibold text-[#C9D4E5] truncate">{r ? (r.load ?? '–') : (load || '–')}</span>)}
              <span className="text-center text-[13px] font-semibold text-[#8A9AB5] tabular-nums">{r?.rest_s != null ? `${r.rest_s}s` : `${e.restS}s`}</span>
            </div>
          );
        })}
      </div>
      {loadNote && <div className="text-[12.5px] text-[#8ff0b8]">{loadNote}</div>}
      {!resting && <button type="button" onClick={onLog} className="h-12 rounded-xl text-black text-[16px] font-black" style={{ background: ORANGE, boxShadow: `0 0 18px ${ORANGE}55` }}>{run ? `Log run ${set}` : `Log set ${set}`}</button>}
      {hist && <HistorySheet athleteId={athleteId} name={e.name} coach={coach} onClose={() => setHist(false)} />}
    </div>
  );
}

function HistorySheet({ athleteId, name, coach, onClose }: { athleteId: string; name: string; coach: boolean; onClose: () => void }) {
  const [rows, setRows] = useState<{ date: string; sets: SetRecord[] }[] | null>(null);
  useEffect(() => { let on = true; void exerciseHistory(athleteId, name).then((r) => on && setRows(r)).catch(() => on && setRows([])); return () => { on = false; }; }, [athleteId, name]);
  return (
    <div className="fixed inset-0 z-50 bg-black/70 grid place-items-end sm:place-items-center" onClick={onClose}>
      <div className="w-full sm:max-w-lg max-h-[80vh] overflow-auto rounded-t-2xl sm:rounded-2xl bg-[#0B1526] border border-[#1C2A42] p-4 flex flex-col gap-3" onClick={(x) => x.stopPropagation()}>
        <div className="flex items-center gap-2"><div className="text-[17px] font-black text-white flex-1">{name}</div><button type="button" onClick={onClose} aria-label="Close" className="w-9 h-9 grid place-items-center"><X className="w-5 h-5" /></button></div>
        {rows == null ? <div className="text-[13px] text-[#8A9AB5]">Loading…</div> : !rows.length ? <div className="text-[13px] text-[#8A9AB5]">No earlier sets of this exercise.</div> : rows.map((r) => (
          <div key={r.date} className="rounded-xl border border-[#1C2A42] bg-[#0D1728] p-3 flex flex-col gap-1.5">
            <div className="text-[13px] font-bold text-[#C9D4E5]">{new Date(r.date).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}</div>
            {r.sets.map((s, i) => (
              <div key={i} className="text-[13px] text-white flex flex-wrap gap-x-3">
                <span className="text-[#8A9AB5]">Set {s.set}</span>
                <span className="font-bold">{s.unit === 'm' ? (s.time_s != null ? `${s.time_s} s` : 'run') : `${s.done ?? '–'}${s.ended_early ? ` of ${s.target}` : ''} ${s.unit === 's' ? 's' : s.unit}`}</span>
                {s.load && <span>{s.load}</span>}
                {s.effort && <span style={{ color: effortOf(s.effort)?.c }}>{effortOf(s.effort)?.l}</span>}
                {coach && s.rep_times && s.rep_times.length > 2 && <span className="text-[#8A9AB5]">rep gaps {repGaps(s.rep_times).join(' · ')} s</span>}
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
