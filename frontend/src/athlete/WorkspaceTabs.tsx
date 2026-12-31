// The tabs of the Performance Workspace, each for the athlete that is open.
import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { ClipboardList, PersonStanding, Camera, Upload, Video as VideoIcon, MessageCircle } from 'lucide-react';
import type { AthleteRow, Me, Video } from './api';
import { drillName } from './api';
import { athleteVideos, loadHistory, type History } from './profile';
import { Studio } from './Studio';
import { Guard } from './Guard';
import { Record } from './Record';
import { Library } from './Library';
import { Overview } from './Overview';
import { Reassess } from './Reassess';
import { StationCapture } from './Station';
import { Today } from './Today';
import { Path } from './Path';
import { Ask } from './Ask';
import { Prescribe, PlanBlocks } from './Prescribe';
import { PlanEditor } from './PlanEditor';
import { SensorBar } from './SensorBar';
import type { SensorSummary } from './sensors';
import { saveSensorSession } from './training';
const MyWeek = lazy(() => import('./train/MyWeek').then((m) => ({ default: m.MyWeek })));
import { fmtDate } from './ui';
import type { WTab } from './Workspace';

const CARD = 'rounded-2xl border border-[#1C2A42] bg-[#0B1526]/90 p-4';
const H = 'text-[20px] font-bold text-white';
const pill = (on: boolean) => `shrink-0 h-10 px-4 rounded-xl text-[14px] font-semibold border ${on ? 'bg-[#FF7A1A] border-[#FF7A1A] text-black' : 'bg-[#0D1728] border-[#1C2A42] text-[#D6DEEB] hover:border-[#2A3A56]'}`;
const action = 'h-11 px-4 rounded-xl border border-[#2A3A56] bg-[#0D1728] flex items-center gap-2 text-[14px] font-semibold text-[#E6ECF5] hover:border-[#FF7A1A]/60';

// ── Analysis ────────────────────────────────────────────────────────────────
export function AnalysisTab({ me, athlete, athletes, seed, refreshKey, onChanged }: { me: Me; athlete: AthleteRow; athletes: AthleteRow[]; seed: Video | null; refreshKey: number; onChanged: () => void }) {
  const isCoach = me.role !== 'athlete';
  const [clips, setClips] = useState<Video[] | null>(null);
  const [sel, setSel] = useState<Video | null>(seed);
  const [menu, setMenu] = useState<null | 'clips' | 'add' | 'all'>(null);
  const [err, setErr] = useState<string | null>(null);
  const load = useCallback(async () => {
    try { const v = await athleteVideos(athlete.id); setClips(v); setSel((cur) => cur ?? v[0] ?? null); } catch (e) { setErr((e as Error).message); setClips([]); }
  }, [athlete.id]);
  useEffect(() => { void load(); }, [load, refreshKey]);
  useEffect(() => { if (seed) setSel(seed); }, [seed]);
  const pick = (v: Video) => { setSel(v); setMenu(null); };

  const panel = menu && (
    <div className="fixed inset-0 z-40 flex justify-end bg-black/50" onClick={() => setMenu(null)}>
      <div className="w-full max-w-[560px] h-full overflow-y-auto bg-[#08111F] border-l border-[#1C2A42] p-4 flex flex-col gap-3" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-2">
          <div className={H}>Clips</div>
          <button type="button" onClick={() => setMenu(null)} className="ml-auto text-[#8A9AB5] text-sm">Close</button>
        </div>
        <div className="flex gap-2 overflow-x-auto no-scrollbars">
          <button type="button" onClick={() => setMenu('clips')} className={pill(menu === 'clips')}>{athlete.first_name}’s clips</button>
          <button type="button" onClick={() => setMenu('add')} className={pill(menu === 'add')}>Record / Upload</button>
          {isCoach && <button type="button" onClick={() => setMenu('all')} className={pill(menu === 'all')}>All videos</button>}
        </div>
        {menu === 'clips' && (
          <div className="flex flex-col gap-1.5">
            {!clips?.length && <div className="text-sm text-[#8A9AB5]">No clips yet.</div>}
            {clips?.map((v) => (
              <button key={v.id} type="button" onClick={() => pick(v)} className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-left border ${sel?.id === v.id ? 'border-[#FF7A1A] bg-[#FF7A1A]/10' : 'border-[#1C2A42] hover:bg-[#111E33]'}`}>
                <VideoIcon className="w-5 h-5 text-[#8A9AB5] shrink-0" />
                <span className="flex-1 min-w-0 truncate text-[14px] font-semibold">{v.title || drillName(v.drill)}</span>
                <span className="text-[12px] text-[#8A9AB5]">{fmtDate(v.recorded_on ?? v.created_at)}</span>
              </button>
            ))}
          </div>
        )}
        {menu === 'add' && <Record me={me} athletes={athletes} athleteId={athlete.id} onSaved={(v) => { void load(); pick(v); onChanged(); }} />}
        {menu === 'all' && <Library me={me} athletes={athletes} refreshKey={refreshKey} onCompare={pick} onAnalyze={pick} onAdd={() => setMenu('add')} />}
      </div>
    </div>
  );

  if (clips === null) return <div className="text-sm text-[#8A9AB5]">Loading clips…</div>;
  if (!sel) {
    return (
      <div className={`${CARD} flex flex-col items-start gap-3 max-w-2xl`}>
        <div className={H}>No clips for {athlete.first_name} yet</div>
        <div className="text-[14px] text-[#8A9AB5]">Record or upload a drill to analyze it here: skeleton, angles, ground contacts, timing and coaching cues.</div>
        {err && <div className="text-sm text-orange-400">{err}</div>}
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setMenu('add')} className={action}><Upload className="w-4 h-4" />Record / Upload</button>
          {isCoach && <button type="button" onClick={() => setMenu('all')} className={action}><VideoIcon className="w-4 h-4" />All videos</button>}
        </div>
        {panel}
      </div>
    );
  }
  return (
    <>
      <Guard key={sel.id} onBack={() => setSel(null)}>
        <Studio embedded me={me} video={sel} athletes={athletes} onClose={() => setSel(null)} onChanged={() => { void load(); onChanged(); }} onPickClip={() => setMenu('clips')} />
      </Guard>
      {panel}
    </>
  );
}

// ── Assessment ──────────────────────────────────────────────────────────────
export function AssessmentTab({ me, athlete, onAssess }: { me: Me; athlete: AthleteRow; onAssess: (plan?: string[]) => void }) {
  const isCoach = me.role !== 'athlete';
  const [station, setStation] = useState(false);
  return (
    <div className="flex flex-col gap-4 max-w-6xl">
      {isCoach && (
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => onAssess()} className="h-11 px-5 rounded-xl bg-[#FF7A1A] text-black text-[15px] font-black flex items-center gap-2 shadow-[0_0_18px_#FF7A1A55]"><ClipboardList className="w-5 h-5" />Start Assessment</button>
          <button type="button" onClick={() => onAssess(['body'])} className={action}><PersonStanding className="w-5 h-5" />Body Check</button>
          <button type="button" onClick={() => setStation((x) => !x)} className={action}><Camera className="w-5 h-5" />{station ? 'Close station capture' : 'Station capture'}</button>
        </div>
      )}
      {station && <StationCapture me={me} athletes={[athlete]} />}
      <Overview athlete={athlete} isCoach={isCoach} onAssess={isCoach ? onAssess : undefined} />
      <Reassess athleteId={athlete.id} onRetest={isCoach ? (plan) => onAssess(plan) : undefined} />
    </div>
  );
}

// ── Training ────────────────────────────────────────────────────────────────
type TSub = 'week' | 'today' | 'program' | 'ask';
export function TrainingTab({ me, view, athlete, onRecord }: { me: Me; view: Me | null; athlete: AthleteRow; onRecord: () => void }) {
  const isCoach = me.role !== 'athlete';
  const [sub, setSub] = useState<TSub>('week');
  // My week is the training. A program the coach assigned by hand stays under its own tab for the coach.
  const subs: { id: TSub; label: string }[] = [
    { id: 'week', label: 'My week' },
    ...(isCoach ? [{ id: 'today' as TSub, label: 'Assigned plan' }, { id: 'program' as TSub, label: 'Program' }] : []), { id: 'ask', label: isCoach ? 'Ask' : 'Ask Coach' },
  ];
  if (!view) return <div className="text-sm text-[#8A9AB5]">Loading…</div>;
  return (
    <div className="flex flex-col gap-4">
      <div className="flex gap-2 overflow-x-auto no-scrollbars">
        {subs.map((s) => <button key={s.id} type="button" onClick={() => setSub(s.id)} className={pill(sub === s.id)}>{s.id === 'ask' && <MessageCircle className="inline w-4 h-4 mr-1.5 -mt-0.5" />}{s.label}</button>)}
      </div>
      {sub === 'week' && <Suspense fallback={<div className="text-[13px] text-[#8A9AB5]">Building your week…</div>}><MyWeek key={athlete.id} me={view} athlete={athlete} isCoach={isCoach} /></Suspense>}
      {sub === 'today' && isCoach && <div className="max-w-3xl"><Today key={athlete.id} me={view} onRecord={onRecord} /></div>}
      {sub === 'program' && isCoach && (
        <div className="max-w-5xl flex flex-col gap-3">
          <Prescribe athleteId={athlete.id} onPlan={() => setSub('today')} />
          <PlanBlocks athleteId={athlete.id} />
          <PlanEditor athleteId={athlete.id} />
        </div>
      )}
      {sub === 'ask' && <div className="max-w-3xl"><Ask key={athlete.id} me={view} docked /></div>}
    </div>
  );
}

// ── Group ───────────────────────────────────────────────────────────────────
export function GroupTab({ athletes, onOpen }: { me: Me; athletes: AthleteRow[]; onOpen: (a: AthleteRow, t: WTab) => void }) {
  const day = new Date().toISOString().slice(0, 10);
  const store = `proven.group.${day}`;
  const [ids, setIds] = useState<string[]>(() => { try { return JSON.parse(localStorage.getItem(store) ?? '[]'); } catch { return []; } });
  const [q, setQ] = useState('');
  const save = (next: string[]) => { setIds(next); try { localStorage.setItem(store, JSON.stringify(next)); } catch { /* private mode */ } };
  const here = athletes.filter((a) => ids.includes(a.id));
  const rest = athletes.filter((a) => !ids.includes(a.id) && a.status !== 'archived' && `${a.first_name} ${a.last_name}`.toLowerCase().includes(q.toLowerCase()));
  return (
    <div className="grid lg:grid-cols-[minmax(0,1fr)_360px] gap-4 items-start max-w-6xl">
      <div className={CARD}>
        <div className="flex items-baseline gap-2"><div className={H}>Today’s group</div><span className="text-[13px] text-[#8A9AB5]">{fmtDate(day)} · {here.length} athletes</span></div>
        {!here.length && <div className="text-[14px] text-[#8A9AB5] mt-2">Add the athletes training today from the roster.</div>}
        <div className="flex flex-col gap-2 mt-3">
          {here.map((a) => (
            <div key={a.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-[#1C2A42] bg-[#0D1728] px-3 py-2">
              <div className="w-9 h-9 rounded-full bg-gradient-to-br from-[#FF7A1A] to-[#7A2E08] grid place-items-center text-[13px] font-black text-black">{a.first_name[0]}{a.last_name?.[0] ?? ''}</div>
              <div className="flex-1 min-w-[120px]"><div className="text-[15px] font-semibold">{a.first_name} {a.last_name}</div><div className="text-[11px] text-[#8A9AB5]">{[a.position, a.sport].filter(Boolean).join(' · ') || 'Athlete'}</div></div>
              {(['training', 'analysis', 'sensors'] as WTab[]).map((t) => (
                <button key={t} type="button" onClick={() => onOpen(a, t)} className="h-9 px-3 rounded-lg border border-[#2A3A56] text-[13px] font-semibold capitalize hover:border-[#FF7A1A]/60">{t}</button>
              ))}
              <button type="button" onClick={() => save(ids.filter((x) => x !== a.id))} className="h-9 px-2 text-[#8A9AB5] text-[13px]">Remove</button>
            </div>
          ))}
        </div>
      </div>
      <div className={CARD}>
        <div className={H}>Roster</div>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search athletes" className="mt-3 w-full h-10 rounded-xl bg-[#111E33] border border-[#1C2A42] px-3 text-sm" />
        <div className="flex flex-col gap-1 mt-2 max-h-[60vh] overflow-y-auto">
          {rest.map((a) => (
            <button key={a.id} type="button" onClick={() => save([...ids, a.id])} className="flex items-center gap-2 rounded-lg px-2 py-2 text-left hover:bg-[#111E33]">
              <span className="flex-1 text-[14px]">{a.first_name} {a.last_name}</span><span className="text-[#FF9A4A] text-[13px] font-semibold">+ Add</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

// ── Sensors ─────────────────────────────────────────────────────────────────
export function SensorsTab({ me, athlete }: { me: Me; athlete: AthleteRow }) {
  const [sum, setSum] = useState<SensorSummary | null>(null);
  const [h, setH] = useState<History | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [key, setKey] = useState(0);
  const load = useCallback(() => { void loadHistory(athlete.id).then(setH).catch(() => setH(null)); }, [athlete.id]);
  useEffect(load, [load]);
  const age = athlete.date_of_birth ? Math.floor((Date.now() - new Date(athlete.date_of_birth).getTime()) / (365.25 * 864e5)) : null;
  const save = async () => {
    if (!sum) return;
    try { await saveSensorSession(athlete.id, sum, me.profileId); setMsg('Saved to the athlete’s history.'); setKey((k) => k + 1); setSum(null); load(); } catch (e) { setMsg((e as Error).message); }
  };
  return (
    <div className="grid xl:grid-cols-[minmax(0,1fr)_420px] gap-4 items-start max-w-6xl">
      <div className="flex flex-col gap-3">
        <SensorBar key={key} onSummary={setSum} age={age} />
        <div className="flex items-center gap-3">
          <button type="button" disabled={!sum} onClick={() => void save()} className="h-11 px-5 rounded-xl bg-[#FF7A1A] text-black font-black disabled:opacity-40">Save sensor session</button>
          {msg && <span className="text-[13px] text-[#8A9AB5]">{msg}</span>}
        </div>
        <div className="text-[12px] text-[#5F7396]">During a program session, connect the sensors on the Training tab instead: they save with the session.{me.role === 'athlete' ? '' : ' Heart-rate straps and motion sensors need Chrome on Android or Bluefy on iPhone.'}</div>
      </div>
      <div className={CARD}>
        <div className={H}>Sensor history</div>
        {!h?.sensors.length && <div className="text-[14px] text-[#8A9AB5] mt-2">No sensor sessions yet.</div>}
        <div className="flex flex-col gap-2 mt-3">
          {h?.sensors.map((s, i) => (
            <div key={i} className="rounded-xl border border-[#1C2A42] bg-[#0D1728] px-3 py-2 text-[13px]">
              <div className="flex gap-2"><span className="text-[#8A9AB5]">{fmtDate(s.created_at)}</span><span className="ml-auto text-[#8A9AB5] truncate">{s.devices.join(', ')}</span></div>
              <div className="mt-0.5">
                {s.hr?.avg ? `♥ avg ${s.hr.avg}, max ${s.hr.max} bpm` : ''}
                {s.motion?.reps?.length ? ` · ${s.motion.reps.length} reps${s.motion.reps.some((r) => r.tired) ? `, ${s.motion.reps.filter((r) => r.tired).length} below their best` : ''}` : s.motion?.steps ? ` · ${s.motion.steps} steps` : ''}
                {s.motion?.back?.trunk_lean_deg != null ? ` · trunk lean ${s.motion.back.trunk_lean_deg}°` : ''}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// ── Progress ────────────────────────────────────────────────────────────────
export function ProgressTab({ view, athlete, isCoach, onAssess }: { view: Me | null; athlete: AthleteRow; isCoach: boolean; onAssess: (plan?: string[]) => void }) {
  if (!view) return <div className="text-sm text-[#8A9AB5]">Loading…</div>;
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-4 items-start max-w-6xl">
      <Path key={athlete.id} me={view} />
      <Reassess athleteId={athlete.id} onRetest={isCoach ? (plan) => onAssess(plan) : undefined} />
    </div>
  );
}
