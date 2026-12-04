import { useCallback, useEffect, useState } from 'react';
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
import { Btn, Card, Label } from './ui';

type Tab = 'athletes' | 'today' | 'path' | 'ask' | 'record' | 'library' | 'compare' | 'knowledge';

export default function App() {
  const { ready, me, error } = useMe();
  if (!ready) return <Shell><div className="p-6 text-sm text-zinc-500">Loading…</div></Shell>;
  if (!me) return <Shell><SignIn error={error} /></Shell>;
  return <Main me={me} />;
}

function Shell({ children, me, right }: { children: React.ReactNode; me?: Me; right?: React.ReactNode }) {
  return (
    <div className="min-h-dvh bg-black text-zinc-100 flex flex-col">
      <header className="sticky top-0 z-10 flex items-center gap-2 px-4 h-14 bg-black/85 backdrop-blur border-b border-zinc-900">
        <ProvenLockup height={30} />
        {me && <span className="ml-1 text-[11px] text-zinc-500 truncate">{me.athlete ? `${me.athlete.first_name} ${me.athlete.last_name}` : me.name}</span>}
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
      { id: 'compare', label: 'Compare', icon: '⇆' }, { id: 'knowledge', label: 'Knowledge', icon: '❖' },
    ];
  const analyze = (v: Video) => setStudio(v);
  const pick = (id: Tab) => { setTab(id); if (id === 'athletes' && tab === 'athletes') setOpen(null); };
  const signOutBtn = <button type="button" onClick={() => void signOut()} className="text-[11px] text-zinc-500">Sign out</button>;

  const content = (
    <>
      {tab === 'athletes' && (listErr ? <Card className="text-sm text-orange-400">{listErr}</Card> : (
        <div className="lg:grid lg:grid-cols-[300px_minmax(0,1fr)] xl:grid-cols-[340px_minmax(0,1fr)] lg:gap-6 lg:items-start">
          <div className={`${open ? 'hidden lg:block' : ''} lg:sticky lg:top-20 lg:max-h-[calc(100dvh-104px)] lg:overflow-y-auto lg:pr-1`}>
            <Athletes me={me} athletes={athletes} onOpen={setOpen} onChanged={reloadAthletes} selectedId={open?.id ?? null} />
          </div>
          {open ? (
            <AthleteProfile me={me} athlete={open} athletes={athletes} onBack={() => setOpen(null)} onAnalyze={analyze} refreshKey={refresh} onChanged={() => { reloadAthletes(); setRefresh((r) => r + 1); }} />
          ) : (
            <Card className="hidden lg:flex flex-col items-center justify-center gap-2 min-h-[50vh] text-center text-zinc-500">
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
      {tab === 'knowledge' && <div className="md:max-w-3xl"><Knowledge me={me} /></div>}
    </>
  );

  const bottomNav = (
    <nav className={`fixed bottom-0 inset-x-0 z-10 bg-black/90 backdrop-blur border-t border-zinc-900 pb-[env(safe-area-inset-bottom)] ${isAthlete ? '' : 'md:hidden'}`}>
      <div className="max-w-xl mx-auto grid" style={{ gridTemplateColumns: `repeat(${tabs.length}, 1fr)` }}>
        {tabs.map((t) => (
          <button key={t.id} type="button" onClick={() => pick(t.id)}
            className={`h-16 flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold ${tab === t.id ? 'text-sky-300' : 'text-zinc-500'}`}>
            <span className={`text-lg leading-none ${t.id === 'record' ? 'text-red-500' : ''}`}>{t.icon}</span>
            {t.label}
          </button>
        ))}
      </div>
    </nav>
  );
  const studioView = studio && <Studio me={me} video={studio} athletes={athletes} onClose={() => setStudio(null)} onChanged={() => { setRefresh((r) => r + 1); reloadAthletes(); }} />;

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

  // Coaches: a tablet / desktop workspace (phone falls back to the mobile layout).
  const title = tabs.find((t) => t.id === tab)?.label ?? '';
  return (
    <div className="min-h-dvh bg-black text-zinc-100 md:flex">
      <aside className="hidden md:flex flex-col w-56 xl:w-60 shrink-0 h-dvh sticky top-0 border-r border-zinc-900 bg-zinc-950/80">
        <div className="px-4 h-16 flex items-center border-b border-zinc-900"><ProvenLockup height={32} /></div>
        <div className="px-4 pt-3 pb-2 text-[10px] uppercase tracking-[0.16em] text-zinc-600 font-semibold">Coach workspace</div>
        <nav className="flex flex-col gap-0.5 px-2">
          {tabs.map((t) => (
            <button key={t.id} type="button" onClick={() => pick(t.id)}
              className={`h-11 px-3 rounded-lg flex items-center gap-3 text-sm font-semibold text-left ${tab === t.id ? 'bg-proven/20 text-white border border-proven/40' : 'text-zinc-400 hover:bg-zinc-900 border border-transparent'}`}>
              <span className={`w-5 text-center text-base ${t.id === 'record' ? 'text-red-500' : ''}`}>{t.icon}</span>
              {t.id === 'record' ? 'Upload / record' : t.label}
            </button>
          ))}
          <a href="../" target="_blank" rel="noreferrer" className="h-11 px-3 rounded-lg flex items-center gap-3 text-sm font-semibold text-zinc-400 hover:bg-zinc-900 border border-transparent">
            <span className="w-5 text-center text-base">⌖</span>PROVEN Lab ↗
          </a>
        </nav>
        <div className="mt-auto p-4 border-t border-zinc-900 flex items-center gap-2">
          <div className="w-8 h-8 rounded-full bg-zinc-800 grid place-items-center text-xs font-bold">{me.name.split(' ').map((x) => x[0]).join('').slice(0, 2)}</div>
          <div className="flex-1 min-w-0">
            <div className="text-xs font-semibold truncate">{me.name}</div>
            <div className="text-[10px] text-zinc-500 capitalize">{me.role} · build {BUILD}</div>
          </div>
          {signOutBtn}
        </div>
      </aside>
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="md:hidden sticky top-0 z-10 flex items-center gap-2 px-4 h-14 bg-black/85 backdrop-blur border-b border-zinc-900">
          <ProvenLockup height={30} />
          <span className="ml-1 text-[11px] text-zinc-500 truncate">{me.name}</span>
          <div className="ml-auto">{signOutBtn}</div>
        </header>
        <header className="hidden md:flex sticky top-0 z-10 items-center gap-3 px-6 h-16 bg-black/85 backdrop-blur border-b border-zinc-900">
          <h1 className="text-lg font-bold">{title}</h1>
          {tab === 'athletes' && open && <span className="text-sm text-zinc-500">/ {open.first_name} {open.last_name}</span>}
          <div className="ml-auto flex items-center gap-2">
            {tab !== 'record' && <button type="button" onClick={() => setTab('record')} className="h-9 px-3 rounded-lg text-xs font-semibold border border-red-500/50 text-red-300">● Upload / record</button>}
          </div>
        </header>
        <main className="flex-1 w-full max-w-xl md:max-w-none mx-auto px-3 md:px-6 pt-3 md:pt-5 pb-28 md:pb-10">{content}</main>
      </div>
      {bottomNav}
      {studioView}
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
        <div className="text-xs text-zinc-500">Athletes, parents and coaches use the same PROVEN account.</div>
        <label className="flex flex-col gap-1"><Label>Email</Label>
          <input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} className="h-11 rounded-lg bg-zinc-900 border border-zinc-800 px-3 text-sm" />
        </label>
        <label className="flex flex-col gap-1"><Label>Password</Label>
          <input type="password" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && void go()} className="h-11 rounded-lg bg-zinc-900 border border-zinc-800 px-3 text-sm" />
        </label>
        {(err || error) && <div className="text-xs text-orange-400">{err || error}</div>}
        <Btn onClick={() => void go()} disabled={busy || !email || !pw}>{busy ? 'Signing in…' : 'Sign in'}</Btn>
      </Card>
    </div>
  );
}
