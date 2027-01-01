// Shared bits of the workout screen: brand orange, the demo for an exercise, the voice's speaking state.
import { useEffect, useState } from 'react';
import { demosFor, guideByName } from '../lab/labData';
import { useGuides } from '../lab/useGuides';
import { voice } from './voice';

export const ORANGE = '#FF7A1A';
export const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.max(0, s) % 60).padStart(2, '0')}`;

/** The demo picture for an exercise (smooth video when there is one), or null. */
export function useDemo(name: string | null | undefined, dose?: string | null): string | null {
  const g = guideByName(useGuides(), name ?? '');
  if (!g) return null;
  const { list, pick } = demosFor(g, dose);
  return list[Math.min(pick, list.length - 1)]?.src ?? null;
}

export function useSpeaking() {
  const [s, set] = useState(false);
  useEffect(() => voice.subscribe(set), []);
  return s;
}

/** Time between counted reps, so slowing across a set is visible. */
export const repGaps = (t: number[]) => t.slice(1).map((x, i) => +(x - t[i]).toFixed(1));
