import { useState, useRef, useCallback, useEffect } from 'react';
import { PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { Viewport } from '../dashboard/viewport/Viewport';
import { Telemetry } from '../dashboard/telemetry/Telemetry';
import { ProvenSection } from '../../proven/ProvenSection';
import { StatusProvider } from '../dashboard/viewport/StatusBar/StatusContext';
import { VideoProvider, useVideoContext } from '../dashboard/VideoContext';
import { PoseProvider, usePose } from '../dashboard/PoseContext';
import { useSession } from '../../proven/session';
import { UIProvider } from '../dashboard/UIContext';
import { CommandProvider, useCommands } from '../dashboard/CommandContext';
import { CommandPalette } from '../dashboard/CommandPalette';
import { useKeyboardShortcuts } from '../../hooks/useKeyboardShortcuts';
import { StatusBar } from '../dashboard/viewport/StatusBar/StatusBar';
import { useNarrow } from '../../hooks/useNarrow';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';

const TELEMETRY_MIN = 350; // px
const TELEMETRY_MAX = 480; // px
const TELEMETRY_DEFAULT = 380; // px
const COLLAPSED_WIDTH = 20; // px — slim strip

import type { InitialClip } from '../dashboard/viewport/Viewport';

/** The SprintLab workspace. Embedded in the PROVEN app with a clip and without the assessment panel. */
export const Dashboard = ({ initialClip, hideAssessment = false }: { initialClip?: InitialClip; hideAssessment?: boolean } = {}) => {
  return (
    <UIProvider>
    <VideoProvider>
      <PoseProvider>
        <CommandProvider>
          <StatusProvider>
            <TooltipProvider delayDuration={400}>
              <DashboardInner initialClip={initialClip} hideAssessment={hideAssessment} />
            </TooltipProvider>
          </StatusProvider>
        </CommandProvider>
      </PoseProvider>
    </VideoProvider>
    </UIProvider>
  );
};

// Inner component — needs to be inside all providers so hooks work
const DashboardInner = ({ initialClip, hideAssessment }: { initialClip?: InitialClip; hideAssessment?: boolean }) => {
  const [telemetryOpen, setTelemetryOpen] = useState(true); // PROVEN: open by default (holds the Flow)
  // Until there are sprint metrics, the Assessment gets the whole column (no empty telemetry box).
  const { status: poseStatus } = usePose();
  const { metrics } = useVideoContext();
  const sess = useSession();
  const bodyTest = sess.stage === 'testing' && sess.plan[sess.current] === 'body';
  const hasTelemetry = poseStatus === 'ready' && !!metrics && !bodyTest; // sprint telemetry means nothing on a Body Check
  const [telemetryWidth, setTelemetryWidth] = useState(TELEMETRY_DEFAULT);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const isDragging = useRef(false);
  const dragStartX = useRef(0);
  const dragStartWidth = useRef(0);

  // Register telemetry toggle into command registry
  const cmds = useCommands();
  useEffect(() => {
    return cmds.register('toggle-telemetry', () => setTelemetryOpen((v) => !v));
  });

  // Global keyboard shortcuts
  useKeyboardShortcuts(useCallback(() => setPaletteOpen((v) => !v), []));

  const onDragStart = useCallback(
    (e: React.PointerEvent) => {
      isDragging.current = true;
      dragStartX.current = e.clientX;
      dragStartWidth.current = telemetryWidth;
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      document.body.style.cursor = 'col-resize';
      document.body.style.userSelect = 'none';
    },
    [telemetryWidth],
  );

  const onDragMove = useCallback((e: PointerEvent) => {
    if (!isDragging.current) return;
    const delta = e.clientX - dragStartX.current;
    const next = Math.max(
      TELEMETRY_MIN,
      Math.min(TELEMETRY_MAX, dragStartWidth.current + delta),
    );
    setTelemetryWidth(next);
  }, []);

  const onDragEnd = useCallback(() => {
    if (!isDragging.current) return;
    isDragging.current = false;
    document.body.style.cursor = '';
    document.body.style.userSelect = '';
  }, []);

  useEffect(() => {
    window.addEventListener('pointermove', onDragMove);
    window.addEventListener('pointerup', onDragEnd);
    return () => {
      window.removeEventListener('pointermove', onDragMove);
      window.removeEventListener('pointerup', onDragEnd);
    };
  }, [onDragMove, onDragEnd]);

  const currentWidth = telemetryOpen ? telemetryWidth : COLLAPSED_WIDTH;

  // Phone: no side column — the video gets the whole screen, and the Assessment / Data panels are full-screen tabs.
  // All three stay mounted, so switching tabs never resets the clip or the assessment.
  const narrow = useNarrow('(max-width: 899px), (max-height: 500px)'); // phones (either way up) and an upright iPad
  const [pane, setPane] = useState<'video' | 'assess' | 'data'>(initialClip ? 'video' : hideAssessment ? 'video' : 'assess');
  if (narrow) {
    const tabs = [
      { id: 'video' as const, label: 'Video', show: true },
      { id: 'assess' as const, label: 'Assessment', show: !hideAssessment },
      { id: 'data' as const, label: 'Data', show: hasTelemetry },
    ].filter((t) => t.show);
    const cur = tabs.some((t) => t.id === pane) ? pane : 'video';
    return (
      <>
        <div className="flex flex-col h-full w-full overflow-hidden">
          {tabs.length > 1 && (
            <div className="shrink-0 flex gap-1 p-1 border-b border-zinc-800 bg-black">
              {tabs.map((t) => (
                <button key={t.id} type="button" onClick={() => setPane(t.id)}
                  className={`flex-1 h-9 rounded-md text-[13px] font-semibold transition-colors ${cur === t.id ? 'bg-zinc-800 text-white' : 'text-zinc-400'}`}>
                  {t.label}
                </button>
              ))}
            </div>
          )}
          <div className={`flex-1 min-h-0 ${cur === 'video' ? 'flex flex-col' : 'hidden'}`}>
            <Viewport initialClip={initialClip} />
          </div>
          {!hideAssessment && (
            <div className={`flex-1 min-h-0 overflow-y-auto ${cur === 'assess' ? 'flex flex-col' : 'hidden'}`}>
              <ProvenSection full />
            </div>
          )}
          {hasTelemetry && (
            <div className={`flex-1 min-h-0 overflow-hidden ${cur === 'data' ? 'flex flex-col' : 'hidden'}`}>
              <Telemetry />
            </div>
          )}
        </div>
        <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} />
      </>
    );
  }

  return (
    <>
      <div
        ref={containerRef}
        className="flex flex-col h-full w-full overflow-hidden"
      >
        {/* Main content row */}
        <div className="flex flex-1 min-h-0 w-full overflow-hidden">
          {/* Telemetry panel */}
          <div
            className="flex flex-col shrink-0 h-full overflow-hidden"
            style={{ width: currentWidth }}
          >
            {telemetryOpen ? (
              <>
                {/* Header */}
                <div className="h-5 shrink-0 border border-t-0 border-zinc-400 dark:border-zinc-600 bg-white/80 dark:bg-zinc-950/80 backdrop-blur-sm flex items-center px-3 gap-2">
                  <div className="w-1.5 h-1.5 rounded-full bg-sky-500" />
                  <span className="text-[11px] uppercase tracking-[0.2em] text-zinc-700 dark:text-zinc-300 font-sans whitespace-nowrap">
                    Telemetry
                  </span>
                  <div className="ml-auto flex items-center gap-2">
                    <div className="flex gap-1">
                      {[...Array(3)].map((_, i) => (
                        <div
                          key={i}
                          className="w-1 h-1 rounded-full bg-zinc-400 dark:bg-zinc-600"
                        />
                      ))}
                    </div>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <button
                          onClick={() => setTelemetryOpen(false)}
                          className="text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-300 transition-colors cursor-pointer"
                        >
                          <PanelLeftClose size={11} />
                        </button>
                      </TooltipTrigger>
                      <TooltipContent>Close telemetry</TooltipContent>
                    </Tooltip>
                  </div>
                </div>
                {/* PROVEN Assessment Flow: its own panel, above telemetry */}
                {!hideAssessment && <ProvenSection full={!hasTelemetry} />}
                {/* Content */}
                {(hasTelemetry || hideAssessment) && (
                  <div className="flex-1 min-h-0 overflow-hidden">
                    <Telemetry />
                  </div>
                )}
              </>
            ) : (
              /* Collapsed strip */
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    onClick={() => setTelemetryOpen(true)}
                    className="h-full w-full flex items-center justify-center border-r border-zinc-400 dark:border-zinc-600 bg-white dark:bg-zinc-950 text-zinc-500 hover:text-sky-500 dark:hover:text-sky-400 transition-colors cursor-pointer"
                  >
                    <PanelLeftOpen size={11} />
                  </button>
                </TooltipTrigger>
                <TooltipContent side="right">
                  Open telemetry
                </TooltipContent>
              </Tooltip>
            )}
          </div>

          {/* Drag handle — only when open */}
          {telemetryOpen && (
            <div
              onPointerDown={onDragStart}
              className="w-1 shrink-0 h-full relative cursor-col-resize group bg-zinc-400 dark:bg-zinc-600 hover:bg-sky-500 dark:hover:bg-sky-500 transition-colors"
            >
              {/* Grab pill */}
              <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-1 h-8 rounded-full bg-zinc-500 dark:bg-zinc-400 group-hover:bg-sky-400 transition-colors" />
            </div>
          )}

          {/* Viewport — always mounted, takes remaining space */}
          <div className="flex-1 min-w-0 h-full">
            <Viewport initialClip={initialClip} />
          </div>
        </div>
        {/* end main row */}

        {/* Status bar */}
        <StatusBar />
      </div>

      {/* Command Palette */}
      <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} />
    </>
  );
};
