// The PROVEN panel inside the Telemetry sidebar: its own header and body,
// stacked above SprintLab's telemetry (which is left unchanged).
import { useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { ProvenFlowPanel } from './ProvenFlowPanel';
import { useFlowFromStore } from './flowStore';

export function ProvenSection() {
  const flow = useFlowFromStore();
  const [open, setOpen] = useState(true);
  return (
    <div className={`flex flex-col shrink-0 ${open ? 'max-h-[62%]' : ''} border-x border-b border-zinc-400 dark:border-zinc-600 bg-white dark:bg-zinc-950`}>
      <button
        onClick={() => setOpen((v) => !v)}
        className="h-5 shrink-0 flex items-center px-3 gap-2 border-b border-zinc-200 dark:border-zinc-800 cursor-pointer"
      >
        <div className="w-1.5 h-1.5 rounded-full bg-sky-500" />
        <span className="text-[11px] uppercase tracking-[0.2em] text-sky-600 dark:text-sky-300 font-sans whitespace-nowrap">
          PROVEN · Assessment Flow
        </span>
        <span className="ml-auto text-zinc-400">{open ? <ChevronUp size={11} /> : <ChevronDown size={11} />}</span>
      </button>
      {open && (
        <div className="min-h-0 overflow-y-auto overscroll-contain scrollbar-thin">
          <ProvenFlowPanel flow={flow} />
        </div>
      )}
    </div>
  );
}
