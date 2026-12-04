// PROVEN Lab inside the app: the full SprintLab workspace (view modes, skeleton/body/neon,
// analytics, timeline tracks, calibration, contacts, CoM, sprint timing, trim & crop)
// opened on one PROVEN clip. Loaded on demand so the phone app stays light.

import { useEffect } from 'react';
import { TooltipProvider } from '../components/ui/tooltip';
import { Dashboard } from '../components/layout/Dashboard';

export default function LabView({ videoId, title, heightM, onClose }: { videoId: string; title: string; heightM?: number | null; onClose: () => void }) {
  // SprintLab styles use the `dark` theme class on <body>.
  useEffect(() => {
    const had = document.body.classList.contains('dark');
    document.body.classList.add('dark');
    return () => { if (!had) document.body.classList.remove('dark'); };
  }, []);
  return (
    <div className="fixed inset-0 z-40 flex flex-col bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100">
      <div className="h-10 shrink-0 flex items-center gap-3 px-3 border-b border-zinc-800 bg-black">
        <button type="button" onClick={onClose} className="text-sm text-sky-300 font-semibold">‹ Back to Studio</button>
        <span className="text-xs text-zinc-400 truncate">PROVEN Lab · {title}</span>
      </div>
      <div className="flex-1 min-h-0">
        <TooltipProvider>
          <Dashboard initialClip={{ videoId, title, heightM }} hideAssessment />
        </TooltipProvider>
      </div>
    </div>
  );
}
