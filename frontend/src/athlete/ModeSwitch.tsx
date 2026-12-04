/** Studio ↔ PROVEN Lab (the SprintLab workspace) for the same clip. */
export function ModeSwitch({ lab, onLab, onStudio }: { lab: boolean; onLab: () => void; onStudio: () => void }) {
  return (
    <div className="flex rounded-lg border border-zinc-700 overflow-hidden shrink-0">
      <button type="button" onClick={onStudio} className={`h-8 px-3 text-xs font-bold ${!lab ? 'bg-proven text-white' : 'text-zinc-400 hover:bg-zinc-900'}`}>Studio</button>
      <button type="button" onClick={onLab} className={`h-8 px-3 text-xs font-bold ${lab ? 'bg-proven text-white' : 'text-zinc-400 hover:bg-zinc-900'}`}>⌖ PROVEN Lab</button>
    </div>
  );
}
