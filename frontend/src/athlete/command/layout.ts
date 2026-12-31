// Dock layout of the Command Center: which panels are open, docked or floating, and their sizes.
// Kept per coach and per workspace in this browser; Reset puts the workspace back to the default.
import { useCallback, useEffect, useState } from 'react';

export type WorkspaceId = 'intelligence' | 'analysis' | 'plan' | 'lab' | 'assessment';
export interface Dock { left: boolean; right: boolean; bottom: boolean; lf: boolean; rf: boolean; lw: number; rw: number; bh: number }
export const DEFAULT_DOCK: Dock = { left: true, right: true, bottom: true, lf: false, rf: false, lw: 228, rw: 306, bh: 164 };
export const LIMITS = { lw: [170, 420], rw: [235, 480], bh: [90, 310] } as const;
export const NARROW = 900;

export const clampDock = (d: Dock): Dock => ({
  ...d,
  lw: Math.round(Math.min(LIMITS.lw[1], Math.max(LIMITS.lw[0], d.lw))),
  rw: Math.round(Math.min(LIMITS.rw[1], Math.max(LIMITS.rw[0], d.rw))),
  bh: Math.round(Math.min(LIMITS.bh[1], Math.max(LIMITS.bh[0], d.bh))),
});

const key = (coach: string, ws: WorkspaceId) => `proven-cc:${coach}:${ws}`;
function read(coach: string, ws: WorkspaceId): Dock {
  try {
    const raw = localStorage.getItem(key(coach, ws));
    if (raw) return clampDock({ ...DEFAULT_DOCK, ...(JSON.parse(raw) as Partial<Dock>) });
  } catch { /* storage unavailable */ }
  return DEFAULT_DOCK;
}
function write(coach: string, ws: WorkspaceId, d: Dock) {
  try { localStorage.setItem(key(coach, ws), JSON.stringify(d)); } catch { /* storage unavailable */ }
}

export function useNarrow() {
  const q = () => typeof window !== 'undefined' && window.innerWidth < NARROW;
  const [narrow, setNarrow] = useState(q);
  useEffect(() => { const f = () => setNarrow(q()); addEventListener('resize', f); return () => removeEventListener('resize', f); }, []);
  return narrow;
}

/** The dock state of one workspace. On narrow screens all docks start closed and open as overlays. */
export function useDock(coach: string, ws: WorkspaceId, narrow: boolean) {
  const [dock, setDock] = useState<Dock>(() => read(coach, ws));
  useEffect(() => { const d = read(coach, ws); setDock(narrow ? { ...d, left: false, right: false, bottom: false } : d); }, [coach, ws, narrow]);
  const set = useCallback((patch: Partial<Dock>) => {
    setDock((cur) => {
      const next = clampDock({ ...cur, ...patch });
      if (!narrow) write(coach, ws, next);
      return next;
    });
  }, [coach, ws, narrow]);
  const reset = useCallback(() => {
    try { localStorage.removeItem(key(coach, ws)); } catch { /* storage unavailable */ }
    setDock(narrow ? { ...DEFAULT_DOCK, left: false, right: false, bottom: false } : DEFAULT_DOCK);
  }, [coach, ws, narrow]);
  return { dock, set, reset };
}
