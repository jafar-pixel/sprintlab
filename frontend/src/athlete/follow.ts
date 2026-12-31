import type { PoseTrack } from './pose';

/** Where the athlete is in each frame (0–1 of the picture): hip centre and body height, smoothed over ±0.4 s, gaps filled. */
export interface FollowPath { fps: number; u: number[]; v: number[]; h: number[] }

export function followPath(tr: PoseTrack | null): FollowPath | null {
  if (!tr || !tr.frames.length) return null;
  const n = tr.frames.length;
  const u: (number | null)[] = new Array(n).fill(null), v = [...u], h = [...u];
  for (let i = 0; i < n; i++) {
    const k = tr.frames[i].k;
    if (!k) continue;
    let y0 = 1, y1 = 0, cnt = 0;
    for (let q = 0; q < 33; q++) {
      if ((k[q * 3 + 2] ?? 0) < 0.4) continue;
      const y = k[q * 3 + 1]; y0 = Math.min(y0, y); y1 = Math.max(y1, y); cnt++;
    }
    if (cnt < 6 || (k[23 * 3 + 2] ?? 0) < 0.3 || (k[24 * 3 + 2] ?? 0) < 0.3) continue;
    u[i] = (k[23 * 3] + k[24 * 3]) / 2; v[i] = (k[23 * 3 + 1] + k[24 * 3 + 1]) / 2; h[i] = Math.max(0.02, y1 - y0);
  }
  const seen = u.map((x, i) => (x == null ? -1 : i)).filter((i) => i >= 0);
  if (seen.length < 3) return null;
  const fill = (a: (number | null)[]) => {
    const out = new Array<number>(n);
    let p = 0;
    for (let i = 0; i < n; i++) {
      while (p < seen.length - 1 && seen[p + 1] <= i) p++;
      const a0 = seen[p], a1 = seen[Math.min(seen.length - 1, p + 1)];
      if (i <= seen[0]) out[i] = a[seen[0]]!;
      else if (i >= seen[seen.length - 1]) out[i] = a[seen[seen.length - 1]]!;
      else out[i] = a1 === a0 ? a[a0]! : a[a0]! + ((a[a1]! - a[a0]!) * (i - a0)) / (a1 - a0);
    }
    return out;
  };
  const smooth = (a: number[]) => {
    const r = Math.max(1, Math.round(tr.fps * 0.4));
    const out = new Array<number>(n);
    let sum = 0, cnt = 0;
    for (let i = 0; i < Math.min(n, r); i++) { sum += a[i]; cnt++; }
    for (let i = 0; i < n; i++) {
      if (i + r < n) { sum += a[i + r]; cnt++; }
      if (i - r - 1 >= 0) { sum -= a[i - r - 1]; cnt--; }
      out[i] = sum / cnt;
    }
    return out;
  };
  return { fps: tr.fps, u: smooth(fill(u)), v: smooth(fill(v)), h: smooth(fill(h)) };
}

/** The athlete's spot at time t. */
export function followAt(p: FollowPath, t: number) {
  const i = Math.max(0, Math.min(p.u.length - 1, Math.round(t * p.fps)));
  return { u: p.u[i], v: p.v[i], h: p.h[i] };
}

/** Zoom that makes the athlete fill about half the picture height, centred on them, never past the edges.
 *  W/H: the stage size in px. → { s, x, y } for translate(x, y) scale(s) about the centre; s = 1 when they are already big. */
export function followZoom(p: FollowPath, t: number, W: number, H: number, fill = 0.5, max = 5, edges = true) {
  const a = followAt(p, t);
  const s = Math.min(max, Math.max(1, fill / a.h));
  if (s < 1.25) return { s: 1, x: 0, y: 0 };
  // edges: keep the picture's edges in view (with video); without video the athlete is simply centred
  const lim = (v: number, m: number) => (edges ? Math.max(-m, Math.min(m, v)) : v);
  const cx = lim(-(a.u - 0.5) * W * s, ((s - 1) * W) / 2);
  const cy = lim(-(a.v - 0.5) * H * s, ((s - 1) * H) / 2);
  return { s, x: cx, y: cy };
}

/** Source rectangle (px of the video) for a thumbnail cropped around the athlete at time t. */
export function followCrop(p: FollowPath, t: number, vw: number, vh: number, aspect: number) {
  const a = followAt(p, t);
  const ch = Math.min(vh, Math.max(vh * 0.2, a.h * vh * 2.2));
  const cw = Math.min(vw, ch * aspect);
  const x = Math.max(0, Math.min(vw - cw, a.u * vw - cw / 2));
  const y = Math.max(0, Math.min(vh - ch, a.v * vh - ch / 2));
  return { x, y, w: cw, h: ch };
}
