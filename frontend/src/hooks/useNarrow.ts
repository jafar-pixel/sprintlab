import { useEffect, useState } from 'react';

/** Phone-width screen (below Tailwind's md, 768 px): PROVEN Lab switches to its stacked phone layout. */
export function useNarrow(query = '(max-width: 767px)'): boolean {
  const get = () => (typeof window !== 'undefined' && !!window.matchMedia?.(query).matches);
  const [narrow, setNarrow] = useState(get);
  useEffect(() => {
    const m = window.matchMedia?.(query);
    if (!m) return;
    const on = () => setNarrow(m.matches);
    on();
    m.addEventListener?.('change', on);
    return () => m.removeEventListener?.('change', on);
  }, [query]);
  return narrow;
}
