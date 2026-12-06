// The PROVEN Assessment panel inside the Telemetry sidebar, stacked above
// SprintLab's telemetry (which is left unchanged).
import { useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { AssessmentPanel } from './AssessmentPanel';
import { useFlowFromStore } from './flowStore';

export function ProvenSection({ full = false }: { full?: boolean }) {
  const flow = useFlowFromStore();
  const [open, setOpen] = useState(true);
  return (
    <div className={`flex flex-col ${open ? (full ? 'flex-1 min-h-0' : 'shrink-0 max-h-[78%]') : 'shrink-0'} border-x border-b border-zinc-400 dark:border-zinc-800 bg-zinc-950`}>
      <button
        onClick={() => setOpen((v) => !v)}
        className="h-7 shrink-0 flex items-center px-3 gap-2 border-b border-zinc-800 cursor-pointer"
      >
        <div className="w-1.5 h-1.5 rounded-full bg-proven-cyan" />
        <span className="font-label text-[10px] uppercase tracking-[0.22em] text-zinc-100 whitespace-nowrap">
          PROVEN <span className="text-proven">Assessment</span>
        </span>
        <span className="ml-auto text-zinc-500">{open ? <ChevronUp size={12} /> : <ChevronDown size={12} />}</span>
      </button>
      {open && (
        <div className="min-h-0 overflow-y-auto overscroll-contain scrollbar-thin">
          <AssessmentPanel flow={flow} />
        </div>
      )}
    </div>
  );
}
