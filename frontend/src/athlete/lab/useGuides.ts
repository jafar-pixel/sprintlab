import { useEffect, useState } from 'react';
import { loadGuides } from './labData';
import type { Guide } from './labData';

let cached: Guide[] | null = null;
/** Every approved drill guide (loaded once, shared by every screen). */
export function useGuides(): Guide[] {
  const [g, setG] = useState<Guide[]>(cached ?? []);
  useEffect(() => {
    if (cached) return;
    let on = true;
    void loadGuides().then((x) => { cached = x; if (on) setG(x); }).catch(() => undefined);
    return () => { on = false; };
  }, []);
  return g;
}
