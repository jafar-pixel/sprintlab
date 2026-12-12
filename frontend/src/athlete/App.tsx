import { useEffect, useState } from 'react';
import { Workspace } from './Workspace';
import { ProvenLockup } from '../proven/brand/ProvenLogo';
import { signIn, useMe } from './api';
import type { Me } from './api';
import { flushClips } from './trainingData';
import { Btn, Card, Label } from './ui';

export default function App() {
  const { ready, me, error } = useMe();
  if (!ready) return <Shell><div className="p-6 text-sm text-[#8A9AB5]">Loading…</div></Shell>;
  if (!me) return <div className="min-h-dvh bg-[#070E1A] text-zinc-100 flex flex-col"><SignIn error={error} /></div>;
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


function Main({ me }: { me: Me }) {
  // Clips that couldn't upload during a session go up now.
  useEffect(() => { void flushClips(me); }, [me]);
  return <Workspace me={me} />;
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
    <div className="flex-1 flex flex-col lg:flex-row lg:items-stretch">
      <div className="relative lg:flex-1 lg:min-h-dvh bg-[#070E1A]">
        <img src="/brand/movement-intelligence.webp" alt="PROVEN Movement Intelligence: augmented sports analysis" className="w-full h-full object-contain lg:absolute lg:inset-0" />
      </div>
      <div className="grid place-items-center p-5 lg:w-[440px] lg:shrink-0 bg-[#070E1A]">
      <Card className="w-full max-w-sm flex flex-col gap-3 p-5">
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
    </div>
  );
}
