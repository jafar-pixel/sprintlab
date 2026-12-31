// The drill's demo GIF and setup strip, for the session player and other compact places.
import { useEffect, useState } from 'react';
import { demosFor, guideByName } from './labData';
import { DemoImg } from './DemoImg';
import { SetupStrip } from './Setup';
import { useGuides } from './useGuides';

export function ExerciseDemo({ name, dose }: { name: string; dose?: string | null }) {
  const g = guideByName(useGuides(), name);
  const { list, pick } = g ? demosFor(g, dose) : { list: [], pick: 0 };
  const [i, setI] = useState(pick);
  useEffect(() => setI(pick), [g?.id, pick]);
  if (!g) return null;
  const d = list[Math.min(i, list.length - 1)];
  return (
    <div className="flex flex-col gap-2">
      {d && (
        <div className="relative rounded-xl overflow-hidden bg-[#02060f] border border-[#2D7BFF]/30 grid place-items-center" style={{ maxHeight: 260 }}>
          <DemoImg src={d.src} alt={`${g.name} demo${d.label ? ` · ${d.label}` : ''}`} className="max-h-[260px] max-w-full object-contain" />
          {list.length > 1 && (
            <div className="absolute right-2 top-2 flex gap-1" role="tablist" aria-label="Demo">
              {list.map((x, k) => (
                <button key={x.src} type="button" role="tab" aria-selected={k === i} onClick={() => setI(k)}
                  className={`rounded-full px-2.5 py-0.5 text-[12px] font-bold border ${k === i ? 'border-[#00E5FF] bg-[#00E5FF]/25 text-white' : 'border-white/40 bg-black/60 text-[#c9d6e8]'}`}>{x.label}</button>
              ))}
            </div>
          )}
        </div>
      )}
      <SetupStrip id={g.id} dose={dose ?? null} />
    </div>
  );
}
