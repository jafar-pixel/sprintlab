// PROVEN logo — Jafar's own artwork, used as supplied (transparent PNGs; only the
// empty margins trimmed and display-size copies made, never redrawn).
//   proven-lockup.png   P mark + /PROVEN + THE BENCHMARK METHOD
//   proven-app-icon.png the app icon tile
// Full-size files and the other versions (target, scale, neon P) are in public/brand.
//
// Theme: the lockup's white letters are made for dark backgrounds. A light-theme
// version will be added when Jafar supplies or approves it (see LIGHT below).

import { useSyncExternalStore } from 'react';
import lockupUrl from '@/assets/brand/proven-lockup.png';
import iconUrl from '@/assets/brand/proven-app-icon.png';

export type LogoTheme = 'dark' | 'light';
// Light-background version of the lockup. Until one exists the dark one is used.
const LIGHT: string | null = null;

/** Follows the app's theme switch (the `dark` class on <body>). */
export function usePageTheme(): LogoTheme {
  return useSyncExternalStore(
    (cb) => {
      const o = new MutationObserver(cb);
      o.observe(document.body, { attributes: true, attributeFilter: ['class'] });
      return () => o.disconnect();
    },
    () => (document.body.classList.contains('dark') ? 'dark' : 'light'),
    () => 'dark',
  );
}

/** Full logo: P mark, /PROVEN and THE BENCHMARK METHOD. `height` in px.
 *  Light theme: the supplied light version if there is one; otherwise the logo sits
 *  on a small dark plate so the white letters stay readable (artwork unchanged). */
export function ProvenLockup({ height = 40, theme }: { height?: number; theme?: LogoTheme; tagline?: boolean }) {
  const page = usePageTheme();
  const t = theme ?? page;
  const img = (src: string) => <img src={src} alt="PROVEN · The Benchmark Method" style={{ height, width: 'auto', display: 'block' }} draggable={false} />;
  if (t === 'dark') return img(lockupUrl);
  if (LIGHT) return img(LIGHT);
  return <span style={{ display: 'inline-block', background: '#0B0F17', borderRadius: height * 0.18, padding: `${height * 0.12}px ${height * 0.22}px` }}>{img(lockupUrl)}</span>;
}

/** App icon tile (works on dark and light). */
export function ProvenMonogram({ size = 24 }: { size?: number; tile?: string; stroke?: string }) {
  return <img src={iconUrl} alt="PROVEN" style={{ height: size, width: 'auto' }} draggable={false} />;
}
export const ProvenMark = ProvenMonogram;

/** Kept for existing callers: shows the full logo. */
export function ProvenWordmark({ height = 18 }: { height?: number; color?: string; accent?: string }) {
  return <ProvenLockup height={height * 2} />;
}
