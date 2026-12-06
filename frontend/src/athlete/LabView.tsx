// PROVEN Lab inside the app: the full SprintLab workspace (view modes, skeleton/body/neon,
// analytics, timeline tracks, calibration, contacts, CoM, sprint timing, trim & crop)
// opened on one PROVEN clip, or as the Assessment. Loaded on demand so the phone app stays light.

import { useEffect, useState } from 'react';
import { TooltipProvider } from '../components/ui/tooltip';
import { Dashboard } from '../components/layout/Dashboard';
import { hasOpenSession, session } from '../proven/session';
import { ModeSwitch } from './ModeSwitch';
import { heightFor } from './studio';
import { GuidedRun } from '../proven/run/GuidedRun';

export interface AssessStart { athleteId: string | null; athlete: string; plan?: string[] }
const ftIn = (m: number) => { const i = Math.round(m / 0.0254); return `${Math.floor(i / 12)}'${i % 12}"`; };

export default function LabView({ videoId, title, heightM, onClose, onStudio, start }: { videoId?: string; title: string; heightM?: number | null; onClose: () => void; onStudio?: () => void; start?: AssessStart | null }) {
  // SprintLab styles use the `dark` theme class on <body>.
  useEffect(() => {
    const had = document.body.classList.contains('dark');
    document.body.classList.add('dark');
    return () => { if (!had) document.body.classList.remove('dark'); };
  }, []);

  // Assessment: a fresh one for the athlete you came from, unless there's one to resume.
  const [ask, setAsk] = useState<boolean>(() => {
    if (videoId && start?.plan?.length === 1 && start.plan[0] === 'body') { session.startFor({ athleteId: start.athleteId, athlete: start.athlete, plan: ['body'] }); return false; }
    if (videoId) return false;
    const cur = session.get();
    if (!hasOpenSession(cur)) return false;
    if (start && cur.athleteId === start.athleteId && !start.plan) return false; // same athlete, carry on
    return true;
  });
  const startNew = async () => {
    setAsk(false);
    if (!start) { session.reset(); return; }
    const h = start.athleteId ? await heightFor(start.athleteId).catch(() => null) : null;
    session.startFor({ athleteId: start.athleteId, athlete: start.athlete, heightText: h ? ftIn(h) : '', plan: start.plan });
  };
  useEffect(() => {
    if (videoId || ask) return;
    const cur = session.get();
    if (start && !(cur.athleteId === start.athleteId && hasOpenSession(cur) && !start.plan)) void startNew();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Session closed: back to the athlete's file, where findings are reviewed and the plan is built.
  useEffect(() => {
    const go = () => onClose();
    window.addEventListener('proven:review-findings', go);
    return () => window.removeEventListener('proven:review-findings', go);
  }, [onClose]);
  const [guided, setGuided] = useState(true);
  const cur = session.get();
  const done = Object.keys(cur.results).length;

  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100">
      <div className="h-12 shrink-0 flex items-center gap-3 px-3 border-b border-zinc-800 bg-black">
        <button type="button" onClick={onClose} className="text-sm text-[#FF9A4A] font-semibold">‹ Back</button>
        <span className="flex-1 text-xs text-zinc-400 truncate text-center">{title}</span>
        {onStudio && <ModeSwitch lab onLab={() => undefined} onStudio={onStudio} />}
      </div>
      <div className="flex-1 min-h-0 relative">
        <TooltipProvider>
          <Dashboard initialClip={videoId ? { videoId, title, heightM } : undefined} />
        </TooltipProvider>
        {/* The assessment is administered step by step; the workspace is the engine behind it. */}
        {!videoId && !ask && guided && <GuidedRun onWorkspace={() => setGuided(false)} onExit={onClose} />}
        {!videoId && !ask && !guided && (
          <button type="button" onClick={() => setGuided(true)} className="absolute right-3 bottom-24 z-50 h-12 px-5 rounded-full bg-[#FF7A1A] text-black text-[15px] font-black shadow-lg">Back to the guided assessment</button>
        )}
        {ask && (
          <div className="absolute inset-0 z-50 grid place-items-center bg-black/70 backdrop-blur-sm p-4">
            <div className="w-full max-w-md rounded-xl border border-[#1C2A42] bg-[#0D1728] p-5 flex flex-col gap-3">
              <div className="text-[18px] font-black text-white">An assessment is still open</div>
              <div className="text-[13px] text-[#B8C4D8]">
                {cur.athlete.trim() || 'Unnamed athlete'} · {done} of {cur.plan.length} tests done · started {new Date(cur.startedAt).toLocaleDateString()}
              </div>
              <button type="button" onClick={() => setAsk(false)} className="h-11 rounded-lg border border-[#2A3A56] bg-[#111E33] text-white text-[14px] font-bold">Resume {cur.athlete.trim() || 'it'}</button>
              <button type="button" onClick={() => { if (!done || confirm(`Start a new assessment? ${cur.athlete || 'The open one'}'s unsaved results stay only if you saved or downloaded them.`)) void startNew(); }}
                className="h-11 rounded-lg bg-[#FF7A1A] text-black text-[14px] font-black">
                {start ? `Start new${start.plan?.length === 1 && start.plan[0] === 'body' ? ' Body Check' : ''} for ${start.athlete}` : 'Start a new assessment'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
