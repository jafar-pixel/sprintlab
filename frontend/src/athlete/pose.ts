// On-phone pose tracking (Google MediaPipe Pose Landmarker, runs in the browser).
// The athlete films → the skeleton and joint angles appear right away on the phone,
// and the numbers are saved as data. AiQ re-checks later with the stronger model.

import type { PoseLandmarker as PL } from '@mediapipe/tasks-vision';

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
export interface PoseTrack { fps: number; w: number; h: number; frames: PoseFrame[]; model: string }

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
      baseOptions: { modelAssetPath: model, delegate }, runningMode: 'VIDEO', numPoses: 3,
      minPoseDetectionConfidence: 0.4, minPosePresenceConfidence: 0.4, minTrackingConfidence: 0.4,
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

/** Run pose on a whole clip (Blob or URL). Steps frame by frame by seeking, so timing is exact. */
export function trackClip(src: Blob | string, onProgress?: (p: number) => void): Promise<PoseTrack> {
  const run = queue.then(() => trackOne(src, onProgress), () => trackOne(src, onProgress));
  queue = run.catch(() => undefined);
  return run;
}

async function trackOne(src: Blob | string, onProgress?: (p: number) => void): Promise<PoseTrack> {
  try {
    return await trackOnce(src, onProgress);
  } catch (e) {
    // A broken graph stays broken: rebuild the engine once and retry.
    if (/timestamp|graph|calculator/i.test((e as Error).message)) {
      try { (await landmarker)?.close(); } catch { /* ignore */ }
      landmarker = null;
      return await trackOnce(src, onProgress);
    }
    throw e;
  }
}

async function trackOnce(src: Blob | string, onProgress?: (p: number) => void): Promise<PoseTrack> {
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
    const fps = dur <= 12 ? 30 : dur <= 30 ? 15 : 8;
    const n = Math.min(Math.floor(dur * fps), 900);
    const frames: PoseFrame[] = [];
    let prev: { x: number; y: number } | null = null;
    for (let i = 0; i < n; i++) {
      const t = i / fps;
      v.currentTime = Math.min(t, dur - 0.001);
      await new Promise<void>((ok) => { v.onseeked = () => ok(); });
      const ts = Math.max(clock + 1, base + Math.round(t * 1000));
      clock = ts;
      const res = lm.detectForVideo(v, ts);
      const people = (res.landmarks ?? []) as Pt[][];
      const pick = choosePerson(people, prev);
      if (pick >= 0) {
        const p = people[pick];
        prev = hipMid(p);
        frames.push({ t: +t.toFixed(3), k: p.flatMap((q) => [+q.x.toFixed(4), +q.y.toFixed(4), +(q.visibility ?? 1).toFixed(2)]) });
      } else frames.push({ t: +t.toFixed(3), k: null });
      if (i % 5 === 0) onProgress?.(i / n);
    }
    onProgress?.(1);
    return { fps, w: v.videoWidth, h: v.videoHeight, frames, model: `mediapipe-pose-full@${MP_VERSION}` };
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
    const g = (i: number) => P(f.k!, i, tr.w, tr.h);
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
export function drawPose(ctx: CanvasRenderingContext2D, k: number[], w: number, h: number) {
  const pt = (i: number) => ({ x: k[i * 3] * w, y: k[i * 3 + 1] * h, v: k[i * 3 + 2] });
  const lw = Math.max(2, w / 260);
  ctx.lineCap = 'round';
  for (const [a, b, side] of BONES) {
    const A = pt(a), B = pt(b);
    if (A.v < 0.35 || B.v < 0.35) continue;
    ctx.strokeStyle = side === 'l' ? '#FF7A00' : side === 'r' ? '#2D9BFF' : '#E8F4FF';
    ctx.lineWidth = lw;
    ctx.shadowColor = ctx.strokeStyle; ctx.shadowBlur = lw * 2;
    ctx.beginPath(); ctx.moveTo(A.x, A.y); ctx.lineTo(B.x, B.y); ctx.stroke();
  }
  ctx.shadowBlur = 0;
  for (const i of [11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28, 31, 32]) {
    const p = pt(i);
    if (p.v < 0.35) continue;
    ctx.fillStyle = '#EAF5FF';
    ctx.beginPath(); ctx.arc(p.x, p.y, lw * 1.4, 0, Math.PI * 2); ctx.fill();
  }
  // Knee angles where the athlete can see them.
  ctx.font = `600 ${Math.max(11, w / 55)}px Inter, sans-serif`;
  for (const [hip, knee, ank, col] of [[23, 25, 27, '#FF7A00'], [24, 26, 28, '#2D9BFF']] as const) {
    const a = pt(hip), b = pt(knee), c = pt(ank);
    if (a.v < 0.4 || b.v < 0.4 || c.v < 0.4) continue;
    const deg = Math.round(angle(a, b, c));
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fillRect(b.x + 8, b.y - 12, ctx.measureText(`${deg}°`).width + 8, 18);
    ctx.fillStyle = col;
    ctx.fillText(`${deg}°`, b.x + 12, b.y + 2);
  }
}

/** Nearest tracked frame to a playback time. */
export function frameAt(tr: PoseTrack, t: number): PoseFrame | null {
  if (!tr.frames.length) return null;
  const i = Math.min(tr.frames.length - 1, Math.max(0, Math.round(t * tr.fps)));
  return tr.frames[i];
}
