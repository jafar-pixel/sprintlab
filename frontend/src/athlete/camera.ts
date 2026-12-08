// Following a camera that pans. The ground is the reference: we measure, frame by frame, how far the
// background slid in the picture (people masked out), and add it up. Then anything on the ground — the
// start and finish marks, the lane line, every footstep — is stored in GROUND coordinates and drawn
// where that spot is in the picture right now. Marks stay on the track while the camera turns.
//
// Coordinates are normalised (0..1 of the frame). shift(t) = how far the scene moved since frame 0:
//   ground = screen − shift(t)      screen = ground + shift(t)
import type { PoseTrack } from './pose';

export interface CameraPath { x: number[]; y: number[]; moving: boolean }

const GW = 192; // analysis width (px); height follows the video's shape

/** Best shift (dx, dy in px) that moves `a` onto `b`, ignoring masked pixels (1 = ignore). Sum of absolute differences. */
export function bestShift(a: Float32Array, b: Float32Array, w: number, h: number, mask: Uint8Array | null, rx: number, ry: number, cx = 0, cy = 0): { dx: number; dy: number; err: number } {
  let best = { dx: cx, dy: cy, err: Infinity };
  const m = Math.max(rx + Math.abs(cx), 2), my = Math.max(ry + Math.abs(cy), 2);
  for (let dy = cy - ry; dy <= cy + ry; dy++) {
    for (let dx = cx - rx; dx <= cx + rx; dx++) {
      let s = 0, n = 0;
      for (let y = my; y < h - my; y += 1) {
        const yb = y, ya = y - dy;
        for (let x = m; x < w - m; x += 1) {
          const xa = x - dx;
          const ib = yb * w + x;
          if (mask && (mask[ib] || mask[ya * w + xa])) continue;
          s += Math.abs(b[ib] - a[ya * w + xa]); n++;
        }
      }
      if (n > (w * h) / 6) { const e = s / n; if (e < best.err) best = { dx, dy, err: e }; }
    }
  }
  return best;
}

/** Shift between two frames: coarse at half size, then refined. Sub-pixel by a parabola fit on x. */
export function frameShift(a: Float32Array, b: Float32Array, w: number, h: number, mask: Uint8Array | null): { dx: number; dy: number } {
  const half = (src: Float32Array) => { const w2 = w >> 1, h2 = h >> 1, o = new Float32Array(w2 * h2); for (let y = 0; y < h2; y++) for (let x = 0; x < w2; x++) { const i = 2 * y * w + 2 * x; o[y * w2 + x] = (src[i] + src[i + 1] + src[i + w] + src[i + w + 1]) / 4; } return o; };
  const halfMask = (src: Uint8Array) => { const w2 = w >> 1, h2 = h >> 1, o = new Uint8Array(w2 * h2); for (let y = 0; y < h2; y++) for (let x = 0; x < w2; x++) { const i = 2 * y * w + 2 * x; o[y * w2 + x] = src[i] | src[i + 1] | src[i + w] | src[i + w + 1]; } return o; };
  const c = bestShift(half(a), half(b), w >> 1, h >> 1, mask ? halfMask(mask) : null, 10, 4);
  const f = bestShift(a, b, w, h, mask, 2, 2, c.dx * 2, c.dy * 2);
  // sub-pixel along x
  const e = (dx: number) => bestShift(a, b, w, h, mask, 0, 0, dx, f.dy).err;
  const l = e(f.dx - 1), r = e(f.dx + 1), d = l + r - 2 * f.err;
  const sub = d > 1e-6 ? Math.max(-0.5, Math.min(0.5, (l - r) / (2 * d))) : 0;
  return { dx: f.dx + sub, dy: f.dy };
}

/** Grey picture of the current video frame at analysis size. */
function grab(v: HTMLVideoElement, ctx: CanvasRenderingContext2D, w: number, h: number): Float32Array {
  ctx.drawImage(v, 0, 0, w, h);
  const d = ctx.getImageData(0, 0, w, h).data;
  const g = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) g[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2];
  return g;
}

/** Mask out the athlete (and anyone else tracked) so their movement isn't taken for the camera's. */
function personMask(ks: (number[] | null)[], w: number, h: number): Uint8Array {
  const m = new Uint8Array(w * h);
  for (const k of ks) {
    if (!k) continue;
    let x0 = 1, x1 = 0, y0 = 1, y1 = 0;
    for (let i = 0; i < 33; i++) { if ((k[i * 3 + 2] ?? 0) < 0.2) continue; x0 = Math.min(x0, k[i * 3]); x1 = Math.max(x1, k[i * 3]); y0 = Math.min(y0, k[i * 3 + 1]); y1 = Math.max(y1, k[i * 3 + 1]); }
    if (x1 <= x0) continue;
    const px = (x1 - x0) * 0.35 + 0.02, py = (y1 - y0) * 0.15 + 0.02;
    const X0 = Math.max(0, Math.floor((x0 - px) * w)), X1 = Math.min(w - 1, Math.ceil((x1 + px) * w));
    const Y0 = Math.max(0, Math.floor((y0 - py) * h)), Y1 = Math.min(h - 1, Math.ceil((y1 + py) * h));
    for (let y = Y0; y <= Y1; y++) m.fill(1, y * w + X0, y * w + X1 + 1);
  }
  return m;
}

/** Follow the camera through a clip (same frames as the pose track). */
export async function trackCamera(src: string, tr: PoseTrack, onProgress?: (p: number) => void): Promise<CameraPath> {
  const v = document.createElement('video');
  v.muted = true; v.playsInline = true; v.crossOrigin = 'anonymous'; v.preload = 'auto'; v.src = src;
  await new Promise<void>((ok, bad) => { v.onloadeddata = () => ok(); v.onerror = () => bad(new Error('Could not open the video.')); });
  const w = GW, h = Math.max(48, Math.round((GW * (v.videoHeight || 9)) / (v.videoWidth || 16)));
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const ctx = cv.getContext('2d', { willReadFrequently: true })!;
  const n = tr.frames.length;
  const xs = new Array<number>(n).fill(0), ys = new Array<number>(n).fill(0);
  let prev: Float32Array | null = null, prevMask: Uint8Array | null = null;
  for (let i = 0; i < n; i++) {
    v.currentTime = Math.min(tr.frames[i].t, Math.max(0, v.duration - 0.001));
    await new Promise<void>((ok) => { v.onseeked = () => ok(); });
    const g = grab(v, ctx, w, h);
    const people = [tr.frames[i].k, ...(tr.people?.[i]?.people ?? [])];
    const mask = personMask(people, w, h);
    if (prev) {
      const both = new Uint8Array(w * h); for (let q = 0; q < w * h; q++) both[q] = mask[q] | prevMask![q];
      const s = frameShift(prev, g, w, h, both);
      xs[i] = xs[i - 1] + s.dx / w; ys[i] = ys[i - 1] + s.dy / h;
    }
    prev = g; prevMask = mask;
    if (i % 10 === 0) onProgress?.(i / n);
  }
  onProgress?.(1);
  const span = Math.max(...xs) - Math.min(...xs) + (Math.max(...ys) - Math.min(...ys));
  return { x: xs.map((x) => +x.toFixed(5)), y: ys.map((y) => +y.toFixed(5)), moving: span > 0.03 };
}

/** Camera shift at a time (normalised), 0 when the camera is still or unknown. */
export function shiftAt(tr: PoseTrack, t: number): { x: number; y: number } {
  const c = tr.camera;
  if (!c?.x?.length || !c.y) return { x: 0, y: 0 };
  const f = Math.max(0, Math.min(c.x.length - 1, t * tr.fps));
  const i = Math.floor(f), j = Math.min(c.x.length - 1, i + 1), u = f - i;
  return { x: c.x[i] + (c.x[j] - c.x[i]) * u, y: c.y[i] + (c.y[j] - c.y[i]) * u };
}
export const toGround = (tr: PoseTrack, t: number, p: [number, number]): [number, number] => { const s = shiftAt(tr, t); return [p[0] - s.x, p[1] - s.y]; };
export const toScreen = (tr: PoseTrack, t: number, p: [number, number]): [number, number] => { const s = shiftAt(tr, t); return [p[0] + s.x, p[1] + s.y]; };

/** The pose track in ground coordinates: every keypoint minus the camera shift at its frame. Measure on this. */
export function groundTrack(tr: PoseTrack): PoseTrack {
  const c = tr.camera;
  if (!c?.x?.length || !c.y) return tr;
  return {
    ...tr,
    camera: { moving: false }, // already compensated
    frames: tr.frames.map((f, i) => {
      if (!f.k) return f;
      const sx = c.x![Math.min(i, c.x!.length - 1)], sy = c.y![Math.min(i, c.y!.length - 1)];
      const k = f.k.slice();
      for (let q = 0; q < k.length; q += 3) { k[q] -= sx; k[q + 1] -= sy; }
      return { ...f, k };
    }),
  };
}
