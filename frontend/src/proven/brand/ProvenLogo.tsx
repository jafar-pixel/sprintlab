// PROVEN logo — Jafar's own artwork, used as-is (cropped only, never redrawn):
//   proven-mark.png     the P mark (transparent background)
//   proven-lockup.png   P mark + /PROVEN + THE BENCHMARK METHOD
//   proven-app-icon.png the app icon tile
// Originals are kept in public/brand/*-original.png.

import lockupUrl from '@/assets/brand/proven-lockup.png';
import markUrl from '@/assets/brand/proven-mark.png';
import iconUrl from '@/assets/brand/proven-app-icon.png';

/** The P mark alone. `size` is the height in px. */
export function ProvenMark({ size = 24 }: { size?: number }) {
  return <img src={markUrl} alt="PROVEN" height={size} style={{ height: size, width: 'auto' }} draggable={false} />;
}

/** App icon tile. */
export function ProvenMonogram({ size = 24 }: { size?: number; tile?: string; stroke?: string }) {
  return <img src={iconUrl} alt="PROVEN" height={size} style={{ height: size, width: 'auto' }} draggable={false} />;
}

/** Full logo: P mark, /PROVEN and THE BENCHMARK METHOD. `height` in px. */
export function ProvenLockup({ height = 40 }: { height?: number; tagline?: boolean }) {
  return <img src={lockupUrl} alt="PROVEN · The Benchmark Method" height={height} style={{ height, width: 'auto' }} draggable={false} />;
}

/** Kept for existing callers: shows the full logo. */
export function ProvenWordmark({ height = 18 }: { height?: number; color?: string; accent?: string }) {
  return <ProvenLockup height={height * 2} />;
}
