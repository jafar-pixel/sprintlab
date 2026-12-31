// PROVEN Performance Workspace: one app for coaches and athletes. Coaches pick an athlete;
// athletes open on their own. Tabs: Analysis · Assessment · Training · Group · Sensors · Progress.
// Tablet / desktop: top bar, sidebar and tab bar. Phones: the same sections as screens with a
// bottom bar.
import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import {
  BarChart3, Bell, PersonStanding, ChevronRight, ClipboardList, Dumbbell, Home, Library as LibraryIcon, Menu, PlaySquare, Radio, Search, Settings, TrendingUp, Users,
} from 'lucide-react';
import { ProvenLockup } from '../proven/brand/ProvenLogo';
import { MapAthlete } from '../proven/testMaps';
import { asAthlete, listMyAthletes, signOut } from './api';
import type { AthleteRow, Me, Video } from './api';
import { AthleteProfile, Athletes } from './AthleteProfile';
import { Guard } from './Guard';
import { Knowledge } from './Knowledge';
import { Studio } from './Studio';
import { AthleteShell } from './AthleteShell';
import { CommandCenter } from './command/CommandCenter';
import { AnalysisTab, AssessmentTab, GroupTab, ProgressTab, SensorsTab, TrainingTab } from './WorkspaceTabs';
const LabView = lazy(() => import('./LabView'));
const ExerciseLab = lazy(() => import('./lab/ExerciseLab').then((m) => ({ default: m.ExerciseLab })));

export type WTab = 'analysis' | 'assessment' | 'training' | 'lab' | 'group' | 'sensors' | 'progress';
type Section = 'workspace' | 'athletes' | 'library' | 'settings';

declare const __BUILD__: string;
const BUILD = typeof __BUILD__ === 'string' ? __BUILD__ : 'dev';

const TABS: { id: WTab; label: string; icon: React.ReactNode; coach?: boolean }[] = [
  { id: 'analysis', label: 'Analysis', icon: <PlaySquare className="w-5 h-5" /> },
  { id: 'assessment', label: 'Assessment', icon: <ClipboardList className="w-5 h-5" /> },
  { id: 'training', label: 'Training', icon: <TrendingUp className="w-5 h-5" /> },
  { id: 'lab', label: 'Exercise Lab', icon: <PersonStanding className="w-5 h-5" /> },
  { id: 'group', label: 'Group', icon: <Users className="w-5 h-5" />, coach: true },
  { id: 'sensors', label: 'Sensors', icon: <Radio className="w-5 h-5" /> },
  { id: 'progress', label: 'Progress', icon: <BarChart3 className="w-5 h-5" /> },
];

export function Workspace({ me }: { me: Me }) {
  const isAthlete = me.role === 'athlete';
  const [section, setSection] = useState<Section>('workspace');
  const [tab, setTab] = useState<WTab>(isAthlete ? 'training' : 'analysis');
  const [athletes, setAthletes] = useState<AthleteRow[]>([]);
  const [open, setOpen] = useState<AthleteRow | null>(isAthlete ? me.athlete : null);
  const [view, setView] = useState<Me | null>(isAthlete ? me : null);
  const [clip, setClip] = useState<Video | null>(null);
  const [studio, setStudio] = useState<Video | null>(null);
  const [assess, setAssess] = useState<{ plan?: string[] } | null>(null);
  const [refresh, setRefresh] = useState(0);
  const [newBio, setNewBio] = useState(0);
  const [collapsed, setCollapsed] = useState(false);
  const [more, setMore] = useState(false);
  const [listErr, setListErr] = useState<string | null>(null);

  const reloadAthletes = useCallback(() => {
    if (isAthlete) return;
    listMyAthletes().then((list) => {
      setAthletes(list);
      setOpen((cur) => (cur ? list.find((a) => a.id === cur.id) ?? null : null));
    }).catch((e) => setListErr((e as Error).message));
  }, [isAthlete]);
  useEffect(() => { reloadAthletes(); }, [reloadAthletes]);
  // A coach sees the athlete's own screens (Today, Path) as that athlete.
  useEffect(() => {
    if (isAthlete) return;
    if (!open) { setView(null); return; }
    let live = true;
    void asAthlete(me, open).then((v) => live && setView(v));
    return () => { live = false; };
  }, [me, open, isAthlete]);

  if (isAthlete && me.athlete) return <AthleteShell me={me} />;
  if (!isAthlete) return <CommandCenter me={me} />;
  const go = (t: WTab) => { setSection('workspace'); setTab(t); setMore(false); };
  const pickAthlete = (a: AthleteRow) => { setOpen(a); setClip(null); setSection('workspace'); };
  const analyze = (v: Video) => { if (v.athlete_id && v.athlete_id !== open?.id) { const a = athletes.find((x) => x.id === v.athlete_id); if (a) setOpen(a); } setClip(v); go('analysis'); };
  const startAssess = (plan?: string[]) => setAssess({ plan });
  const tabs = TABS.filter((t) => !t.coach || !isAthlete);
  const name = open ? `${open.first_name} ${open.last_name}`.trim() : '';
  const initials = (s: string) => s.split(' ').map((x) => x[0]).join('').slice(0, 2).toUpperCase();

  const navItems: { id: string; label: string; icon: React.ReactNode; on: boolean; fn: () => void; coach?: boolean }[] = [
    { id: 'workspace', label: 'Workspace', icon: <Home className="w-[22px] h-[22px]" />, on: section === 'workspace' && tab === 'analysis', fn: () => go('analysis') },
    { id: 'assessment', label: 'Assessment', icon: <ClipboardList className="w-[22px] h-[22px]" />, on: section === 'workspace' && tab === 'assessment', fn: () => go('assessment') },
    { id: 'training', label: 'Training', icon: <Dumbbell className="w-[22px] h-[22px]" />, on: section === 'workspace' && tab === 'training', fn: () => go('training') },
    { id: 'lab', label: 'Exercise Lab', icon: <PersonStanding className="w-[22px] h-[22px]" />, on: section === 'workspace' && tab === 'lab', fn: () => go('lab') },
    { id: 'group', label: 'Group Sessions', icon: <Users className="w-[22px] h-[22px]" />, on: section === 'workspace' && tab === 'group', fn: () => go('group'), coach: true },
    { id: 'sensors', label: 'Sensors', icon: <Radio className="w-[22px] h-[22px]" />, on: section === 'workspace' && tab === 'sensors', fn: () => go('sensors') },
    { id: 'progress', label: 'Progress', icon: <BarChart3 className="w-[22px] h-[22px]" />, on: section === 'workspace' && tab === 'progress', fn: () => go('progress') },
    { id: 'library', label: 'Exercise Library', icon: <LibraryIcon className="w-[22px] h-[22px]" />, on: section === 'library', fn: () => { setSection('library'); setMore(false); } },
  ];
  const lowerItems = [
    ...(isAthlete ? [] : [{ id: 'athletes', label: 'Athletes', icon: <Users className="w-[22px] h-[22px]" />, on: section === 'athletes', fn: () => { setSection('athletes'); setMore(false); } }]),
    { id: 'settings', label: 'Settings', icon: <Settings className="w-[22px] h-[22px]" />, on: section === 'settings', fn: () => { setSection('settings'); setMore(false); } },
  ];
  const navBtn = (n: { id: string; label: string; icon: React.ReactNode; on: boolean; fn: () => void }) => (
    <button key={n.id} type="button" onClick={n.fn} title={n.label}
      className={`h-12 px-4 rounded-xl flex items-center gap-4 text-[17px] font-medium text-left transition-colors ${n.on ? 'bg-gradient-to-r from-[#B4531A] to-[#8A3E16] text-white shadow-[0_0_18px_#FF7A1A33]' : 'text-[#D6DEEB] hover:bg-[#111E33]'}`}>
      <span className={n.on ? 'text-[#FFB066]' : 'text-[#C9D4E5]'}>{n.icon}</span>{!collapsed && n.label}
    </button>
  );

  // ── what the main area shows ──
  const needAthlete = section === 'workspace' && !open && tab !== 'group';
  const body = (
    <MapAthlete.Provider value={open?.id ?? null}>
      {section === 'workspace' && needAthlete && (
        <div className="flex flex-col gap-3">
          <div className="text-[15px] text-[#8A9AB5]">Choose an athlete to open their workspace.</div>
          {listErr ? <div className="text-sm text-orange-400">{listErr}</div> : <Athletes me={me} athletes={athletes} onOpen={pickAthlete} onChanged={reloadAthletes} newBio={newBio} />}
        </div>
      )}
      {section === 'workspace' && !needAthlete && (
        <>
          {tab === 'analysis' && open && <AnalysisTab key={open.id} me={me} athlete={open} athletes={athletes} seed={clip} refreshKey={refresh} onChanged={() => { setRefresh((r) => r + 1); reloadAthletes(); }} />}
          {tab === 'assessment' && open && <AssessmentTab me={me} athlete={open} onAssess={startAssess} />}
          {tab === 'training' && open && <TrainingTab me={me} view={view} athlete={open} onRecord={() => go('analysis')} />}
          {tab === 'lab' && open && <Suspense fallback={<div className="text-[13px] text-[#8A9AB5]">Loading the Exercise Lab…</div>}><ExerciseLab me={me} athlete={open} isCoach={!isAthlete} /></Suspense>}
          {tab === 'group' && <GroupTab me={me} athletes={athletes} onOpen={(a, t) => { pickAthlete(a); go(t); }} />}
          {tab === 'sensors' && open && <SensorsTab me={me} athlete={open} />}
          {tab === 'progress' && open && <ProgressTab view={view} athlete={open} isCoach={!isAthlete} onAssess={startAssess} />}
        </>
      )}
      {section === 'athletes' && (listErr ? <div className="text-sm text-orange-400">{listErr}</div> : (
        <div className="lg:grid lg:grid-cols-[300px_minmax(0,1fr)] xl:grid-cols-[340px_minmax(0,1fr)] lg:gap-6 lg:items-start">
          <div className={open ? 'hidden lg:block' : ''}>
            <Athletes me={me} athletes={athletes} onOpen={(a) => setOpen(a)} onChanged={reloadAthletes} selectedId={open?.id ?? null} newBio={newBio} />
          </div>
          {open ? (
            <AthleteProfile me={me} athlete={open} athletes={athletes} onBack={() => setOpen(null)} onAnalyze={analyze} refreshKey={refresh}
              onChanged={() => { reloadAthletes(); setRefresh((r) => r + 1); }} onAssess={startAssess} />
          ) : <div className="hidden lg:grid place-items-center min-h-[40vh] rounded-2xl border border-[#1C2A42] text-[#8A9AB5] text-sm">Pick an athlete, or add a new Athlete Bio.</div>}
        </div>
      ))}
      {section === 'library' && <div className="max-w-3xl"><Knowledge me={me} /></div>}
      {section === 'settings' && (
        <div className="max-w-xl flex flex-col gap-3">
          <div className="rounded-2xl border border-[#1C2A42] bg-[#0B1526]/90 p-4 flex items-center gap-3">
            <div className="w-12 h-12 rounded-full bg-[#111E33] border border-[#1C2A42] grid place-items-center font-bold">{initials(me.name)}</div>
            <div className="flex-1"><div className="font-bold">{me.name}</div><div className="text-[12px] text-[#8A9AB5] capitalize">{me.role}</div></div>
            <button type="button" onClick={() => void signOut()} className="h-10 px-4 rounded-xl border border-[#2A3A56] text-sm">Sign out</button>
          </div>
          {!isAthlete && (
            <div className="rounded-2xl border border-[#1C2A42] bg-[#0B1526]/90 p-4 flex flex-col gap-2">
              <div className="font-bold">Athletes</div>
              <button type="button" onClick={() => { setOpen(null); setNewBio((n) => n + 1); setSection('athletes'); }} className="h-10 px-4 rounded-xl bg-[#FF7A1A] text-black font-bold text-sm self-start">New Athlete Bio</button>
            </div>
          )}
          <div className="text-[11px] text-[#5F7396]">PROVEN · build {BUILD}</div>
        </div>
      )}
    </MapAthlete.Provider>
  );

  return (
    <div className="min-h-dvh bg-[#070E1A] text-zinc-100 bg-[radial-gradient(120%_80%_at_100%_0%,#0F2240_0%,transparent_55%)]">
      {/* top bar */}
      <header className="sticky top-0 z-20 flex items-center gap-3 md:gap-5 px-4 md:px-6 h-14 md:h-[68px] bg-[#070E1A]/95 backdrop-blur border-b border-[#1C2A42]">
        <button type="button" onClick={() => (window.innerWidth >= 768 ? setCollapsed((x) => !x) : setMore((x) => !x))} aria-label="Menu" className="text-[#D6DEEB]"><Menu className="w-7 h-7" /></button>
        <ProvenLockup height={34} />
        <span className="hidden md:block h-9 w-px bg-[#1C2A42]" />
        <span className="hidden md:block text-[22px] font-medium text-white/95">Performance Workspace</span>
        {open && <span className="md:hidden text-[12px] text-[#8A9AB5] truncate">{name}</span>}
        <div className="ml-auto flex items-center gap-5">
          <button type="button" onClick={() => setSection(isAthlete ? 'library' : 'athletes')} aria-label="Search" className="hidden md:block text-[#D6DEEB]"><Search className="w-6 h-6" /></button>
          <span className="relative hidden md:block"><Bell className="w-6 h-6 text-[#D6DEEB]" /><span className="absolute -top-0.5 right-0 w-2.5 h-2.5 rounded-full bg-[#FF7A1A]" /></span>
          <button type="button" onClick={() => setSection('settings')} title={`${me.name} · build ${BUILD}`} className="w-10 h-10 rounded-full bg-[#1A2A44] border border-[#2A3A56] grid place-items-center text-[14px] font-bold">{initials(me.name)}</button>
        </div>
      </header>
      {more && (
        <div className="md:hidden fixed inset-x-0 top-14 z-30 bg-[#08111F] border-b border-[#1C2A42] p-3 flex flex-col gap-1">
          {[...navItems.filter((n) => !n.coach || !isAthlete).filter((n) => n.id === 'library'), ...lowerItems].map(navBtn)}
        </div>
      )}

      <div className="md:flex">
        {/* sidebar */}
        <aside className={`hidden md:flex flex-col ${collapsed ? 'w-[84px]' : 'w-[270px]'} shrink-0 h-[calc(100dvh-68px)] sticky top-[68px] border-r border-[#1C2A42] bg-[#08111F]/80 overflow-y-auto no-scrollbars`}>
          <button type="button" onClick={() => setSection(isAthlete ? 'settings' : 'athletes')} className="mx-3 mt-4 mb-3 p-2 rounded-2xl flex items-center gap-3 text-left hover:bg-[#111E33]">
            <div className="w-[72px] h-[72px] rounded-full bg-gradient-to-br from-[#FF7A1A] to-[#7A2E08] grid place-items-center text-2xl font-black text-black shrink-0 ring-2 ring-[#1C2A42]">
              {open ? initials(name) : <Users className="w-7 h-7" />}
            </div>
            {!collapsed && (
              <div className="min-w-0 flex-1">
                <div className="text-[20px] font-bold truncate text-white">{open ? name : 'Choose athlete'}</div>
                <div className="text-[15px] text-[#C9D4E5] flex items-center gap-1">{open ? 'Athlete Profile' : `${athletes.length} athletes`}<ChevronRight className="w-4 h-4 ml-auto" /></div>
              </div>
            )}
          </button>
          <nav className="flex flex-col gap-1 px-3">
            {navItems.filter((n) => !n.coach || !isAthlete).map(navBtn)}
            <span className="my-2 h-px bg-[#1C2A42]" />
            {lowerItems.map(navBtn)}
          </nav>
          {!collapsed && <img src="/brand/movement-intelligence.webp" alt="PROVEN Movement Intelligence" className="mt-auto mx-3 mb-4 rounded-xl border border-[#1C2A42] select-none" draggable={false} />}
        </aside>

        <div className="flex-1 min-w-0 flex flex-col">
          {section === 'workspace' && (
            <div className="hidden md:flex items-center gap-3 px-6 pt-4 overflow-x-auto no-scrollbars">
              {tabs.map((t) => (
                <button key={t.id} type="button" onClick={() => go(t.id)}
                  className={`shrink-0 h-[52px] px-6 rounded-xl flex items-center gap-3 text-[17px] font-medium border ${tab === t.id ? 'bg-[#FF7A1A] border-[#FF7A1A] text-white shadow-[0_0_22px_#FF7A1A55]' : 'bg-[#0D1728] border-[#1C2A42] text-[#E6ECF5] hover:border-[#2A3A56]'}`}>
                  {t.icon}{t.label}
                </button>
              ))}
            </div>
          )}
          <main className="flex-1 w-full px-3 md:px-6 pt-3 md:pt-4 pb-28 md:pb-8">{body}</main>
        </div>
      </div>

      {/* phone bottom bar */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-10 bg-[#070E1A]/95 backdrop-blur border-t border-[#1C2A42] pb-[env(safe-area-inset-bottom)]">
        <div className="grid" style={{ gridTemplateColumns: `repeat(${tabs.length}, 1fr)` }}>
          {tabs.map((t) => (
            <button key={t.id} type="button" onClick={() => go(t.id)}
              className={`h-16 flex flex-col items-center justify-center gap-1 text-[10px] font-semibold ${section === 'workspace' && tab === t.id ? 'text-[#FF9A4A]' : 'text-[#8A9AB5]'}`}>
              {t.icon}{t.label}
            </button>
          ))}
        </div>
      </nav>

      {studio && <MapAthlete.Provider value={studio.athlete_id ?? null}><Guard key={studio.id} onBack={() => setStudio(null)}><Studio me={me} video={studio} athletes={athletes} onClose={() => setStudio(null)} onChanged={() => { setRefresh((r) => r + 1); reloadAthletes(); }} /></Guard></MapAthlete.Provider>}
      {assess && (
        <Suspense fallback={<div className="fixed inset-0 z-40 grid place-items-center bg-[#070E1A] text-sm text-[#8A9AB5]">Opening Assessment…</div>}>
          <MapAthlete.Provider value={open?.id ?? null}>
            <LabView title="Assessment" onClose={() => setAssess(null)} start={open ? { athleteId: open.id, athlete: name, plan: assess.plan } : assess.plan ? { athleteId: null, athlete: '', plan: assess.plan } : null} />
          </MapAthlete.Provider>
        </Suspense>
      )}
    </div>
  );
}
