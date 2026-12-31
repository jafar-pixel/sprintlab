// The Coaches App: Home · Athletes · Video · Plans · Exercise Lab across the top, the Record
// button and Ctrl K athlete search always there. An athlete opens on their own page (Overview ·
// Library · Chat · History · Plan) with the roster beside it, so switching is one tap and the
// way back is the menu. Tablet and desktop first; phones get the same five in a bottom bar.
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Dumbbell, Home as HomeIcon, Plus, Search, Users, Video as VideoIcon, X, CalendarRange } from 'lucide-react';
import { ProvenLockup } from '../../proven/brand/ProvenLogo';
import { MapAthlete } from '../../proven/testMaps';
import { asAthlete, listMyAthletes, signOut } from '../api';
import type { AthleteRow, Me, Video } from '../api';
import { AthleteForm } from '../AthleteAdmin';
import { Guard } from '../Guard';
import { Knowledge } from '../Knowledge';
import { Library } from '../Library';
import { Record } from '../Record';
import { Studio } from '../Studio';
import { GroupTab } from '../WorkspaceTabs';
import { MediaUpload } from '../lab/MediaUpload';
import { AthletePage } from './AthletePage';
import type { ATab } from './AthletePage';
import { chipOf, loadStatuses, TONE } from './status';
import type { AthleteStatus } from './status';
import { isOn } from '../train/adjust';
const PlanBuilder = lazy(() => import('./PlanBuilder').then((m) => ({ default: m.PlanBuilder })));
const LabView = lazy(() => import('../LabView'));

type Section = 'home' | 'athletes' | 'video' | 'plans' | 'lab' | 'settings';
const NAV: { id: Section; label: string; icon: React.ReactNode }[] = [
  { id: 'home', label: 'Home', icon: <HomeIcon className="w-5 h-5" /> },
  { id: 'athletes', label: 'Athletes', icon: <Users className="w-5 h-5" /> },
  { id: 'video', label: 'Video', icon: <VideoIcon className="w-5 h-5" /> },
  { id: 'plans', label: 'Plans', icon: <CalendarRange className="w-5 h-5" /> },
  { id: 'lab', label: 'Exercise Lab', icon: <Dumbbell className="w-5 h-5" /> },
];
declare const __BUILD__: string;
const BUILD = typeof __BUILD__ === 'string' ? __BUILD__ : 'dev';
const LBL = 'font-label text-[10px] tracking-[.08em] text-[#cfe0ff] uppercase';
const LOAD = <div className="text-[13px] text-[#8ea3cf]">Loading…</div>;
const nameOf = (a: AthleteRow) => `${a.first_name} ${a.last_name}`.trim();
const initials = (s: string) => s.split(' ').map((x) => x[0]).join('').slice(0, 2).toUpperCase();
type Filter = 'all' | 'rehab' | 'review' | 'changed';

export function CoachShell({ me }: { me: Me }) {
  const [section, setSection] = useState<Section>('home');
  const [athletes, setAthletes] = useState<AthleteRow[]>([]);
  const [status, setStatus] = useState<Record<string, AthleteStatus>>({});
  const [open, setOpen] = useState<AthleteRow | null>(null);
  const [aTab, setATab] = useState<ATab>('overview');
  const [view, setView] = useState<Me | null>(null);
  const [seed, setSeed] = useState<Video | null>(null);
  const [studio, setStudio] = useState<Video | null>(null);
  const [rec, setRec] = useState(false);
  const [assess, setAssess] = useState<{ plan?: string[] } | null>(null);
  const [adding, setAdding] = useState(false);
  const [newAthlete, setNewAthlete] = useState(false);
  const [find, setFind] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [err, setErr] = useState<string | null>(null);

  const reload = useCallback(() => {
    listMyAthletes().then((list) => {
      const live = list.filter((a) => a.status !== 'archived');
      setAthletes(live);
      setOpen((cur) => (cur ? live.find((a) => a.id === cur.id) ?? null : null));
      void loadStatuses(live, me.profileId).then(setStatus).catch(() => undefined);
    }).catch((e) => setErr((e as Error).message));
  }, [me.profileId]);
  useEffect(() => { reload(); }, [reload]);
  useEffect(() => { if (!open) { setView(null); return; } let on = true; void asAthlete(me, open).then((v) => on && setView(v)); return () => { on = false; }; }, [me, open]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setFind(true); } if (e.key === 'Escape') setFind(false); };
    addEventListener('keydown', k); return () => removeEventListener('keydown', k);
  }, []);

  const goAthlete = (a: AthleteRow, t: ATab = 'overview') => { setOpen(a); setATab(t); setSeed(null); setSection('athletes'); setFind(false); window.scrollTo({ top: 0 }); };
  const analyze = (v: Video) => { const a = athletes.find((x) => x.id === v.athlete_id); if (a) { setOpen(a); setSeed(v); setATab('library'); setSection('athletes'); } else setStudio(v); };
  const changed = () => { setRefresh((r) => r + 1); reload(); };

  const body = (
    <MapAthlete.Provider value={open?.id ?? null}>
      {err && <div className="text-sm text-orange-400 mb-3">{err}</div>}
      {section === 'home' && <Home me={me} athletes={athletes} status={status} onOpen={goAthlete} onSection={setSection} />}
      {section === 'athletes' && (
        <div className="lg:grid lg:grid-cols-[300px_minmax(0,1fr)] lg:gap-6 lg:items-start">
          <div className={open ? 'hidden lg:block' : ''}><Roster athletes={athletes} status={status} selected={open?.id ?? null} onOpen={(a) => goAthlete(a)} onNew={() => setNewAthlete(true)} /></div>
          {open ? (
            <div className="min-w-0">
              <button type="button" onClick={() => setOpen(null)} className="lg:hidden mb-3 text-[13px] font-semibold text-[#FF9A4D]">‹ All athletes</button>
              <AthletePage key={open.id} me={me} athlete={open} athletes={athletes} status={status[open.id]} view={view} tab={aTab} onTab={setATab} seed={seed} refreshKey={refresh} onChanged={changed} onAssess={(plan) => setAssess({ plan })} />
            </div>
          ) : <div className="hidden lg:grid place-items-center min-h-[40vh] rounded-2xl border border-[#2D7BFF]/20 text-[#8ea3cf] text-sm">Pick an athlete.</div>}
        </div>
      )}
      {section === 'video' && (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-2"><div className="font-metric text-[22px] font-extrabold text-white flex-1">Video</div>
            <button type="button" onClick={() => setRec(true)} className="h-10 px-4 rounded-xl bg-[#FF4D00] text-[13px] font-bold text-white flex items-center gap-2"><span className="w-2.5 h-2.5 rounded-full bg-white" />Record</button></div>
          <Library me={me} athletes={athletes} refreshKey={refresh} onCompare={(v) => setStudio(v)} onAnalyze={analyze} />
        </div>
      )}
      {section === 'plans' && <Plans me={me} athletes={athletes} status={status} open={open} onPick={(a) => setOpen(a)} />}
      {section === 'lab' && (
        <div className="flex flex-col gap-3 max-w-4xl">
          <div className="flex flex-wrap items-center gap-2"><div className="font-metric text-[22px] font-extrabold text-white flex-1">Exercise Lab</div>
            <button type="button" onClick={() => setAdding(true)} className="h-10 px-4 rounded-full border border-[#00E5FF]/60 bg-[#00E5FF]/10 text-[13px] font-bold text-white flex items-center gap-1.5"><Plus className="w-4 h-4" />Add exercise or demo</button></div>
          <Knowledge me={me} />
        </div>
      )}
      {section === 'settings' && (
        <div className="max-w-xl flex flex-col gap-3">
          <div className="rounded-2xl border border-[#2D7BFF]/30 bg-[#0a1534] p-4 flex items-center gap-3">
            <div className="w-12 h-12 rounded-full bg-[#13214a] grid place-items-center font-bold">{initials(me.name)}</div>
            <div className="flex-1"><div className="font-bold">{me.name}</div><div className="text-[12px] text-[#9db0d8] capitalize">{me.role}</div></div>
            <button type="button" onClick={() => void signOut()} className="h-10 px-4 rounded-xl border border-[#2D7BFF]/50 text-sm">Sign out</button>
          </div>
          <div className="text-[11px] text-[#5F7396]">PROVEN · build {BUILD}</div>
        </div>
      )}
    </MapAthlete.Provider>
  );

  return (
    <div className="min-h-dvh bg-[#040a18] text-zinc-100">
      <header className="sticky top-0 z-20 flex items-center gap-3 md:gap-4 px-4 md:px-5 h-14 md:h-[60px] bg-[#050d1f]/95 backdrop-blur border-b border-[#2D7BFF]/30">
        <ProvenLockup height={28} />
        <span className="hidden lg:block font-label text-[10px] tracking-[.12em] text-[#9db0d8]">COACHES APP</span>
        <nav aria-label="Coaches App" className="hidden md:flex gap-1 ml-2">
          {NAV.map((n) => (
            <button key={n.id} type="button" onClick={() => { setSection(n.id); window.scrollTo({ top: 0 }); }} aria-current={section === n.id ? 'page' : undefined}
              className={`h-9 px-3.5 rounded-[10px] text-[13.5px] ${section === n.id ? 'bg-gradient-to-r from-[#FF7A1F] to-[#FF4D00] font-bold text-white' : 'font-semibold text-[#9db0d8] hover:text-white'}`}>{n.label}</button>
          ))}
        </nav>
        <span className="flex-1" />
        <button type="button" onClick={() => setFind(true)} className="hidden md:flex h-9 w-[210px] items-center gap-2 rounded-[10px] border border-[#2D7BFF]/35 px-2.5 text-[12.5px] text-[#8ea3cf]"><Search className="w-4 h-4" />Find athlete…<span className="ml-auto text-[11px] font-semibold">Ctrl K</span></button>
        <button type="button" onClick={() => setFind(true)} aria-label="Find athlete" className="md:hidden w-9 h-9 grid place-items-center text-[#cfe0ff]"><Search className="w-5 h-5" /></button>
        <button type="button" onClick={() => setRec(true)} className="h-9 px-3 md:px-3.5 rounded-[10px] bg-[#FF4D00] flex items-center gap-2 text-[13px] font-bold text-white"><span className="w-2.5 h-2.5 rounded-full bg-white" /><span className="hidden sm:inline">Record</span></button>
        <button type="button" onClick={() => setSection('settings')} title={`${me.name} · build ${BUILD}`} className="w-9 h-9 rounded-full bg-[#13214a] grid place-items-center text-[12px] font-bold">{initials(me.name)}</button>
      </header>
      <main className="px-3 md:px-6 pt-4 pb-28 md:pb-10">{body}</main>
      <nav aria-label="Coaches App" className="md:hidden fixed bottom-0 inset-x-0 z-10 bg-[#040916]/97 border-t border-[#2D7BFF]/35 pb-[env(safe-area-inset-bottom)]">
        <div className="grid grid-cols-5">
          {NAV.map((n) => (
            <button key={n.id} type="button" onClick={() => setSection(n.id)} className={`h-16 flex flex-col items-center justify-center gap-1 text-[10px] ${section === n.id ? 'text-[#FF7A1F] font-bold' : 'text-[#8ea3cf] font-semibold'}`}>{n.icon}{n.label === 'Exercise Lab' ? 'Lab' : n.label}</button>
          ))}
        </div>
      </nav>

      {find && <Finder athletes={athletes} status={status} onPick={(a) => goAthlete(a)} onClose={() => setFind(false)} />}
      {rec && (
        <div className="fixed inset-0 z-40 bg-[#040a18] overflow-y-auto">
          <div className="sticky top-0 z-10 flex items-center gap-3 px-4 h-14 bg-[#040a18]/95 border-b border-[#2D7BFF]/25">
            <button type="button" onClick={() => setRec(false)} aria-label="Close" className="w-9 h-9 rounded-full border border-[#2D7BFF]/50 grid place-items-center"><X className="w-5 h-5" /></button>
            <div className="font-metric text-[17px] font-extrabold text-white">Record</div>
          </div>
          <div className="max-w-xl mx-auto p-3"><Record me={me} athletes={athletes} athleteId={open?.id ?? null} onSaved={(v) => { setRec(false); changed(); analyze(v); }} /></div>
        </div>
      )}
      {newAthlete && (
        <div className="fixed inset-0 z-40 bg-black/70 grid place-items-center p-3">
          <div className="w-full max-w-xl max-h-[92vh] overflow-auto rounded-2xl border border-[#2D7BFF]/40 bg-[#050d1f] p-4">
            <AthleteForm me={me} onCancel={() => setNewAthlete(false)} onDone={(a) => { setNewAthlete(false); reload(); if (a) goAthlete(a); }} />
          </div>
        </div>
      )}
      {adding && <MediaUpload me={me} onClose={() => setAdding(false)} />}
      {studio && <MapAthlete.Provider value={studio.athlete_id ?? null}><Guard key={studio.id} onBack={() => setStudio(null)}><Studio me={me} video={studio} athletes={athletes} onClose={() => setStudio(null)} onChanged={changed} /></Guard></MapAthlete.Provider>}
      {assess && (
        <Suspense fallback={<div className="fixed inset-0 z-40 grid place-items-center bg-[#040a18] text-sm text-[#8ea3cf]">Opening Assessment…</div>}>
          <MapAthlete.Provider value={open?.id ?? null}>
            <LabView title="Assessment" onClose={() => { setAssess(null); changed(); }} start={open ? { athleteId: open.id, athlete: nameOf(open), plan: assess.plan } : null} />
          </MapAthlete.Provider>
        </Suspense>
      )}
    </div>
  );
}

function Chip({ s }: { s?: AthleteStatus }) {
  const c = chipOf(s);
  if (!c.label) return null;
  return <span className="shrink-0 rounded-full border px-2 py-0.5 text-[10.5px] font-bold" style={{ color: TONE[c.tone], borderColor: `${TONE[c.tone]}66`, background: `${TONE[c.tone]}1f` }}>{c.label}</span>;
}

function Roster({ athletes, status, selected, onOpen, onNew }: { athletes: AthleteRow[]; status: Record<string, AthleteStatus>; selected: string | null; onOpen: (a: AthleteRow) => void; onNew: () => void }) {
  const [f, setF] = useState<Filter>('all');
  const [q, setQ] = useState('');
  const count = (k: Filter) => athletes.filter((a) => match(k, status[a.id])).length;
  const list = athletes.filter((a) => match(f, status[a.id]) && nameOf(a).toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <div className="flex flex-col gap-2">
      <div className="flex justify-between items-center"><span className={LBL}>Athletes</span><button type="button" onClick={onNew} className="text-[12.5px] font-bold text-[#FF9A4D]">+ New athlete</button></div>
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search" aria-label="Search athletes" className="h-10 rounded-xl border border-[#2D7BFF]/35 bg-[#0a1534] px-3 text-[14px] text-white placeholder:text-[#6f84ad]" />
      <div className="flex flex-wrap gap-1.5">
        {([['all', 'All'], ['rehab', 'Rehab'], ['review', 'To review'], ['changed', 'Changed']] as const).map(([k, l]) => (
          <button key={k} type="button" onClick={() => setF(k)} className={`rounded-full border px-2.5 py-1 text-[11.5px] font-semibold ${f === k ? 'border-[#FF7A1F] text-white' : 'border-[#2D7BFF]/35 text-[#9db0d8]'}`}>{l} {count(k)}</button>
        ))}
      </div>
      {list.map((a) => (
        <button key={a.id} type="button" onClick={() => onOpen(a)} className={`flex items-center gap-2.5 rounded-xl border px-2.5 py-2 text-left ${selected === a.id ? 'border-[#FF7A1F] bg-[#FF7A1F]/[.12]' : 'border-[#2D7BFF]/22 bg-[#0a1534]'}`}>
          <span className="w-9 h-9 rounded-full bg-[#13214a] grid place-items-center text-[12px] font-bold shrink-0">{initials(nameOf(a))}</span>
          <span className="flex-1 min-w-0"><b className="block text-[13.5px] text-white truncate">{nameOf(a)}</b><span className="block text-[11.5px] text-[#9db0d8] truncate">{[a.sport, a.position].filter(Boolean).join(' · ') || '—'}</span></span>
          <Chip s={status[a.id]} />
        </button>
      ))}
      {!list.length && <div className="text-[13px] text-[#8ea3cf]">No athletes here.</div>}
    </div>
  );
}
function match(f: Filter, s?: AthleteStatus) {
  if (f === 'all') return true;
  if (!s) return false;
  return f === 'rehab' ? isOn(s.rx) : f === 'review' ? s.toReview > 0 : s.changes.length > 0;
}

function Finder({ athletes, status, onPick, onClose }: { athletes: AthleteRow[]; status: Record<string, AthleteStatus>; onPick: (a: AthleteRow) => void; onClose: () => void }) {
  const [q, setQ] = useState('');
  const [i, setI] = useState(0);
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => { ref.current?.focus(); }, []);
  const list = useMemo(() => athletes.filter((a) => nameOf(a).toLowerCase().includes(q.trim().toLowerCase())).slice(0, 8), [athletes, q]);
  return (
    <div className="fixed inset-0 z-50 bg-black/60 grid place-items-start justify-center pt-[12vh] px-3" onClick={onClose}>
      <div className="w-full max-w-[460px] rounded-2xl border border-[#2D7BFF]/50 bg-[#050d1f] p-2 shadow-[0_20px_60px_rgba(0,0,0,.6)]" onClick={(e) => e.stopPropagation()}>
        <input ref={ref} value={q} onChange={(e) => { setQ(e.target.value); setI(0); }} placeholder="Find athlete" aria-label="Find athlete"
          onKeyDown={(e) => { if (e.key === 'ArrowDown') setI((x) => Math.min(list.length - 1, x + 1)); if (e.key === 'ArrowUp') setI((x) => Math.max(0, x - 1)); if (e.key === 'Enter' && list[i]) onPick(list[i]); }}
          className="w-full h-11 rounded-xl bg-[#0a1534] border border-[#2D7BFF]/40 px-3 text-[15px] text-white" />
        <div className="mt-1 flex flex-col">
          {list.map((a, k) => (
            <button key={a.id} type="button" onClick={() => onPick(a)} className={`flex items-center gap-2 rounded-lg px-2.5 py-2 text-left ${k === i ? 'bg-[#13214a]' : ''}`}>
              <span className="flex-1 text-[14px] text-white">{nameOf(a)}</span><Chip s={status[a.id]} />
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

function Home({ me, athletes, status, onOpen, onSection }: { me: Me; athletes: AthleteRow[]; status: Record<string, AthleteStatus>; onOpen: (a: AthleteRow, t?: ATab) => void; onSection: (s: Section) => void }) {
  const rehab = athletes.filter((a) => status[a.id] && isOn(status[a.id].rx));
  const review = athletes.filter((a) => (status[a.id]?.toReview ?? 0) > 0);
  const changed = athletes.filter((a) => (status[a.id]?.changes.length ?? 0) > 0);
  const noPlan = athletes.filter((a) => status[a.id] && !status[a.id].program);
  const List = ({ title, list, t, note }: { title: string; list: AthleteRow[]; t: ATab; note: (a: AthleteRow) => string }) => (
    <div className="rounded-2xl border border-[#2D7BFF]/25 bg-[#0a1534] p-3 flex flex-col gap-1.5">
      <div className={LBL}>{title} · {list.length}</div>
      {list.slice(0, 6).map((a) => (
        <button key={a.id} type="button" onClick={() => onOpen(a, t)} className="flex items-center gap-2 rounded-lg border border-[#2D7BFF]/15 bg-[#050d1f] px-2.5 py-2 text-left">
          <span className="flex-1 min-w-0"><b className="block text-[13.5px] text-white truncate">{nameOf(a)}</b><span className="block text-[11.5px] text-[#9db0d8] truncate">{note(a)}</span></span>
        </button>
      ))}
      {!list.length && <div className="text-[12.5px] text-[#8ea3cf]">None.</div>}
    </div>
  );
  return (
    <div className="flex flex-col gap-4">
      <div><div className="font-metric text-[22px] font-extrabold text-white">Hi {me.name.split(' ')[0]}</div><div className="text-[13px] text-[#9db0d8]">{athletes.length} athletes</div></div>
      <div className="grid md:grid-cols-2 xl:grid-cols-4 gap-3">
        <List title="Clips to review" list={review} t="library" note={(a) => `${status[a.id].toReview} sent to you`} />
        <List title="Changed their plan" list={changed} t="plan" note={(a) => status[a.id].changes[0]?.text ?? ''} />
        <List title="Rehab" list={rehab} t="rehab" note={(a) => status[a.id].rx.note || 'Limits on'} />
        <List title="No plan yet" list={noPlan} t="plan" note={() => 'Draft a program'} />
      </div>
      <div className="rounded-2xl border border-[#2D7BFF]/25 bg-[#050d1f] p-3">
        <div className="flex items-center justify-between mb-2"><div className={LBL}>Group session · check athletes in</div><button type="button" onClick={() => onSection('video')} className="text-[12px] font-semibold text-[#9db0d8]">Video ›</button></div>
        <GroupTab me={me} athletes={athletes} onOpen={(a) => onOpen(a, 'overview')} />
      </div>
    </div>
  );
}

function Plans({ me, athletes, status, open, onPick }: { me: Me; athletes: AthleteRow[]; status: Record<string, AthleteStatus>; open: AthleteRow | null; onPick: (a: AthleteRow) => void }) {
  return (
    <div className="lg:grid lg:grid-cols-[260px_minmax(0,1fr)] lg:gap-6 lg:items-start">
      <div className="flex flex-col gap-1.5 mb-4 lg:mb-0">
        <div className={LBL}>Plans</div>
        {athletes.map((a) => (
          <button key={a.id} type="button" onClick={() => onPick(a)} className={`flex items-center gap-2 rounded-xl border px-2.5 py-2 text-left ${open?.id === a.id ? 'border-[#FF7A1F] bg-[#FF7A1F]/[.12]' : 'border-[#2D7BFF]/22 bg-[#0a1534]'}`}>
            <span className="flex-1 min-w-0 text-[13.5px] font-bold text-white truncate">{nameOf(a)}</span><Chip s={status[a.id]} />
          </button>
        ))}
      </div>
      {open ? <Suspense fallback={LOAD}><PlanBuilder key={open.id} me={me} athlete={open} /></Suspense>
        : <div className="grid place-items-center min-h-[40vh] rounded-2xl border border-[#2D7BFF]/20 text-[#8ea3cf] text-sm">Pick an athlete to see or draft their plan.</div>}
    </div>
  );
}
