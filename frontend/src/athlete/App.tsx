import { useEffect, useState } from 'react';
import { ProvenLockup } from '../proven/brand/ProvenLogo';
import { asAthlete, listMyAthletes, signIn, signOut, useMe } from './api';
import type { AthleteRow, Me, Video } from './api';
import { Compare } from './Compare';
import { Library } from './Library';
import { Path } from './Path';
import { Record } from './Record';
import { Today } from './Today';
import { Ask } from './Ask';
import { Knowledge } from './Knowledge';
import { Btn, Card, Label } from './ui';

type Tab = 'today' | 'path' | 'ask' | 'record' | 'library' | 'compare' | 'knowledge';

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

const PICK_KEY = 'proven.coach.athlete';

function Main({ me }: { me: Me }) {
  const isAthlete = me.role === 'athlete';
  const [tab, setTab] = useState<Tab>('today');
  const [preset, setPreset] = useState<{ key: string; name: string } | null>(null);
  const [seed, setSeed] = useState<Video | null>(null);
  const [refresh, setRefresh] = useState(0);

  // Coaches see everything an athlete sees, for any of their athletes, plus the coach tools.
  const [athletes, setAthletes] = useState<AthleteRow[]>([]);
  const [pickedId, setPickedId] = useState<string | null>(() => { try { return localStorage.getItem(PICK_KEY); } catch { return null; } });
  const [view, setView] = useState<Me | null>(isAthlete ? me : null);
  const [pickErr, setPickErr] = useState<string | null>(null);
  useEffect(() => {
    if (isAthlete) return;
    listMyAthletes().then((list) => {
      setAthletes(list);
      setPickedId((cur) => (cur && list.some((a) => a.id === cur) ? cur : list[0]?.id ?? null));
    }).catch((e) => setPickErr((e as Error).message));
  }, [isAthlete]);
  useEffect(() => {
    if (isAthlete) { setView(me); return; }
    const a = athletes.find((x) => x.id === pickedId);
    if (!a) { setView(null); return; }
    try { localStorage.setItem(PICK_KEY, a.id); } catch { /* ignore */ }
    let live = true;
    void asAthlete(me, a).then((v) => { if (live) setView(v); });
    return () => { live = false; };
  }, [isAthlete, me, athletes, pickedId]);

  const tabs: { id: Tab; label: string; icon: string }[] = [
    { id: 'today', label: 'Today', icon: '◎' },
    { id: 'path', label: isAthlete ? 'My path' : 'Path', icon: '↗' },
    { id: 'ask', label: 'Ask', icon: '✦' },
    { id: 'record', label: isAthlete ? 'Record' : 'Upload', icon: '●' },
    { id: 'library', label: 'Library', icon: '▤' },
    ...(!isAthlete ? [{ id: 'compare' as Tab, label: 'Compare', icon: '⇆' }, { id: 'knowledge' as Tab, label: 'Knowledge', icon: '❖' }] : []),
  ];
  const athleteTab = tab === 'today' || tab === 'path' || tab === 'ask';
  const noAthlete = <Card className="text-sm text-zinc-400">{pickErr ?? (athletes.length ? 'Loading athlete…' : 'No athletes linked to your account yet.')}</Card>;
  return (
    <Shell me={me} right={<button type="button" onClick={() => void signOut()} className="text-[11px] text-zinc-500">Sign out</button>}>
      <main className="flex-1 w-full max-w-xl mx-auto px-3 pt-3 pb-28">
        {!isAthlete && athleteTab && athletes.length > 0 && (
          <div className="mb-3 flex items-center gap-2">
            <Label>Athlete</Label>
            <select value={pickedId ?? ''} onChange={(e) => setPickedId(e.target.value)}
              className="flex-1 h-10 rounded-lg bg-zinc-900 border border-zinc-800 px-3 text-sm">
              {athletes.map((a) => <option key={a.id} value={a.id}>{a.first_name} {a.last_name}{a.sport ? ` · ${a.sport}` : ''}</option>)}
            </select>
          </div>
        )}
        {athleteTab && !view ? noAthlete : (
          <>
            {tab === 'today' && view && <Today key={view.athlete?.id} me={view} onRecord={(key, name) => { setPreset({ key, name }); setTab('record'); }} />}
            {tab === 'path' && view && <Path key={view.athlete?.id} me={view} />}
            {tab === 'ask' && view && <Ask key={view.athlete?.id} me={view} />}
          </>
        )}
        {tab === 'record' && <Record me={me} preset={preset} onSaved={() => { setRefresh((r) => r + 1); setPreset(null); setTab('library'); }} />}
        {tab === 'library' && <Library me={me} refreshKey={refresh} onCompare={(v) => { setSeed(v); setTab('compare'); }} />}
        {tab === 'compare' && <Compare me={me} seed={seed} />}
        {tab === 'knowledge' && <Knowledge me={me} />}
      </main>
      <nav className="fixed bottom-0 inset-x-0 z-10 bg-black/90 backdrop-blur border-t border-zinc-900 pb-[env(safe-area-inset-bottom)]">
        <div className="max-w-xl mx-auto grid" style={{ gridTemplateColumns: `repeat(${tabs.length}, 1fr)` }}>
          {tabs.map((t) => (
            <button key={t.id} type="button" onClick={() => setTab(t.id)}
              className={`h-16 flex flex-col items-center justify-center gap-0.5 text-[10.5px] font-semibold ${tab === t.id ? 'text-sky-300' : 'text-zinc-500'}`}>
              <span className={`text-lg leading-none ${t.id === 'record' ? 'text-red-500' : ''}`}>{t.icon}</span>
              {t.label}
            </button>
          ))}
        </div>
      </nav>
    </Shell>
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
