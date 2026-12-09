import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { Guard } from './Guard';
import { Bell, BookOpen, Camera, ClipboardList, Film, GitCompare, PersonStanding, Search, Upload, UserPlus, Users, Video as VideoIcon } from 'lucide-react';
import { ProvenLockup } from '../proven/brand/ProvenLogo';
import { listMyAthletes, signIn, signOut, useMe } from './api';
import type { AthleteRow, Me, Video } from './api';
import { Compare } from './Compare';
import { Library } from './Library';
import { Path } from './Path';
import { Record } from './Record';
import { Today } from './Today';
import { Ask } from './Ask';
import { Knowledge } from './Knowledge';
import { AthleteProfile, Athletes } from './AthleteProfile';
import { Studio } from './Studio';
import { StationCapture } from './Station';
import { Btn, Card, Label } from './ui';
const LabView = lazy(() => import('./LabView'));
import { MapAthlete } from '../proven/testMaps';

type Tab = 'athletes' | 'today' | 'path' | 'ask' | 'record' | 'library' | 'compare' | 'knowledge' | 'station';

export default function App() {
  const { ready, me, error } = useMe();
  if (!ready) return <Shell><div className="p-6 text-sm text-[#8A9AB5]">Loading…</div></Shell>;
  if (!me) return <Shell><SignIn error={error} /></Shell>;
  return <Main me={me} />;
}

function Shell({ children, me, right }: { children: React.ReactNode; me?: Me; right?: React.ReactNode }) {
  return (
    <div className="min-h-dvh bg-black text-zinc-100 flex flex-col">
      <header className="sticky top-0 z-10 flex items-center gap-2 px-4 h-14 bg-black/85 backdrop-blur border-b border-[#1C2A42]">
        <ProvenLockup height={30} />
        {me && <span className="ml-1 text-[11px] text-[#8A9AB5] truncate">{me.athlete ? `${me.athlete.first_name} ${me.athlete.last_name}` : me.name}</span>}
        <div className="ml-auto">{right}</div>
      </header>
      {children}
    </div>
  );
}

declare const __BUILD__: string;
const BUILD = typeof __BUILD__ === 'string' ? __BUILD__ : 'dev';

function Main({ me }: { me: Me }) {
  const isAthlete = me.role === 'athlete';
  const [tab, setTab] = useState<Tab>(isAthlete ? 'today' : 'athletes');
  const [preset, setPreset] = useState<{ key: string; name: string } | null>(null);
  const [seed, setSeed] = useState<Video | null>(null);
  const [refresh, setRefresh] = useState(0);
  const [studio, setStudio] = useState<Video | null>(null);
  const [assess, setAssess] = useState<{ plan?: string[] } | null>(null);
  const assessOpen = !!assess;
  const setAssessOpen = (on: boolean, plan?: string[]) => setAssess(on ? { plan } : null);
  const [newBio, setNewBio] = useState(0);

  // Coaches: every athlete they can see (the database decides), and the one they opened.
  const [athletes, setAthletes] = useState<AthleteRow[]>([]);
  const [open, setOpen] = useState<AthleteRow | null>(null);
  const [listErr, setListErr] = useState<string | null>(null);
  const reloadAthletes = useCallback(() => {
    if (isAthlete) return;
    listMyAthletes().then((list) => {
      setAthletes(list);
      setOpen((cur) => (cur ? list.find((a) => a.id === cur.id) ?? null : null));
    }).catch((e) => setListErr((e as Error).message));
  }, [isAthlete]);
  useEffect(() => { reloadAthletes(); }, [reloadAthletes]);

  const tabs: { id: Tab; label: string; icon: string }[] = isAthlete
    ? [
      { id: 'today', label: 'Today', icon: '◎' }, { id: 'path', label: 'My path', icon: '↗' }, { id: 'ask', label: 'Ask', icon: '✦' },
      { id: 'record', label: 'Record', icon: '●' }, { id: 'library', label: 'Library', icon: '▤' },
    ]
    : [
      { id: 'athletes', label: 'Athletes', icon: '◉' }, { id: 'record', label: 'Upload', icon: '●' }, { id: 'library', label: 'Library', icon: '▤' },
      { id: 'compare', label: 'Compare', icon: '⇆' }, { id: 'knowledge', label: 'Knowledge', icon: '❖' }, { id: 'station', label: 'Station', icon: '◉' },
    ];
  const analyze = (v: Video) => setStudio(v);
  const pick = (id: Tab) => { setTab(id); if (id === 'athletes' && tab === 'athletes') setOpen(null); };
  const signOutBtn = <button type="button" onClick={() => void signOut()} className="text-[11px] text-[#8A9AB5]">Sign out</button>;

  const content = (
    <MapAthlete.Provider value={isAthlete ? me.athlete?.id ?? null : open?.id ?? null}>
      {tab === 'athletes' && (listErr ? <Card className="text-sm text-orange-400">{listErr}</Card> : (
        <div className="lg:grid lg:grid-cols-[300px_minmax(0,1fr)] xl:grid-cols-[340px_minmax(0,1fr)] lg:gap-6 lg:items-start">
          <div className={`${open ? 'hidden lg:block' : ''}`}>
            <Athletes me={me} athletes={athletes} onOpen={setOpen} onChanged={reloadAthletes} selectedId={open?.id ?? null} newBio={newBio} />
          </div>
          {open ? (
            <AthleteProfile me={me} athlete={open} athletes={athletes} onBack={() => setOpen(null)} onAnalyze={analyze} refreshKey={refresh} onChanged={() => { reloadAthletes(); setRefresh((r) => r + 1); }} onAssess={(plan?: string[]) => setAssessOpen(true, plan)} />
          ) : (
            <Card className="hidden lg:flex flex-col items-center justify-center gap-2 min-h-[50vh] text-center text-[#8A9AB5]">
              <div className="text-3xl">◉</div>
              <div className="text-sm">Pick an athlete to see their videos, analysis, plan and history.</div>
              <div className="text-xs">Or open the Library to analyze any clip — no profile or assessment needed.</div>
            </Card>
          )}
        </div>
      ))}
      {tab === 'today' && <Today me={me} onRecord={(key, name) => { setPreset({ key, name }); setTab('record'); }} />}
      {tab === 'path' && <Path me={me} />}
      {tab === 'ask' && <Ask me={me} />}
      {tab === 'record' && <div className="md:max-w-2xl"><Record me={me} athletes={athletes} preset={preset} onSaved={(v) => { setRefresh((r) => r + 1); setPreset(null); setTab('library'); if (!isAthlete) setStudio(v); }} /></div>}
      {tab === 'library' && <Library me={me} athletes={athletes} onAdd={() => setTab('record')} refreshKey={refresh} onCompare={(v) => { setSeed(v); setTab('compare'); }} onAnalyze={analyze} />}
      {tab === 'compare' && <div className="md:max-w-4xl"><Compare me={me} seed={seed} /></div>}
      {tab === 'station' && <StationCapture me={me} athletes={athletes} />}
      {tab === 'knowledge' && <div className="md:max-w-3xl"><Knowledge me={me} /></div>}
    </MapAthlete.Provider>
  );

  const bottomNav = (
    <nav className={`fixed bottom-0 inset-x-0 z-10 bg-black/90 backdrop-blur border-t border-[#1C2A42] pb-[env(safe-area-inset-bottom)] ${isAthlete ? '' : 'md:hidden'}`}>
      <div className="max-w-xl mx-auto grid" style={{ gridTemplateColumns: `repeat(${tabs.length}, 1fr)` }}>
        {tabs.map((t) => (
          <button key={t.id} type="button" onClick={() => pick(t.id)}
            className={`h-16 flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold ${tab === t.id ? 'text-[#FF9A4A]' : 'text-[#8A9AB5]'}`}>
            <span className={`text-lg leading-none ${t.id === 'record' ? 'text-red-500' : ''}`}>{t.icon}</span>
            {t.label}
          </button>
        ))}
      </div>
    </nav>
  );
  const studioView = studio && <MapAthlete.Provider value={studio.athlete_id ?? null}><Guard key={studio.id} onBack={() => setStudio(null)}><Studio me={me} video={studio} athletes={athletes} onClose={() => setStudio(null)} onChanged={() => { setRefresh((r) => r + 1); reloadAthletes(); }} /></Guard></MapAthlete.Provider>;

  // Athletes: the phone app.
  if (isAthlete) {
    return (
      <Shell me={me} right={signOutBtn}>
        <main className="flex-1 w-full max-w-xl mx-auto px-3 pt-3 pb-28">{content}<div className="mt-6 text-center text-[9px] text-zinc-700">build {BUILD}</div></main>
        {bottomNav}
        {studioView}
      </Shell>
    );
  }

  // Coaches: the PROVEN Coaches App workspace (tablet / desktop); phones fall back to the mobile layout.
  const title = tab === 'athletes' && open ? 'Athlete Overview' : tabs.find((t) => t.id === tab)?.label ?? '';
  const ICON: Record<string, React.ReactNode> = {
    athletes: <Users className="w-[18px] h-[18px]" />, record: <Upload className="w-[18px] h-[18px]" />, library: <VideoIcon className="w-[18px] h-[18px]" />,
    compare: <GitCompare className="w-[18px] h-[18px]" />, knowledge: <BookOpen className="w-[18px] h-[18px]" />, station: <Camera className="w-[18px] h-[18px]" />,
  };
  const NAME: Record<string, string> = { athletes: 'Athletes', record: 'Upload / Record', library: 'Video Library', compare: 'Compare', knowledge: 'Knowledge', station: 'Station Capture' };
  const initials = me.name.split(' ').map((x) => x[0]).join('').slice(0, 2).toUpperCase();
  const navBtn = (id: Tab) => (
    <button key={id} type="button" onClick={() => pick(id)}
      className={`h-11 px-3 rounded-lg flex items-center gap-3 text-[14px] font-semibold text-left transition-colors ${tab === id ? 'bg-gradient-to-r from-[#FF7A1A]/30 to-[#FF7A1A]/5 text-[#FF9A4A] border-l-[3px] border-[#FF7A1A]' : 'text-[#B8C4D8] hover:bg-[#111E33] border-l-[3px] border-transparent'}`}>
      {ICON[id]}{NAME[id]}
    </button>
  );
  return (
    <div className="min-h-dvh bg-[#070E1A] text-zinc-100 bg-[radial-gradient(120%_80%_at_100%_0%,#0F2240_0%,transparent_55%)]">
      {/* top bar */}
      <header className="hidden md:flex sticky top-0 z-20 items-center gap-4 px-5 h-16 bg-[#070E1A]/90 backdrop-blur border-b border-[#1C2A42]">
        <ProvenLockup height={34} />
        <span className="text-[17px] font-semibold text-white/90 pr-3 border-r border-[#1C2A42]">Coaches App</span>
        <nav className="flex items-center gap-1">
          {([
            ['athletes', 'Athletes', <Users key="i" className="w-4 h-4" />],
            ['assessment', 'Assessment', <ClipboardList key="i" className="w-4 h-4" />],
            ['library', 'Analyze', <Film key="i" className="w-4 h-4" />],
            ['compare', 'Compare', <GitCompare key="i" className="w-4 h-4" />],
            ['knowledge', 'Knowledge', <BookOpen key="i" className="w-4 h-4" />],
          ] as [string, string, React.ReactNode][]).map(([id, label, icon]) => {
            const on = id === 'assessment' ? assessOpen : tab === id && !assessOpen;
            return (
              <button key={id} type="button" onClick={() => (id === 'assessment' ? setAssessOpen(true) : pick(id as Tab))}
                className={`h-10 px-3.5 rounded-lg flex items-center gap-2 text-[14px] font-semibold ${on ? 'bg-gradient-to-b from-[#FF7A1A]/25 to-[#FF7A1A]/10 text-white border border-[#FF7A1A] shadow-[0_0_16px_#FF7A1A44]' : 'text-[#B8C4D8] hover:text-white border border-transparent'}`}>
                {icon}{label}
              </button>
            );
          })}
        </nav>
        <div className="ml-auto flex items-center gap-3">
          <Search className="w-5 h-5 text-[#8A9AB5]" />
          <span className="relative"><Bell className="w-5 h-5 text-[#8A9AB5]" /><span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-[#FF7A1A]" /></span>
          <div title={`${me.name} · build ${BUILD}`} className="w-9 h-9 rounded-full bg-[#111E33] border border-[#1C2A42] grid place-items-center text-xs font-bold">{initials}</div>
          {signOutBtn}
        </div>
      </header>
      <header className="md:hidden sticky top-0 z-10 flex items-center gap-2 px-4 h-14 bg-[#070E1A]/90 backdrop-blur border-b border-[#1C2A42]">
        <ProvenLockup height={30} />
        <span className="ml-1 text-[11px] text-[#8A9AB5] truncate">Coaches App</span>
        <div className="ml-auto">{signOutBtn}</div>
      </header>
      <div className="md:flex">
        {/* sidebar */}
        <aside className="hidden md:flex flex-col w-60 xl:w-64 shrink-0 h-[calc(100dvh-64px)] sticky top-16 border-r border-[#1C2A42] bg-[#08111F]/80 overflow-y-auto no-scrollbars">
          <button type="button" onClick={() => pick('athletes')} className="m-3 p-3 rounded-xl border border-[#1C2A42] bg-[#0D1728] flex items-center gap-3 text-left hover:border-[#FF7A1A]/60">
            <div className="w-12 h-12 rounded-full bg-gradient-to-br from-[#FF7A1A] to-[#E8650A] grid place-items-center text-base font-black text-black shrink-0">
              {open ? `${open.first_name[0] ?? ''}${open.last_name?.[0] ?? ''}` : <Users className="w-5 h-5" />}
            </div>
            <div className="min-w-0">
              <div className="text-[15px] font-bold truncate">{open ? `${open.first_name} ${open.last_name}` : 'Choose athlete'}</div>
              <div className="text-[11px] text-[#8A9AB5] truncate">{open ? [open.position, open.sport, open.level].filter(Boolean).join(' · ') || 'Athlete' : `${athletes.length} athletes`}</div>
            </div>
          </button>
          <nav className="flex flex-col gap-0.5 px-2">
            {(['athletes', 'library', 'station', 'compare', 'knowledge'] as Tab[]).map(navBtn)}
            <button type="button" onClick={() => setAssessOpen(true)} className="h-11 px-3 rounded-lg flex items-center gap-3 text-[14px] font-semibold text-left text-[#B8C4D8] hover:bg-[#111E33] border-l-[3px] border-transparent">
              <ClipboardList className="w-[18px] h-[18px]" />Assessment
            </button>
          </nav>
          <div className="px-4 pt-5 pb-2 text-[11px] font-bold text-[#8A9AB5]">Quick Actions</div>
          <div className="flex flex-col gap-1.5 px-3">
            {([
              ['Record / Capture', <VideoIcon key="i" className="w-4 h-4" />, () => pick('record')],
              ['Upload Video', <Upload key="i" className="w-4 h-4" />, () => pick('record')],
              ['New Athlete Bio', <UserPlus key="i" className="w-4 h-4" />, () => { setOpen(null); setNewBio((n) => n + 1); pick('athletes'); }],
              ['Body Check', <PersonStanding key="i" className="w-4 h-4" />, () => setAssessOpen(true, ['body'])],
              ['New Assessment', <ClipboardList key="i" className="w-4 h-4" />, () => setAssessOpen(true)],
            ] as [string, React.ReactNode, () => void][]).map(([label, icon, fn]) => (
              <button key={label} type="button" onClick={fn} className="h-10 px-3 rounded-lg border border-[#1C2A42] bg-[#0D1728] flex items-center gap-2.5 text-[13px] font-semibold text-[#D6DEEB] hover:border-[#FF7A1A]/60">
                <span className="text-[#8A9AB5]">{icon}</span>{label}
              </button>
            ))}
          </div>
          <div className="mt-auto p-4 text-[10px] text-[#4A5A76]">PROVEN · build {BUILD}</div>
        </aside>
        <div className="flex-1 min-w-0 flex flex-col">
          <div className="hidden md:flex items-end gap-3 px-6 pt-5">
            <div>
              <h1 className="text-[26px] font-black tracking-tight text-white leading-none">{title}</h1>
              {tab === 'athletes' && open && <div className="text-[13px] text-[#8A9AB5] mt-1">Profile, Bio checklist, videos, plan and history</div>}
            </div>
          </div>
          <main className="flex-1 w-full max-w-xl md:max-w-none mx-auto px-3 md:px-6 pt-3 md:pt-4 pb-28 md:pb-10">{content}</main>
        </div>
      </div>
      {bottomNav}
      {studioView}
      {assessOpen && (
        <Suspense fallback={<div className="fixed inset-0 z-40 grid place-items-center bg-[#070E1A] text-sm text-[#8A9AB5]">Opening Assessment…</div>}>
<MapAthlete.Provider value={open?.id ?? null}><LabView title="Assessment" onClose={() => setAssessOpen(false)} start={open ? { athleteId: open.id, athlete: `${open.first_name} ${open.last_name}`.trim(), plan: assess?.plan } : assess?.plan ? { athleteId: null, athlete: '', plan: assess.plan } : null} /></MapAthlete.Provider>
        </Suspense>
      )}
    </div>
  );
}

function SignIn({ error }: { error: string | null }) {
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const go = async () => {
    setBusy(true); setErr(null);
    try { await signIn(email.trim(), pw); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <div className="flex-1 grid place-items-center p-5">
      <Card className="w-full max-w-sm flex flex-col gap-3 p-5">
        <div className="flex justify-center py-2"><ProvenLockup height={56} /></div>
        <div className="text-lg font-bold">Sign in</div>
        <div className="text-xs text-[#8A9AB5]">Athletes, parents and coaches use the same PROVEN account.</div>
        <label className="flex flex-col gap-1"><Label>Email</Label>
          <input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} className="h-11 rounded-lg bg-[#111E33] border border-[#1C2A42] px-3 text-sm" />
        </label>
        <label className="flex flex-col gap-1"><Label>Password</Label>
          <input type="password" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && void go()} className="h-11 rounded-lg bg-[#111E33] border border-[#1C2A42] px-3 text-sm" />
        </label>
        {(err || error) && <div className="text-xs text-orange-400">{err || error}</div>}
        <Btn onClick={() => void go()} disabled={busy || !email || !pw}>{busy ? 'Signing in…' : 'Sign in'}</Btn>
      </Card>
    </div>
  );
}
