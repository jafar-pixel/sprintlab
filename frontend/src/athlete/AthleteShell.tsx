// The Athlete App: Training · Progress · Profile. The program the coach (or the AI, with the
// coach's OK) built is the whole app: today's workout, the calendar, every set logged, progress.
// Record and messaging Coach are on every screen. Sensors run in the background; the coach's
// tools stay in the Coaches App.
import { lazy, Suspense, useState } from 'react';
import { BarChart3, Dumbbell, MessageCircle, UserRound, X } from 'lucide-react';
import { ProvenLockup } from '../proven/brand/ProvenLogo';
import { MapAthlete } from '../proven/testMaps';
import { signOut } from './api';
import type { Me } from './api';
import { Ask } from './Ask';
import { MyClips } from './MyClips';
import { Record } from './Record';
import { AthleteToday } from './workout/AthleteToday';
import { AthleteProgress } from './workout/AthleteProgress';
import { QuestionnaireCard } from './Questionnaire';
const LabView = lazy(() => import('./LabView'));

declare const __BUILD__: string;
const BUILD = typeof __BUILD__ === 'string' ? __BUILD__ : 'dev';

export type ATab = 'training' | 'progress' | 'profile';
export const ATHLETE_TABS: { id: ATab; label: string; icon: React.ReactNode }[] = [
  { id: 'training', label: 'Training', icon: <Dumbbell className="w-[24px] h-[24px]" /> },
  { id: 'progress', label: 'Progress', icon: <BarChart3 className="w-[24px] h-[24px]" /> },
  { id: 'profile', label: 'Profile', icon: <UserRound className="w-[24px] h-[24px]" /> },
];
const initials = (s: string) => s.split(' ').map((x) => x[0]).join('').slice(0, 2).toUpperCase();
const LBL = 'font-label text-[10px] tracking-[.08em] text-[#8ea3cf] uppercase';

export function AthleteShell({ me }: { me: Me }) {
  const athlete = me.athlete!;
  const [tab, setTab] = useState<ATab>('training');
  const [rec, setRec] = useState<false | true | { key: string; name: string }>(false);
  const [ask, setAsk] = useState(false);
  const [assess, setAssess] = useState<{ plan?: string[] } | null>(null);
  const [clipsKey, setClipsKey] = useState(0);
  const go = (t: ATab) => { setTab(t); window.scrollTo({ top: 0 }); };

  const body = (
    <>
      {tab === 'training' && <><QuestionnaireCard me={me} athlete={athlete} refreshKey={clipsKey} onFilm={(t) => setRec(t)} promptOnly /><AthleteToday me={me} athlete={athlete} /></>}
      {tab === 'progress' && <AthleteProgress me={me} athlete={athlete} onAssess={(plan) => setAssess({ plan })} />}
      {tab === 'profile' && (
        <div className="mx-auto w-full max-w-[640px] flex flex-col gap-4">
          <div className="rounded-2xl border border-[#2D7BFF]/30 bg-[#0a1534] p-4 flex items-center gap-3">
            <div className="w-12 h-12 rounded-full bg-[#13214a] grid place-items-center font-bold">{initials(me.name)}</div>
            <div className="flex-1"><div className="font-bold">{me.name}</div><div className="text-[12px] text-[#9db0d8]">Athlete</div></div>
            <button type="button" onClick={() => void signOut()} className="h-10 px-4 rounded-xl border border-[#2D7BFF]/50 text-sm">Sign out</button>
          </div>
          <QuestionnaireCard me={me} athlete={athlete} refreshKey={clipsKey} onFilm={(t) => setRec(t)} />
          <div className={LBL}>My clips</div>
          <MyClips me={me} refreshKey={clipsKey} />
          <div className="text-[11px] text-[#5F7396]">PROVEN · build {BUILD}</div>
        </div>
      )}
    </>
  );

  return (
    <MapAthlete.Provider value={athlete.id}>
      <div className="min-h-dvh bg-[#040a18] text-zinc-100 bg-[radial-gradient(120%_80%_at_100%_0%,#0c1f3f_0%,transparent_55%)]">
        <header className="sticky top-0 z-20 flex items-center gap-2.5 px-4 md:px-6 h-14 md:h-16 bg-[#040a18]/95 backdrop-blur border-b border-[#2D7BFF]/25">
          <ProvenLockup height={28} />
          <span className="flex-1" />
          <button type="button" onClick={() => setRec(true)} aria-label="Record a clip" className="w-10 h-10 rounded-full bg-[#FF4D00] shadow-[0_0_0_3px_rgba(255,77,0,.25)] grid place-items-center"><span className="w-3.5 h-3.5 rounded-full bg-white" /></button>
          <button type="button" onClick={() => setAsk(true)} aria-label="Message Coach" className="w-10 h-10 rounded-full bg-[#0f1d44] border border-[#2D7BFF]/40 grid place-items-center"><MessageCircle className="w-[18px] h-[18px] text-[#cfe0ff]" /></button>
          <button type="button" onClick={() => go('profile')} aria-label="Profile" title={`${me.name} · build ${BUILD}`}
            className="hidden md:grid w-10 h-10 rounded-full bg-[#13214a] border border-[#2D7BFF]/40 place-items-center text-[14px] font-bold">{initials(me.name)}</button>
        </header>
        <div className="md:flex">
          <aside className="hidden md:flex flex-col w-[230px] shrink-0 h-[calc(100dvh-64px)] sticky top-16 border-r border-[#2D7BFF]/20 bg-[#050d1f]/80 p-3 gap-1">
            {ATHLETE_TABS.map((t) => (
              <button key={t.id} type="button" onClick={() => go(t.id)} aria-current={tab === t.id ? 'page' : undefined}
                className={`h-12 px-4 rounded-xl flex items-center gap-3 text-[16px] font-medium text-left ${tab === t.id ? 'bg-gradient-to-r from-[#FF7A1F] to-[#FF4D00] text-white shadow-[0_0_18px_#FF7A1A33]' : 'text-[#D6DEEB] hover:bg-[#0a1534]'}`}>
                {t.icon}{t.label}
              </button>
            ))}
            <button type="button" onClick={() => setRec(true)} className="mt-auto h-12 rounded-xl bg-[radial-gradient(circle_at_30%_20%,#ff8f4a,#FF4D00)] text-white font-extrabold flex items-center justify-center gap-2"><span className="w-3.5 h-3.5 rounded-full bg-white" />Record</button>
          </aside>
          <main className="flex-1 min-w-0 px-3 md:px-6 pt-3 md:pt-5 pb-32 md:pb-10">{body}</main>
        </div>

        <nav aria-label="Athlete App" className="md:hidden fixed bottom-0 inset-x-0 z-10 bg-[#040916]/97 backdrop-blur border-t border-[#2D7BFF]/35 pb-[env(safe-area-inset-bottom)]">
          <div className="grid grid-cols-3">
            {ATHLETE_TABS.map((t) => (
              <button key={t.id} type="button" onClick={() => go(t.id)} aria-current={tab === t.id ? 'page' : undefined}
                className={`h-[68px] flex flex-col items-center justify-center gap-1 text-[11px] ${tab === t.id ? 'text-[#FF7A1F] font-bold' : 'text-[#8ea3cf] font-semibold'}`}>
                {t.icon}{t.label}
              </button>
            ))}
          </div>
        </nav>

        {rec && (
          <div className="fixed inset-0 z-40 bg-[#040a18] overflow-y-auto">
            <div className="sticky top-0 z-10 flex items-center gap-3 px-4 h-14 bg-[#040a18]/95 border-b border-[#2D7BFF]/25">
              <button type="button" onClick={() => setRec(false)} aria-label="Close" className="w-9 h-9 rounded-full border border-[#2D7BFF]/50 grid place-items-center"><X className="w-5 h-5" /></button>
              <div><div className="font-label text-[10px] tracking-[.12em] text-[#9db0d8] uppercase">Record</div><div className="font-metric text-[17px] font-extrabold text-white -mt-0.5">Film a drill, test or practice</div></div>
            </div>
            <div className="max-w-xl mx-auto p-3"><Record me={me} preset={typeof rec === 'object' ? rec : null} onSaved={() => { setRec(false); setClipsKey((k) => k + 1); go('profile'); }} /></div>
          </div>
        )}
        {ask && (
          <div className="fixed inset-0 z-40 bg-[#040a18] overflow-y-auto">
            <div className="sticky top-0 z-10 flex items-center gap-3 px-4 h-14 bg-[#040a18]/95 border-b border-[#2D7BFF]/25">
              <button type="button" onClick={() => setAsk(false)} aria-label="Close" className="w-9 h-9 rounded-full border border-[#2D7BFF]/50 grid place-items-center"><X className="w-5 h-5" /></button>
              <div className="font-metric text-[17px] font-extrabold text-white">Ask Coach</div>
            </div>
            <div className="max-w-3xl mx-auto p-3"><Ask me={me} docked /></div>
          </div>
        )}
        {assess && (
          <Suspense fallback={<div className="fixed inset-0 z-40 grid place-items-center bg-[#040a18] text-sm text-[#8ea3cf]">Opening Assessment…</div>}>
            <LabView title="Assessment" onClose={() => setAssess(null)} start={{ athleteId: athlete.id, athlete: me.name, plan: assess.plan }} />
          </Suspense>
        )}
      </div>
    </MapAthlete.Provider>
  );
}
