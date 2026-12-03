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
          <span className="font-display font-semibold text-[15px] tracking-[0.28em] text-zinc-900 dark:text-white">
            PROVEN
          </span>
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
