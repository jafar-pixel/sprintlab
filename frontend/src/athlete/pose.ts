import { bodyPx, uiBase } from './drawScale';
// On-phone pose tracking (Google MediaPipe Pose Landmarker, runs in the browser).
// The athlete films → the skeleton and joint angles appear right away on the phone,
// and the numbers are saved as data. AiQ re-checks later with the stronger model.

import type { PoseLandmarker as PL } from '@mediapipe/tasks-vision';
import { probeFps, trackingFps } from './fps';

// MediaPipe BlazePose landmark indices.
export const LM = { nose: 0, lSh: 11, rSh: 12, lEl: 13, rEl: 14, lWr: 15, rWr: 16, lHip: 23, rHip: 24, lKnee: 25, rKnee: 26, lAnk: 27, rAnk: 28, lHeel: 29, rHeel: 30, lToe: 31, rToe: 32 } as const;
export const BONES: [number, number, 'l' | 'r' | 'c'][] = [
  [11, 12, 'c'], [23, 24, 'c'], [11, 23, 'l'], [12, 24, 'r'],
  [11, 13, 'l'], [13, 15, 'l'], [12, 14, 'r'], [14, 16, 'r'],
  [23, 25, 'l'], [25, 27, 'l'], [27, 29, 'l'], [29, 31, 'l'], [27, 31, 'l'],
  [24, 26, 'r'], [26, 28, 'r'], [28, 30, 'r'], [30, 32, 'r'], [28, 32, 'r'],
];

/** One frame: time (s) and 33 landmarks as [x, y, visibility], x/y in 0..1 of the frame. */
export interface PoseFrame { t: number; k: number[] | null }
/** Everyone the camera saw in one frame (flat keypoints per person). Kept in memory only, never saved. */
export interface PeopleFrame { t: number; people: number[][] }
export interface PoseTrack { fps: number; w: number; h: number; frames: PoseFrame[]; model: string; people?: PeopleFrame[]; seeds?: Seed[]; camera?: { moving: boolean; x?: number[]; y?: number[] }; error?: string | null }
/** Where the coach tapped the athlete: time in the clip and a point on them (0-1). */
export interface Seed { t: number; x: number; y: number }

// ── engine ─────────────────────────────────────────────────────────────────
let landmarker: Promise<PL> | null = null;
const MP_VERSION = '1.3.0';

async function wasmBase(): Promise<string> {
  // Served by the PROVEN server (copied at build); falls back to the public CDN.
  const local = new URL('../mediapipe/', location.href).href;
  try {
    const r = await fetch(`${local}vision_wasm_internal.js`, { method: 'HEAD' });
    if (r.ok) return local;
  } catch { /* fall through */ }
  return `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MP_VERSION}/wasm`;
}

export function getLandmarker(): Promise<PL> {
  landmarker ??= (async () => {
    const { FilesetResolver, PoseLandmarker } = await import('@mediapipe/tasks-vision');
    const files = await FilesetResolver.forVisionTasks(await wasmBase());
    const model = new URL('../models/pose_landmarker_full.task', location.href).href;
    const make = (delegate: 'GPU' | 'CPU') => PoseLandmarker.createFromOptions(files, {
      baseOptions: { modelAssetPath: model, delegate }, runningMode: 'VIDEO', numPoses: 5,
      minPoseDetectionConfidence: 0.3, minPosePresenceConfidence: 0.3, minTrackingConfidence: 0.4,
    });
    try { return await make('GPU'); } catch { return await make('CPU'); }
  })();
  landmarker.catch(() => { landmarker = null; });
  return landmarker;
}

// ── athlete choice: follow one person, not bystanders ─────────────────────
type Pt = { x: number; y: number; visibility?: number };
const hipMid = (p: Pt[]) => ({ x: (p[23].x + p[24].x) / 2, y: (p[23].y + p[24].y) / 2 });
const height = (p: Pt[]) => Math.max(...[27, 28].map((i) => p[i].y)) - p[0].y;

/** Pick the athlete among detected people: biggest at the start, then the one closest to where they were. */
export function choosePerson(people: Pt[][], prev: { x: number; y: number } | null): number {
  if (!people.length) return -1;
  if (!prev) {
    let best = 0;
    people.forEach((p, i) => { if (height(p) > height(people[best])) best = i; });
    return best;
  }
  let best = 0, bd = Infinity;
  people.forEach((p, i) => {
    const h = hipMid(p);
    const d = Math.hypot(h.x - prev.x, h.y - prev.y);
    if (d < bd) { bd = d; best = i; }
  });
  return bd < 0.25 ? best : -1;
}

// MediaPipe's VIDEO mode needs timestamps that only ever go up, across every clip the
// shared engine sees. So each clip continues the clock from where the last one stopped,
// and clips are tracked one at a time.
let clock = 0;
let queue: Promise<unknown> = Promise.resolve();

// ── following one athlete in a group ─────────────────────────────────────
const hipOf = (k: number[]) => ({ x: (k[69] + k[72]) / 2, y: (k[70] + k[73]) / 2 });
/** Centre of a person's body box (for matching a tap). */
const boxOf = (k: number[]) => {
  let x0 = 1, x1 = 0, y0 = 1, y1 = 0;
  for (let i = 0; i < 33; i++) { if ((k[i * 3 + 2] ?? 0) < 0.2) continue; x0 = Math.min(x0, k[i * 3]); x1 = Math.max(x1, k[i * 3]); y0 = Math.min(y0, k[i * 3 + 1]); y1 = Math.max(y1, k[i * 3 + 1]); }
  return { x0, x1, y0, y1 };
};

/** Join each frame's people into continuous tracks (one per person), by where their hips were last seen. */
export function linkPeople(all: PeopleFrame[], fps: number): (number[] | null)[][] {
  type Tr = { last: { x: number; y: number }; lastI: number; ks: (number[] | null)[] };
  const tracks: Tr[] = [];
  const n = all.length;
  all.forEach((f, i) => {
    const taken = new Set<number>();
    const pairs: { p: number; t: number; d: number }[] = [];
    f.people.forEach((k, p) => {
      const h = hipOf(k);
      tracks.forEach((tr, ti) => {
        const gap = i - tr.lastI;
        if (gap > fps * 0.5) return; // longer gaps are joined by stitch(), which follows the run direction
        const d = Math.hypot(h.x - tr.last.x, h.y - tr.last.y);
        if (d < 0.07 + 0.006 * gap) pairs.push({ p, t: ti, d });
      });
    });
    pairs.sort((a, b) => a.d - b.d);
    const used = new Set<number>();
    for (const q of pairs) {
      if (taken.has(q.p) || used.has(q.t)) continue;
      taken.add(q.p); used.add(q.t);
      const k = f.people[q.p];
      tracks[q.t].ks[i] = k; tracks[q.t].last = hipOf(k); tracks[q.t].lastI = i;
    }
    f.people.forEach((k, p) => {
      if (taken.has(p)) return;
      const ks: (number[] | null)[] = new Array(n).fill(null);
      ks[i] = k;
      tracks.push({ last: hipOf(k), lastI: i, ks });
    });
  });
  return tracks.map((t) => t.ks);
}

/**
 * Choose the athlete. With a tap (seed): the person under the tap at that moment.
 * Without one: the person who travels furthest across the frame (the one sprinting),
 * not the biggest or nearest bystander.
 */
/**
 * A crowded start breaks one athlete into pieces (lost behind a team-mate, missed while crouched).
 * Join the piece that starts soonest after this one ends, near where the athlete was heading.
 */
export function stitch(tracks: (number[] | null)[][], base: number, fps: number): (number[] | null)[] {
  return stitchUsed(tracks, base, fps).ks;
}
/** stitch(), also saying which pieces were joined; pieces in `taken` are left alone. */
export function stitchUsed(tracks: (number[] | null)[][], base: number, fps: number, taken: Set<number> = new Set()): { ks: (number[] | null)[]; used: Set<number> } {
  const n = tracks[base].length;
  const out = [...tracks[base]];
  const used = new Set([base]);
  const span = (ks: (number[] | null)[]) => { let a = -1, b = -1; ks.forEach((k, i) => { if (k) { if (a < 0) a = i; b = i; } }); return [a, b]; };
  const vel = (i: number, dir: 1 | -1) => { // hip speed (per frame) near frame i, looking back/forward
    const k0 = out[i]; if (!k0) return { x: 0, y: 0 };
    for (let d = 3; d <= 8; d++) { const k1 = out[i - dir * d]; if (k1) { const a = hipOf(k0), b = hipOf(k1); return { x: (a.x - b.x) / d * dir, y: (a.y - b.y) / d * dir }; } }
    return { x: 0, y: 0 };
  };
  for (const dir of [1, -1] as const) {
    for (let guard = 0; guard < 40; guard++) {
      const [a, b] = span(out);
      const edge = dir === 1 ? b : a;
      if (edge < 0) break;
      const from = hipOf(out[edge]!), v = vel(edge, dir);
      let best = -1, bd = Infinity;
      tracks.forEach((ks, ti) => {
        if (used.has(ti) || taken.has(ti)) return;
        const [s0, s1] = span(ks);
        const start = dir === 1 ? s0 : s1;
        const gap = (start - edge) * dir;
        if (start < 0 || gap < 1 || gap > fps * 0.8) return;
        // the piece must not overlap what we already have
        for (let i = start; dir === 1 ? i <= s1 : i >= s0; i += dir) if (out[i] && ks[i]) return;
        const h = hipOf(ks[start]!);
        const px = from.x + v.x * gap, py = from.y + v.y * gap;
        const d = Math.hypot(h.x - px, h.y - py);
        if (d < 0.06 + 0.01 * gap && d < bd) { bd = d; best = ti; }
      });
      if (best < 0) break;
      used.add(best);
      tracks[best].forEach((k, i) => { if (k && !out[i]) out[i] = k; });
    }
  }
  return { ks: out.length === n ? out : out.slice(0, n), used };
}

/** Everyone in the clip as whole tracks (pieces joined), biggest first; tiny fragments dropped. */
export function everyone(all: PeopleFrame[], fps: number): (number[] | null)[][] {
  const tracks = linkPeople(all, fps);
  const order = tracks.map((ks, i) => ({ i, n: ks.filter(Boolean).length })).sort((a, b) => b.n - a.n);
  const taken = new Set<number>();
  const out: (number[] | null)[][] = [];
  const minFrames = Math.max(8, Math.round(all.length * 0.08));
  for (const { i } of order) {
    if (taken.has(i)) continue;
    const { ks, used } = stitchUsed(tracks, i, fps, taken);
    used.forEach((u) => taken.add(u));
    if (ks.filter(Boolean).length >= minFrames) out.push(ks);
  }
  return out;
}

export function pickAthlete(all: PeopleFrame[], fps: number, seed?: Seed | null): (number[] | null)[] {
  const tracks = linkPeople(all, fps);
  if (!tracks.length) return all.map(() => null);
  if (seed) {
    const i0 = Math.max(0, Math.min(all.length - 1, Math.round(seed.t * fps)));
    let best = -1, bd = Infinity;
    tracks.forEach((ks, ti) => {
      for (let d = 0; d <= Math.round(fps * 0.5); d++) {
        for (const i of [i0 - d, i0 + d]) {
          const k = ks[i]; if (!k) continue;
          const b = boxOf(k);
          const inside = seed.x >= b.x0 - 0.02 && seed.x <= b.x1 + 0.02 && seed.y >= b.y0 - 0.04 && seed.y <= b.y1 + 0.04;
          const h = hipOf(k);
          const dist = Math.hypot(h.x - seed.x, h.y - seed.y) + (inside ? 0 : 0.5) + d * 0.002;
          if (dist < bd) { bd = dist; best = ti; }
          break;
        }
      }
    });
    if (best >= 0) return stitch(tracks, best, fps);
  }
  // Score each person over the whole clip (pieces joined): the one who travels furthest is the athlete.
  let best: (number[] | null)[] = tracks[0], bs = -Infinity;
  tracks.forEach((ks, ti) => {
    if (ks.filter(Boolean).length < 4) return;
    const chain = stitch(tracks.map((t) => t), ti, fps);
    const xs = chain.flatMap((k) => (k ? [hipOf(k).x] : [])).sort((a, b) => a - b);
    if (xs.length < Math.max(5, all.length * 0.1)) return;
    const travel = xs[Math.floor(xs.length * 0.95)] - xs[Math.floor(xs.length * 0.05)];
    const score = travel + 0.15 * (xs.length / all.length);
    if (score > bs) { bs = score; best = chain; }
  });
  return best;
}

/** Re-pick the athlete from a track that still has everyone in memory (no re-tracking). Null if it doesn't. */
export function repick(tr: PoseTrack, seed: Seed): PoseTrack | null {
  if (!tr.people?.length) return null;
  const ks = pickAthlete(tr.people, tr.fps, seed);
  return { ...tr, frames: tr.people.map((f, i) => ({ t: f.t, k: ks[i] ?? null })) };
}

/** Run pose on a whole clip (Blob or URL). Steps frame by frame by seeking, so timing is exact. */
export function trackClip(src: Blob | string, onProgress?: (p: number) => void, seed?: Seed | null): Promise<PoseTrack> {
  const run = queue.then(() => trackOne(src, onProgress, seed), () => trackOne(src, onProgress, seed));
  queue = run.catch(() => undefined);
  return run;
}

/** One frame of a live camera (the set camera while recording): every person the engine sees, flat [x, y, v] × 33. */
export async function detectLive(video: HTMLVideoElement): Promise<number[][]> {
  const lm = await getLandmarker();
  if (!video.videoWidth || video.readyState < 2) return [];
  const ts = Math.max(clock + 1, Math.round(performance.now()));
  clock = ts;
  const res = lm.detectForVideo(video, ts);
  return ((res.landmarks ?? []) as Pt[][]).map((p) => p.flatMap((q) => [+q.x.toFixed(4), +q.y.toFixed(4), +(q.visibility ?? 1).toFixed(2)]));
}
/** The athlete among a live frame's people: the biggest at first, then the one nearest where they were. */
export function liveAthlete(people: number[][], prev: { x: number; y: number } | null): number[] | null {
  const pts = people.map((k) => Array.from({ length: 33 }, (_, i) => ({ x: k[i * 3], y: k[i * 3 + 1], visibility: k[i * 3 + 2] })));
  const i = choosePerson(pts, prev);
  return i < 0 ? null : people[i];
}
export const hipOfK = (k: number[]) => ({ x: (k[69] + k[72]) / 2, y: (k[70] + k[73]) / 2 });

async function trackOne(src: Blob | string, onProgress?: (p: number) => void, seed?: Seed | null): Promise<PoseTrack> {
  try {
    return await trackOnce(src, onProgress, seed);
  } catch (e) {
    // A broken graph stays broken: rebuild the engine once and retry.
    if (/timestamp|graph|calculator/i.test((e as Error).message)) {
      try { (await landmarker)?.close(); } catch { /* ignore */ }
      landmarker = null;
      return await trackOnce(src, onProgress, seed);
    }
    throw e;
  }
}

async function trackOnce(src: Blob | string, onProgress?: (p: number) => void, seed?: Seed | null): Promise<PoseTrack> {
  const lm = await getLandmarker();
  const base = clock + 1000;
  const v = document.createElement('video');
  v.muted = true; v.playsInline = true; v.crossOrigin = 'anonymous'; v.preload = 'auto';
  const url = typeof src === 'string' ? src : URL.createObjectURL(src);
  v.src = url;
  try {
    await new Promise<void>((ok, bad) => { v.onloadeddata = () => ok(); v.onerror = () => bad(new Error('Could not open the video.')); });
    const dur = v.duration;
    if (!Number.isFinite(dur) || dur <= 0) throw new Error('Could not read the video length.');
    // Every frame the clip has (60 / 120 / 240 fps from an iPhone), read from the file's header;
    // only very long clips step down (3000 frames max). Unknown rate → 30.
    const fps = trackingFps(await probeFps(src), dur);
    const n = Math.min(Math.floor(dur * fps), 3000);
    const all: PeopleFrame[] = [];
    for (let i = 0; i < n; i++) {
      const t = i / fps;
      v.currentTime = Math.min(t, dur - 0.001);
      await new Promise<void>((ok) => { v.onseeked = () => ok(); });
      const ts = Math.max(clock + 1, base + Math.round(t * 1000));
      clock = ts;
      const res = lm.detectForVideo(v, ts);
      const people = (res.landmarks ?? []) as Pt[][];
      all.push({ t: +t.toFixed(3), people: people.map((p) => p.flatMap((q) => [+q.x.toFixed(4), +q.y.toFixed(4), +(q.visibility ?? 1).toFixed(2)])) });
      if (i % 5 === 0) onProgress?.(i / n);
    }
    onProgress?.(1);
    const ks = pickAthlete(all, fps, seed);
    const frames: PoseFrame[] = all.map((f, i) => ({ t: f.t, k: ks[i] ?? null }));
    return { fps, w: v.videoWidth, h: v.videoHeight, frames, model: `mediapipe-pose-full@${MP_VERSION}`, people: all };
  } finally {
    if (typeof src !== 'string') URL.revokeObjectURL(url);
  }
}

// ── numbers from the track (pure, unit tested) ────────────────────────────
const P = (k: number[], i: number, w: number, h: number) => ({ x: k[i * 3] * w, y: k[i * 3 + 1] * h, v: k[i * 3 + 2] });

/** Angle at b (degrees) between a-b-c. */
export function angle(a: { x: number; y: number }, b: { x: number; y: number }, c: { x: number; y: number }) {
  const v1 = [a.x - b.x, a.y - b.y], v2 = [c.x - b.x, c.y - b.y];
  const d = Math.hypot(...v1) * Math.hypot(...v2);
  if (!d) return NaN;
  return (Math.acos(Math.max(-1, Math.min(1, (v1[0] * v2[0] + v1[1] * v2[1]) / d))) * 180) / Math.PI;
}

const pct = (xs: number[], p: number) => { const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.max(0, Math.round((p / 100) * (s.length - 1))))]; };
const median = (xs: number[]) => pct(xs, 50);

export interface Angles { t: number; lKnee: number; rKnee: number; lHip: number; rHip: number; trunk: number }

export function anglesOf(tr: PoseTrack): Angles[] {
  const out: Angles[] = [];
  for (const f of tr.frames) {
    if (!f.k) continue;
    const k = fixSides(f.k);
    const g = (i: number) => P(k, i, tr.w, tr.h);
    const ok = [23, 24, 25, 26, 27, 28, 11, 12].every((i) => g(i).v > 0.4);
    if (!ok) continue;
    const sh = { x: (g(11).x + g(12).x) / 2, y: (g(11).y + g(12).y) / 2 };
    const hp = { x: (g(23).x + g(24).x) / 2, y: (g(23).y + g(24).y) / 2 };
    out.push({
      t: f.t,
      lKnee: 180 - angle(g(23), g(25), g(27)), rKnee: 180 - angle(g(24), g(26), g(28)), // flexion: 0 = straight
      lHip: 180 - angle(g(11), g(23), g(25)), rHip: 180 - angle(g(12), g(24), g(26)),
      trunk: (Math.atan2(Math.abs(sh.x - hp.x), hp.y - sh.y) * 180) / Math.PI, // lean from vertical
    });
  }
  return out;
}

/** Foot strikes: each ankle's lowest points (largest y), at least 0.18 s apart. */
export function footStrikes(tr: PoseTrack): number[] {
  const strikes: number[] = [];
  for (const ank of [27, 28]) {
    const ys = tr.frames.map((f) => (f.k && f.k[ank * 3 + 2] > 0.4 ? f.k[ank * 3 + 1] * tr.h : NaN));
    const valid = ys.filter(Number.isFinite);
    if (valid.length < 10) continue;
    const range = pct(valid, 95) - pct(valid, 5);
    if (range < 4) continue;
    let last = -1;
    for (let i = 2; i < ys.length - 2; i++) {
      const y = ys[i];
      if (!Number.isFinite(y)) continue;
      const win = ys.slice(i - 2, i + 3).filter(Number.isFinite);
      if (y === Math.max(...win) && y > pct(valid, 70)) {
        const t = tr.frames[i].t;
        if (last < 0 || t - last > 0.18) { strikes.push(t); last = t; }
      }
    }
  }
  return strikes.sort((a, b) => a - b);
}

/** Flat numbers (same names as the AiQ analysis where they overlap). */
export function measure(tr: PoseTrack, heightM: number | null): Record<string, number> {
  const m: Record<string, number> = {};
  const tracked = tr.frames.filter((f) => f.k).length;
  m.duration_s = +(tr.frames.length / tr.fps).toFixed(2);
  m.tracked_pct = tr.frames.length ? +((100 * tracked) / tr.frames.length).toFixed(1) : 0;
  const A = anglesOf(tr);
  if (A.length >= 8) {
    const rng = (xs: number[]) => +(pct(xs, 95) - pct(xs, 5)).toFixed(1);
    m.left_knee_range = rng(A.map((a) => a.lKnee));
    m.right_knee_range = rng(A.map((a) => a.rKnee));
    m.left_hip_range = rng(A.map((a) => a.lHip));
    m.right_hip_range = rng(A.map((a) => a.rHip));
    m.max_knee_drive = +Math.max(pct(A.map((a) => a.lHip), 95), pct(A.map((a) => a.rHip), 95)).toFixed(1);
    m.trunk_lean_deg = +median(A.map((a) => a.trunk)).toFixed(1);
    const big = Math.max(m.left_knee_range, m.right_knee_range);
    if (big > 10) m.knee_asym_pct = +((100 * Math.abs(m.left_knee_range - m.right_knee_range)) / big).toFixed(1);
  }
  // Speed: hip travel across the frame, scaled by body height when the athlete's height is known.
  const hips = tr.frames.flatMap((f) => (f.k && f.k[23 * 3 + 2] > 0.4 && f.k[24 * 3 + 2] > 0.4 ? [{ t: f.t, x: ((f.k[69] + f.k[72]) / 2) * tr.w }] : []));
  const bodies = tr.frames.flatMap((f) => (f.k ? [Math.max(f.k[27 * 3 + 1], f.k[28 * 3 + 1]) * tr.h - f.k[1] * tr.h] : [])).filter((x) => x > 0);
  if (hips.length >= 10 && bodies.length >= 5 && heightM) {
    const a = Math.floor(hips.length * 0.2), b = Math.ceil(hips.length * 0.8);
    const seg = hips.slice(a, b);
    const n = seg.length, mt = seg.reduce((s, p) => s + p.t, 0) / n, mx = seg.reduce((s, p) => s + p.x, 0) / n;
    const slope = seg.reduce((s, p) => s + (p.t - mt) * (p.x - mx), 0) / Math.max(1e-9, seg.reduce((s, p) => s + (p.t - mt) ** 2, 0));
    const bodyPx = median(bodies) * 1.07;
    m.speed_ms = +((Math.abs(slope) * heightM) / bodyPx).toFixed(2);
  }
  const S = footStrikes(tr);
  if (S.length >= 3) {
    m.steps = S.length;
    m.step_rate_hz = +((S.length - 1) / (S[S.length - 1] - S[0])).toFixed(2);
  }
  return m;
}

// ── drawing ────────────────────────────────────────────────────────────────
const SIDE = { l: '#FF7A00', r: '#2D9BFF', c: '#F4F8FF' } as const;
const JOINTS = [11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28];

/** Upper-body left/right pairs (MediaPipe): shoulders, elbows, wrists, hands, eyes, ears, mouth. */
const UPPER_PAIRS: [number, number][] = [[11, 12], [13, 14], [15, 16], [17, 18], [19, 20], [21, 22], [1, 4], [2, 5], [3, 6], [7, 8], [9, 10]];

/**
 * The tracker sometimes labels the upper body and the legs from opposite sides, so the
 * left shoulder→hip and right shoulder→hip lines cross (an X on the torso). When the
 * shoulder line points the opposite way to the hip line, swap the upper-body sides so
 * colours (and side angles) match the hips top to bottom.
 */
export function fixSides(k: number[]): number[] {
  const x = (i: number) => k[i * 3], y = (i: number) => k[i * 3 + 1], v = (i: number) => k[i * 3 + 2];
  if ([11, 12, 23, 24].some((i) => v(i) < 0.3)) return k;
  const sx = x(12) - x(11), sy = y(12) - y(11), hx = x(24) - x(23), hy = y(24) - y(23);
  const sl = Math.hypot(sx, sy), hl = Math.hypot(hx, hy);
  // Crossed torso: the two side lines (11→23, 12→24) intersect between shoulders and hips.
  const crossed = (() => {
    const d = (ax: number, ay: number, bx: number, by: number, cx: number, cy: number) => (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
    const d1 = d(x(11), y(11), x(23), y(23), x(12), y(12)), d2 = d(x(11), y(11), x(23), y(23), x(24), y(24));
    const d3 = d(x(12), y(12), x(24), y(24), x(11), y(11)), d4 = d(x(12), y(12), x(24), y(24), x(23), y(23));
    return d1 * d2 < 0 && d3 * d4 < 0;
  })();
  const opposite = sl > 1e-3 && hl > 1e-3 && (sx * hx + sy * hy) / (sl * hl) < -0.2;
  if (!crossed && !opposite) return k;
  const out = k.slice();
  for (const [a, b] of UPPER_PAIRS) {
    for (let q = 0; q < 3; q++) { out[a * 3 + q] = k[b * 3 + q]; out[b * 3 + q] = k[a * 3 + q]; }
  }
  return out;
}

/** Pose at any playback time: blends the two nearest tracked frames so the skeleton glides. */
export function poseAt(tr: PoseTrack, t: number): number[] | null {
  const n = tr.frames.length;
  if (!n) return null;
  const x = Math.max(0, Math.min(n - 1, t * tr.fps));
  const i = Math.floor(x), j = Math.min(n - 1, i + 1), u = x - i;
  const A0 = tr.frames[i]?.k, B0 = tr.frames[j]?.k;
  const A = A0 ? fixSides(A0) : A0, B = B0 ? fixSides(B0) : B0;
  if (!A) return B && u > 0.5 ? fixSides(B) : null;
  if (!B || u < 0.02) return fixSides(A);
  const out = new Array(A.length);
  for (let q = 0; q < A.length; q += 3) {
    out[q] = A[q] + (B[q] - A[q]) * u;
    out[q + 1] = A[q + 1] + (B[q + 1] - A[q + 1]) * u;
    out[q + 2] = Math.min(A[q + 2], B[q + 2]);
  }
  return fixSides(out);
}

/** Recent path of a landmark (for motion trails), oldest first. */
function trail(tr: PoseTrack, t: number, idx: number, secs: number): { x: number; y: number }[] {
  const out: { x: number; y: number }[] = [];
  const end = Math.round(t * tr.fps), start = Math.max(0, end - Math.round(secs * tr.fps));
  for (let i = start; i <= Math.min(end, tr.frames.length - 1); i++) {
    const k = tr.frames[i]?.k;
    if (k && k[idx * 3 + 2] > 0.45) out.push({ x: k[idx * 3], y: k[idx * 3 + 1] });
  }
  return out;
}

function pill(ctx: CanvasRenderingContext2D, x: number, y: number, text: string, color: string, fs: number, center = false) {
  ctx.font = `800 ${fs}px Inter, system-ui, sans-serif`;
  const w = ctx.measureText(text).width + fs * 0.9, h = fs * 1.55, r = h / 2;
  if (center) x -= w / 2;
  ctx.fillStyle = 'rgba(5,8,14,0.82)';
  ctx.beginPath(); ctx.roundRect(x, y - h / 2, w, h, r); ctx.fill();
  ctx.strokeStyle = color; ctx.lineWidth = Math.max(1.5, fs / 9); ctx.stroke();
  ctx.fillStyle = '#FFFFFF'; ctx.textBaseline = 'middle';
  ctx.fillText(text, x + fs * 0.45, y + 1);
  ctx.textBaseline = 'alphabetic';
}

/**
 * Bold, clean skeleton: outlined limbs (orange = left, blue = right), ringed joints,
 * knee-angle arcs with labels, trunk-lean line, and fading foot/hip trails.
 * Pass the track + time to get trails; k alone draws a single pose.
 */
export function drawPose(ctx: CanvasRenderingContext2D, k: number[], w: number, h: number, tr?: PoseTrack | null, t?: number) {
  const pt = (i: number) => ({ x: k[i * 3] * w, y: k[i * 3 + 1] * h, v: k[i * 3 + 2] });
  // sized to the screen, but never thicker than the athlete's own limbs
  const bp = bodyPx(k, h);
  const lw = Math.max(1.5, Math.min(Math.max(4, uiBase(w, h) / 120), bp ? bp / 28 : Infinity));
  const fs = Math.max(12, uiBase(w, h) / 46);
  const smallFig = bp > 0 && bp < 150;
  ctx.save();
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';

  // motion trails (feet + hips), fading out behind the athlete
  if (tr && t != null) {
    for (const [idx, col] of [[27, SIDE.l], [28, SIDE.r], [23, SIDE.c]] as const) {
      const path = trail(tr, t, idx, 0.6);
      for (let i = 1; i < path.length; i++) {
        const a = i / path.length;
        ctx.strokeStyle = col; ctx.globalAlpha = a * (idx === 23 ? 0.35 : 0.6); ctx.lineWidth = lw * (0.35 + 0.45 * a);
        ctx.beginPath(); ctx.moveTo(path[i - 1].x * w, path[i - 1].y * h); ctx.lineTo(path[i].x * w, path[i].y * h); ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
  }

  // limbs: dark outline first, then colour on top
  for (const pass of [0, 1]) {
    for (const [a, b, side] of BONES) {
      const A = pt(a), B = pt(b);
      if (A.v < 0.35 || B.v < 0.35) continue;
      ctx.strokeStyle = pass ? SIDE[side] : 'rgba(0,0,0,0.65)';
      ctx.lineWidth = pass ? lw : lw + Math.max(3, lw * 0.7);
      ctx.beginPath(); ctx.moveTo(A.x, A.y); ctx.lineTo(B.x, B.y); ctx.stroke();
    }
  }

  // trunk line + lean from vertical
  const sh = { x: (pt(11).x + pt(12).x) / 2, y: (pt(11).y + pt(12).y) / 2 }, hp = { x: (pt(23).x + pt(24).x) / 2, y: (pt(23).y + pt(24).y) / 2 };
  if (pt(11).v > 0.4 && pt(12).v > 0.4 && pt(23).v > 0.4 && pt(24).v > 0.4) {
    ctx.setLineDash([lw * 1.2, lw * 1.2]); ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = Math.max(2, lw * 0.45);
    ctx.beginPath(); ctx.moveTo(hp.x, hp.y); ctx.lineTo(hp.x, hp.y - Math.hypot(sh.x - hp.x, sh.y - hp.y)); ctx.stroke();
    ctx.setLineDash([]);
    ctx.strokeStyle = '#00E5FF'; ctx.lineWidth = lw * 0.8;
    ctx.beginPath(); ctx.moveTo(hp.x, hp.y); ctx.lineTo(sh.x, sh.y); ctx.stroke();
    const lean = Math.round((Math.atan2(Math.abs(sh.x - hp.x), hp.y - sh.y) * 180) / Math.PI);
    if (!smallFig) pill(ctx, sh.x + lw * 2, sh.y - fs * 1.2, `${lean}° lean`, '#00E5FF', fs * 0.85);
  }

  // joints: white core, coloured ring
  for (const i of JOINTS) {
    const p = pt(i);
    if (p.v < 0.35) continue;
    const col = i % 2 ? SIDE.l : SIDE.r;
    ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.beginPath(); ctx.arc(p.x, p.y, lw * 1.25, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#FFFFFF'; ctx.beginPath(); ctx.arc(p.x, p.y, lw * 0.8, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = col; ctx.lineWidth = Math.max(2, lw * 0.35); ctx.beginPath(); ctx.arc(p.x, p.y, lw * 0.8, 0, Math.PI * 2); ctx.stroke();
  }

  // knee angles: arc inside the joint + label
  for (const [hip, knee, ank, col] of smallFig ? [] : [[23, 25, 27, SIDE.l], [24, 26, 28, SIDE.r]] as const) {
    const a = pt(hip), b = pt(knee), c = pt(ank);
    if (a.v < 0.4 || b.v < 0.4 || c.v < 0.4) continue;
    const deg = Math.round(angle(a, b, c));
    const a1 = Math.atan2(a.y - b.y, a.x - b.x), a2 = Math.atan2(c.y - b.y, c.x - b.x);
    let d = a2 - a1; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
    ctx.fillStyle = col; ctx.globalAlpha = 0.22;
    ctx.beginPath(); ctx.moveTo(b.x, b.y); ctx.arc(b.x, b.y, lw * 4.5, a1, a1 + d, d < 0); ctx.closePath(); ctx.fill();
    ctx.globalAlpha = 1; ctx.strokeStyle = col; ctx.lineWidth = Math.max(2, lw * 0.4);
    ctx.beginPath(); ctx.arc(b.x, b.y, lw * 4.5, a1, a1 + d, d < 0); ctx.stroke();
    const m = a1 + d / 2; // label sits outside the angle, opposite its middle
    pill(ctx, b.x - Math.cos(m) * (lw * 5 + fs * 1.6), b.y - Math.sin(m) * (lw * 5 + fs * 0.9), `${deg}°`, col, fs, true);
  }
  ctx.restore();
}

/** Nearest tracked frame to a playback time. */
export function frameAt(tr: PoseTrack, t: number): PoseFrame | null {
  if (!tr.frames.length) return null;
  const i = Math.min(tr.frames.length - 1, Math.max(0, Math.round(t * tr.fps)));
  return tr.frames[i];
}
