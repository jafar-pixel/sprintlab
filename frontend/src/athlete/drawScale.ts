/**
 * Size of lines and labels on the video canvas. The canvas sits inside the zoom, so its pixel size grows
 * when the picture is zoomed in; labels and lines are sized from the un-zoomed picture so they stay the
 * same size on screen while the athlete gets bigger.
 */
export const DRAW = { base: 0 };
export const uiBase = (w: number, h: number) => DRAW.base || Math.min(w, h * 1.6);

/** Height of the figure in canvas px (head/shoulders to ankles), from normalised landmarks; 0 if unknown. */
export function bodyPx(k: number[], h: number) {
  let y0 = 1, y1 = 0, n = 0;
  for (const q of [0, 11, 12, 23, 24, 25, 26, 27, 28]) { if ((k[q * 3 + 2] ?? 0) < 0.3) continue; y0 = Math.min(y0, k[q * 3 + 1]); y1 = Math.max(y1, k[q * 3 + 1]); n++; }
  return n >= 4 ? (y1 - y0) * h : 0;
}
