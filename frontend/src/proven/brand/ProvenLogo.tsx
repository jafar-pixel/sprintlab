// PROVEN logo — Jafar's own artwork, used as supplied (transparent PNGs; only the
// empty margins trimmed and display-size copies made, never redrawn).
//   proven-lockup.png   P mark + /PROVEN + THE BENCHMARK METHOD
//   proven-app-icon.png the app icon tile
// Full-size files and the other versions (target, scale, neon P) are in public/brand.
//
// Theme: the lockup's white letters are made for dark backgrounds. A light-theme
// version will be added when Jafar supplies or approves it (see LIGHT below).

import lockupUrl from '@/assets/brand/proven-lockup.png';
import iconUrl from '@/assets/brand/proven-app-icon.png';

export type LogoTheme = 'dark' | 'light';
// Light-background version of the lockup. Until one exists the dark one is used.
const LIGHT: string | null = null;

/** Full logo: P mark, /PROVEN and THE BENCHMARK METHOD. `height` in px. */
export function ProvenLockup({ height = 40, theme = 'dark' }: { height?: number; theme?: LogoTheme; tagline?: boolean }) {
  const src = theme === 'light' && LIGHT ? LIGHT : lockupUrl;
  return <img src={src} alt="PROVEN · The Benchmark Method" style={{ height, width: 'auto' }} draggable={false} />;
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
