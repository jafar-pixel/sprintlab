import { useState, useEffect } from 'react';
import { ChevronLeft, HelpCircle, Search } from 'lucide-react';
import { ThemeToggle } from './primitives/themeToggle';
import { AppLogo } from './primitives/appLogo';
import { HelpModal } from './HelpModal';
import { isHelpDismissed, dismissHelp, undismissHelp } from './helpModalStore';
import { useSession } from '../../proven/session';

const STAGE_NAME = { checkin: 'Check-in', screening: 'Screening', testing: 'Testing', review: 'Review', report: 'Report' } as const;

// Opened on its own address (/assessment/), the Assessment gets a way back to the Coaches App.
// Inside the Coaches App it already has its own ‹ Back bar, so the link is not shown twice.
const STANDALONE = typeof window !== 'undefined' && window.location.pathname.startsWith('/assessment');

const Header = () => {
  const sess = useSession();
  const [helpOpen, setHelpOpen] = useState(false);
  // showOnStartup = true means the modal WILL appear next time (i.e. not dismissed)
  const [showOnStartup, setShowOnStartup] = useState(!isHelpDismissed());
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    if (!window.electronAPI) return;
    window.electronAPI.onFullscreenChange(setIsFullscreen);
  }, []);

  // PROVEN: SprintLab's getting-started modal does not open by itself on the
  // kiosk; the Assessment panel is the guide. It is still under the ? button.

  const handleToggleShowOnStartup = (checked: boolean) => {
    setShowOnStartup(checked);
    if (checked) undismissHelp();
    else dismissHelp();
  };

  const handleClose = () => {
    setHelpOpen(false);
  };

  return (
    <header className="relative h-11 w-full flex justify-items-start items-center px-3 border border-zinc-400 dark:border-zinc-800 bg-white dark:bg-[linear-gradient(90deg,#071733_0%,#000_45%,#000_100%)]">
      <div className="absolute inset-x-0 bottom-0 h-[2px] bg-gradient-to-r from-proven via-proven-cyan to-proven-orange" />
      {STANDALONE && (
        <a
          href="/"
          className="mr-3 flex items-center gap-1 h-8 pl-1.5 pr-3 rounded-md border border-zinc-700 text-[13px] font-semibold text-zinc-200 hover:border-proven hover:text-white transition-colors"
          title="Back to the Coaches App"
        >
          <ChevronLeft size={16} /> Coaches App
        </a>
      )}
      <AppLogo />
      {sess.athlete.trim() && sess.stage !== 'checkin' && (
        <div className="ml-6 flex items-center gap-2 text-xs">
          <span className="font-display text-zinc-100">{sess.athlete}</span>
          <span className="font-label text-[9px] uppercase tracking-[0.2em] text-zinc-500">{STAGE_NAME[sess.stage]}</span>
          <span className="font-metric text-[10px] text-proven-cyan">
            {sess.plan.filter((id) => sess.results[id]).length}/{sess.plan.length}
          </span>
        </div>
      )}
      <div className="ml-auto flex items-center gap-3">
        {/* Command palette trigger */}
        <button
          onClick={() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true }))}
          className="flex items-center gap-1.5 text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-300 transition-colors cursor-pointer"
          title="Command palette"
        >
          <Search size={13} />
          <kbd className="text-[10px] font-mono px-1.5 py-0.5 rounded border border-zinc-300 dark:border-zinc-600 bg-zinc-100 dark:bg-zinc-800 text-zinc-400 dark:text-zinc-500 leading-none">
            Ctrl+K
          </kbd>
        </button>

        {isFullscreen && window.electronAPI && (
          <button
            onClick={() => window.electronAPI!.exitFullscreen()}
            className="text-xs font-mono px-2 py-0.5 rounded border border-zinc-600 text-zinc-400 hover:text-zinc-200 hover:border-zinc-400 transition-colors cursor-pointer"
          >
            Exit Fullscreen · F11
          </button>
        )}
        <button
          onClick={() => setHelpOpen(true)}
          title="Help & getting started"
          className="text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 transition-colors cursor-pointer"
        >
          <HelpCircle size={15} />
        </button>
        <ThemeToggle />
      </div>

      <HelpModal
        isOpen={helpOpen}
        onClose={handleClose}
        showOnStartup={showOnStartup}
        onToggleShowOnStartup={handleToggleShowOnStartup}
      />
    </header>
  );
};

export { Header };
