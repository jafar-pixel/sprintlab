// The work area of a workspace: left dock · center canvas (+ bottom dock) · right inspector.
// Docks resize by dragging or with the arrow keys on the splitter, collapse, or float over the canvas.
// Closing a dock gives its space to the canvas. Each panel scrolls on its own; the page never does.
import { useRef } from 'react';
import type { ReactNode } from 'react';
import { PanelLeftClose, PanelRightClose, Pin, PinOff, X } from 'lucide-react';
import type { Dock } from './layout';

export const C = {
  bg: '#080F1C', panel: '#111D30', raised: '#182A43', border: '#26354B', primary: '#FF842B',
  analysis: '#37C9FF', success: '#3CE8B2', warning: '#E3B85F', text: '#E3EAF6', muted: '#9CB0CD',
};

export interface DockSlot { title: string; body: ReactNode; actions?: ReactNode }

function Splitter({ dir, label, onDrag, onKey }: { dir: 'col' | 'row'; label: string; onDrag: (d: number) => void; onKey: (d: number) => void }) {
  const start = useRef<number | null>(null);
  return (
    <div role="separator" aria-label={label} aria-orientation={dir === 'col' ? 'vertical' : 'horizontal'} tabIndex={0}
      className={`shrink-0 bg-[#080F1C] hover:bg-[#37C9FF] focus-visible:bg-[#37C9FF] outline-none touch-none ${dir === 'col' ? 'w-[6px] cursor-col-resize border-x border-[#26354B]' : 'h-[6px] cursor-row-resize'}`}
      onPointerDown={(e) => { start.current = dir === 'col' ? e.clientX : e.clientY; e.currentTarget.setPointerCapture(e.pointerId); }}
      onPointerMove={(e) => { if (start.current == null) return; const p = dir === 'col' ? e.clientX : e.clientY; onDrag(p - start.current); start.current = p; }}
      onPointerUp={() => { start.current = null; }}
      onKeyDown={(e) => {
        const step = e.shiftKey ? 48 : 16;
        if (dir === 'col' && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) { e.preventDefault(); onKey(e.key === 'ArrowRight' ? step : -step); }
        if (dir === 'row' && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) { e.preventDefault(); onKey(e.key === 'ArrowDown' ? step : -step); }
      }} />
  );
}

function Panel({ side, slot, floating, narrow, width, onClose, onPin }: { side: 'left' | 'right'; slot: DockSlot; floating: boolean; narrow: boolean; width: number; onClose: () => void; onPin: () => void }) {
  const over = floating || narrow;
  return (
    <aside aria-label={slot.title} style={{ width: narrow ? Math.min(width, 300) : width }}
      className={`flex flex-col min-h-0 min-w-0 bg-[#111D30] ${over ? `absolute z-20 top-2 bottom-2 rounded-lg border border-[#4A6687] shadow-[0_18px_60px_#0009] ${side === 'left' ? 'left-2' : 'right-2'}` : 'shrink-0'}`}>
      <div className="flex items-center gap-1 min-h-[44px] px-3 border-b border-[#26354B]">
        <strong className="flex-1 truncate text-[11px] font-bold tracking-[.08em] uppercase text-[#E3EAF6]">{slot.title}</strong>
        {slot.actions}
        {!narrow && (
          <button type="button" onClick={onPin} title={floating ? 'Dock panel' : 'Float panel'} aria-label={floating ? 'Dock panel' : 'Float panel'} className="w-7 h-7 grid place-items-center rounded text-[#9CB0CD] hover:bg-[#182A43] hover:text-white">
            {floating ? <PinOff className="w-3.5 h-3.5" /> : <Pin className="w-3.5 h-3.5" />}
          </button>
        )}
        <button type="button" onClick={onClose} title="Close panel" aria-label={`Close ${slot.title}`} className="w-7 h-7 grid place-items-center rounded text-[#9CB0CD] hover:bg-[#182A43] hover:text-white">
          {narrow ? <X className="w-4 h-4" /> : side === 'left' ? <PanelLeftClose className="w-4 h-4" /> : <PanelRightClose className="w-4 h-4" />}
        </button>
      </div>
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-3">{slot.body}</div>
    </aside>
  );
}

export function DockLayout({ dock, set, narrow, focus, left, right, bottom, bottomTitle, children }: {
  dock: Dock; set: (p: Partial<Dock>) => void; narrow: boolean; focus: boolean;
  left?: DockSlot | null; right?: DockSlot | null; bottom?: ReactNode; bottomTitle?: ReactNode; children: ReactNode;
}) {
  const showL = !!left && dock.left && !focus;
  const showR = !!right && dock.right && !focus;
  const showB = !!bottom && dock.bottom && !focus;
  const dockedL = showL && !dock.lf && !narrow;
  const dockedR = showR && !dock.rf && !narrow;
  return (
    <div className="relative flex flex-1 min-h-0 min-w-0">
      {showL && <Panel side="left" slot={left!} floating={dock.lf} narrow={narrow} width={dock.lw} onClose={() => set({ left: false })} onPin={() => set({ lf: !dock.lf })} />}
      {dockedL && <Splitter dir="col" label={`Resize ${left!.title}`} onDrag={(d) => set({ lw: dock.lw + d })} onKey={(d) => set({ lw: dock.lw + d })} />}
      <main className="flex flex-col flex-1 min-w-0 min-h-0 bg-[#091321]">
        <div className="flex-1 min-h-0 overflow-auto">{children}</div>
        {showB && (
          <>
            <Splitter dir="row" label="Resize timeline" onDrag={(d) => set({ bh: dock.bh - d })} onKey={(d) => set({ bh: dock.bh - d })} />
            <section aria-label="Timeline" style={{ height: dock.bh }} className="shrink-0 flex flex-col min-h-0 bg-[#111D30] border-t border-[#26354B]">
              <div className="flex items-center gap-2 h-9 px-3 shrink-0">
                <div className="flex-1 min-w-0 flex items-center gap-2 text-[11px] font-bold tracking-[.08em] uppercase text-[#9CB0CD]">{bottomTitle}</div>
                <button type="button" onClick={() => set({ bottom: false })} aria-label="Close timeline" className="w-7 h-7 grid place-items-center rounded text-[#9CB0CD] hover:bg-[#182A43] hover:text-white"><X className="w-4 h-4" /></button>
              </div>
              <div className="flex-1 min-h-0 overflow-auto px-3 pb-2">{bottom}</div>
            </section>
          </>
        )}
      </main>
      {dockedR && <Splitter dir="col" label={`Resize ${right!.title}`} onDrag={(d) => set({ rw: dock.rw - d })} onKey={(d) => set({ rw: dock.rw - d })} />}
      {showR && <Panel side="right" slot={right!} floating={dock.rf} narrow={narrow} width={dock.rw} onClose={() => set({ right: false })} onPin={() => set({ rf: !dock.rf })} />}
    </div>
  );
}

/** A small tab row used inside docks. */
export function Tabs<T extends string>({ value, tabs, onChange }: { value: T; tabs: [T, string][]; onChange: (t: T) => void }) {
  return (
    <div role="tablist" className="flex flex-wrap gap-1">
      {tabs.map(([id, label]) => (
        <button key={id} type="button" role="tab" aria-selected={value === id} onClick={() => onChange(id)}
          className={`h-8 px-2.5 rounded-md border text-[12px] font-semibold ${value === id ? 'bg-[#35281E] border-[#805029] text-[#FFAB6B]' : 'border-[#26354B] text-[#C8D6EA] hover:bg-[#182A43]'}`}>{label}</button>
      ))}
    </div>
  );
}

export const SMALLCAPS = 'text-[11px] font-bold tracking-[.08em] uppercase text-[#9CB0CD]';
