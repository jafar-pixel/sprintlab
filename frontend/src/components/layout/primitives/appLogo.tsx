import { ProvenMonogram, ProvenWordmark } from '@/proven/brand/ProvenLogo';
import {
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
} from '@/components/ui/hover-card';

export function AppLogo() {
  return (
    <HoverCard openDelay={100} closeDelay={200}>
      <HoverCardTrigger asChild>
        <button className="flex items-center gap-2 cursor-pointer group">
          <ProvenMonogram size={22} />
          <ProvenWordmark height={14} color="#ffffff" />
          <span className="font-label text-[9px] uppercase tracking-[0.22em] text-proven">
            Assessment
          </span>
        </button>
      </HoverCardTrigger>
      <HoverCardContent className="ml-1.5 text-xs text-zinc-700 dark:text-zinc-300 dark:bg-zinc-950 font-sans">
        PROVEN · JL Speed Benchmark Method. Engines: SprintLab by @mach_1_ne, Sports2D, Kinemotion.
      </HoverCardContent>
    </HoverCard>
  );
}
