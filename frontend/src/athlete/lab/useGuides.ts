import { useEffect, useState } from 'react';
import { loadGuides, onGuidesChange } from './labData';
import type { Guide } from './labData';

let cached: Guide[] | null = null;
onGuidesChange(() => { cached = null; });
/** Every approved drill guide (loaded once, shared by every screen; reloads after a coach change). */
export function useGuides(): Guide[] {
  const [g, setG] = useState<Guide[]>(cached ?? []);
  useEffect(() => {
    let on = true;
    const load = () => void loadGuides().then((x) => { cached = x; if (on) setG(x); }).catch(() => undefined);
    if (!cached) load();
    const off = onGuidesChange(load);
    return () => { on = false; off(); };
  }, []);
  return g;
}
