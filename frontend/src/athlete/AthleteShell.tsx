// The Athlete App: one menu (Today · Develop · Train · Lab · My clips · Progress), the record
// button on every screen, settings under the avatar. Phones get a bottom bar; bigger screens a
// sidebar. Sensors run in the background; the coach's tools stay in the Coaches App.
import { lazy, Suspense, useState } from 'react';
import { BarChart3, CalendarDays, Dumbbell, MessageCircle, PersonStanding, TrendingUp, Video as VideoIcon, X } from 'lucide-react';
import { ProvenLockup } from '../proven/brand/ProvenLogo';
import { MapAthlete } from '../proven/testMaps';
import { signOut } from './api';
import type { Me } from './api';
import { Ask } from './Ask';
import { MyClips } from './MyClips';
import { Path } from './Path';
import { Record } from './Record';
import { ProgressTab } from './WorkspaceTabs';
const MyWeek = lazy(() => import('./train/MyWeek').then((m) => ({ default: m.MyWeek })));
const ExerciseLab = lazy(() => import('./lab/ExerciseLab').then((m) => ({ default: m.ExerciseLab })));
const LabView = lazy(() => import('./LabView'));

declare const __BUILD__: string;
const BUILD = typeof __BUILD__ === 'string' ? __BUILD__ : 'dev';

export type ATab = 'today' | 'develop' | 'train' | 'lab' | 'clips' | 'progress';
export const ATHLETE_TABS: { id: ATab; label: string; short: string; icon: React.ReactNode }[] = [
  { id: 'today', label: 'Today', short: 'Today', icon: <CalendarDays className="w-[22px] h-[22px]" /> },
  { id: 'develop', label: 'Develop', short: 'Develop', icon: <TrendingUp className="w-[22px] h-[22px]" /> },
  { id: 'train', label: 'Train', short: 'Train', icon: <Dumbbell className="w-[22px] h-[22px]" /> },
  { id: 'lab', label: 'Exercise Lab', short: 'Lab', icon: <PersonStanding className="w-[22px] h-[22px]" /> },
  { id: 'clips', label: 'My clips', short: 'My clips', icon: <VideoIcon className="w-[22px] h-[22px]" /> },
  { id: 'progress', label: 'Progress', short: 'Progress', icon: <BarChart3 className="w-[22px] h-[22px]" /> },
];
const LOAD = <div className="text-[13px] text-[#8ea3cf]">Loading…</div>;
const initials = (s: string) => s.split(' ').map((x) => x[0]).join('').slice(0, 2).toUpperCase();

export function AthleteShell({ me }: { me: Me }) {
  const athlete = me.athlete!;
  const [tab, setTab] = useState<ATab>('today');
  const [settings, setSettings] = useState(false);
  const [rec, setRec] = useState(false);
  const [ask, setAsk] = useState(false);
  const [assess, setAssess] = useState<{ plan?: string[] } | null>(null);
  const [clipsKey, setClipsKey] = useState(0);
  const go = (t: ATab) => { setTab(t); setSettings(false); window.scrollTo({ top: 0 }); };

  const body = settings ? (
    <div className="max-w-xl flex flex-col gap-3">
      <div className="rounded-2xl border border-[#2D7BFF]/30 bg-[#0a1534] p-4 flex items-center gap-3">
        <div className="w-12 h-12 rounded-full bg-[#13214a] grid place-items-center font-bold">{initials(me.name)}</div>
        <div className="flex-1"><div className="font-bold">{me.name}</div><div className="text-[12px] text-[#9db0d8]">Athlete</div></div>
        <button type="button" onClick={() => void signOut()} className="h-10 px-4 rounded-xl border border-[#2D7BFF]/50 text-sm">Sign out</button>
      </div>
      <div className="text-[11px] text-[#5F7396]">PROVEN · build {BUILD}</div>
    </div>
  ) : (
    <>
      {tab === 'today' && (
        <div className="flex flex-col gap-3">
          <button type="button" onClick={() => setAsk(true)} className="self-start h-9 px-3 rounded-full border border-[#2D7BFF]/50 text-[13px] font-semibold flex items-center gap-1.5"><MessageCircle className="w-4 h-4" />Ask Coach</button>
          <Suspense fallback={LOAD}><MyWeek me={me} athlete={athlete} isCoach={false} startToday /></Suspense>
        </div>
      )}
      {tab === 'develop' && <div className="max-w-3xl"><Path me={me} /></div>}
      {tab === 'train' && <Suspense fallback={LOAD}><MyWeek me={me} athlete={athlete} isCoach={false} /></Suspense>}
      {tab === 'lab' && <Suspense fallback={LOAD}><ExerciseLab me={me} athlete={athlete} isCoach={false} /></Suspense>}
      {tab === 'clips' && <MyClips me={me} refreshKey={clipsKey} />}
      {tab === 'progress' && <ProgressTab view={me} athlete={athlete} isCoach={false} onAssess={(plan) => setAssess({ plan })} />}
    </>
  );

  return (
    <MapAthlete.Provider value={athlete.id}>
      <div className="min-h-dvh bg-[#040a18] text-zinc-100 bg-[radial-gradient(120%_80%_at_100%_0%,#0c1f3f_0%,transparent_55%)]">
        <header className="sticky top-0 z-20 flex items-center gap-3 px-4 md:px-6 h-14 md:h-16 bg-[#040a18]/95 backdrop-blur border-b border-[#2D7BFF]/25">
          <ProvenLockup height={30} />
          <button type="button" onClick={() => setSettings((x) => !x)} aria-label="Profile and settings" title={`${me.name} · build ${BUILD}`}
            className="ml-auto w-10 h-10 rounded-full bg-[#13214a] border border-[#2D7BFF]/40 grid place-items-center text-[14px] font-bold">{initials(me.name)}</button>
        </header>
        <div className="md:flex">
          <aside className="hidden md:flex flex-col w-[230px] shrink-0 h-[calc(100dvh-64px)] sticky top-16 border-r border-[#2D7BFF]/20 bg-[#050d1f]/80 p-3 gap-1">
            {ATHLETE_TABS.map((t) => (
              <button key={t.id} type="button" onClick={() => go(t.id)} aria-current={!settings && tab === t.id ? 'page' : undefined}
                className={`h-12 px-4 rounded-xl flex items-center gap-3 text-[16px] font-medium text-left ${!settings && tab === t.id ? 'bg-gradient-to-r from-[#FF7A1F] to-[#FF4D00] text-white shadow-[0_0_18px_#FF7A1A33]' : 'text-[#D6DEEB] hover:bg-[#0a1534]'}`}>
                {t.icon}{t.label}
              </button>
            ))}
            <button type="button" onClick={() => setRec(true)} className="mt-auto h-12 rounded-xl bg-[radial-gradient(circle_at_30%_20%,#ff8f4a,#FF4D00)] text-white font-extrabold flex items-center justify-center gap-2"><span className="w-3.5 h-3.5 rounded-full bg-white" />Record</button>
          </aside>
          <main className="flex-1 min-w-0 px-3 md:px-6 pt-3 md:pt-5 pb-32 md:pb-10">{body}</main>
        </div>

        <button type="button" onClick={() => setRec(true)} aria-label="Record a clip"
          className="md:hidden fixed right-4 bottom-[88px] z-20 w-[60px] h-[60px] rounded-full bg-[radial-gradient(circle_at_35%_30%,#ff8f4a,#FF4D00)] shadow-[0_0_0_4px_rgba(255,77,0,.25),0_8px_24px_rgba(255,77,0,.45)] grid place-items-center">
          <span className="w-[22px] h-[22px] rounded-full bg-white" />
        </button>
        <nav aria-label="Athlete App" className="md:hidden fixed bottom-0 inset-x-0 z-10 bg-[#040916]/97 backdrop-blur border-t border-[#2D7BFF]/35 pb-[env(safe-area-inset-bottom)]">
          <div className="grid grid-cols-6">
            {ATHLETE_TABS.map((t) => (
              <button key={t.id} type="button" onClick={() => go(t.id)} aria-current={!settings && tab === t.id ? 'page' : undefined}
                className={`h-[68px] flex flex-col items-center justify-center gap-1 text-[10.5px] ${!settings && tab === t.id ? 'text-[#FF7A1F] font-bold' : 'text-[#8ea3cf] font-semibold'}`}>
                {t.icon}{t.short}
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
            <div className="max-w-xl mx-auto p-3"><Record me={me} onSaved={() => { setRec(false); setClipsKey((k) => k + 1); go('clips'); }} /></div>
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
