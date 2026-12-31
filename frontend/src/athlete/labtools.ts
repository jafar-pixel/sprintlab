import { bodyPx, uiBase } from './drawScale';
// SprintLab features for the Studio: centre of mass, speed curve, sprint timing
// (static / flying start, LTR / RTL) and the Body / Neon / Skeleton view styles.
// Pure maths is unit tested; drawing works on the Studio canvas (normalized coords).

import { fixSides, poseAt } from './pose';
import type { PoseTrack } from './pose';

type Pt = { x: number; y: number };
const at = (k: number[], i: number) => ({ x: k[i * 3], y: k[i * 3 + 1], v: k[i * 3 + 2] });
const mid = (a: Pt, b: Pt) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const lerp = (a: Pt, b: Pt, f: number) => ({ x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f });

// ── centre of mass (Dempster segment masses; segment CoM along proximal→distal) ──
export function comOf(k0: number[] | null | undefined): Pt | null {
  if (!k0) return null;
  const k = fixSides(k0);
  const need = [0, 11, 12, 23, 24, 25, 26, 27, 28];
  if (need.some((i) => at(k, i).v < 0.3)) return null;
  const P = (i: number) => at(k, i);
  const sh = mid(P(11), P(12)), hp = mid(P(23), P(24));
  const segs: [Pt, number][] = [
    [lerp(P(0), sh, 0.5), 0.081],             // head + neck
    [lerp(sh, hp, 0.5), 0.497],                // trunk
    [lerp(P(23), P(25), 0.433), 0.1], [lerp(P(24), P(26), 0.433), 0.1], // thighs
    [lerp(P(25), P(27), 0.606), 0.061], [lerp(P(26), P(28), 0.606), 0.061], // shank + foot
  ];
  for (const [s, e, w, m] of [[11, 13, 15, 0.028], [12, 14, 16, 0.028]] as const) {
    if (at(k, s).v > 0.3 && at(k, e).v > 0.3) segs.push([lerp(P(s), P(e), 0.436), m]);
    if (at(k, e).v > 0.3 && at(k, w).v > 0.3) segs.push([lerp(P(e), P(w), 0.682), 0.022]);
  }
  const tot = segs.reduce((a, [, m]) => a + m, 0);
  return { x: segs.reduce((a, [p, m]) => a + p.x * m, 0) / tot, y: segs.reduce((a, [p, m]) => a + p.y * m, 0) / tot };
}

/** CoM per tracked frame (null where the body isn't visible). */
export function comSeries(tr: PoseTrack): (Pt | null)[] {
  return tr.frames.map((f) => comOf(f.k));
}

/**
 * Horizontal speed of the centre of mass per frame (smoothed). In m/s when a scale
 * (metres per pixel) is known, otherwise in body heights per second.
 */
export function speedSeries(tr: PoseTrack, mPerPx: number | null): { t: number; v: number | null }[] {
  const c = comSeries(tr);
  const raw = c.map((p, i) => {
    const a = c[i - 2], b = c[i + 2];
    if (!p || !a || !b) return null;
    const dx = Math.abs(b.x - a.x) * tr.w;
    return (dx / (4 / tr.fps)) * (mPerPx ?? 1 / tr.h);
  });
  return raw.map((_, i) => {
    const w = raw.slice(Math.max(0, i - 2), i + 3).filter((x): x is number => x != null);
    return { t: tr.frames[i].t, v: w.length >= 3 ? w.reduce((a, b) => a + b, 0) / w.length : null };
  });
}

// ── sprint timing ──────────────────────────────────────────────────────────
export type Dir = 'ltr' | 'rtl';
export interface Timing { mode: 'static' | 'flying'; dir: Dir | 'auto'; startX: number | null; finishX: number | null; meters: number | null; reaction: number }
export const EMPTY_TIMING: Timing = { mode: 'flying', dir: 'auto', startX: null, finishX: null, meters: null, reaction: 0 };

export function autoDir(tr: PoseTrack): Dir {
  const c = comSeries(tr).filter((p): p is Pt => !!p);
  if (c.length < 4) return 'ltr';
  return c[c.length - 1].x >= c[0].x ? 'ltr' : 'rtl';
}

/** First time the centre of mass passes a vertical line (normalized x), interpolated between frames. */
export function crossing(tr: PoseTrack, x: number, dir: Dir): number | null {
  const c = comSeries(tr);
  const s = dir === 'ltr' ? 1 : -1;
  for (let i = 1; i < c.length; i++) {
    const a = c[i - 1], b = c[i];
    if (!a || !b) continue;
    if (s * (a.x - x) < 0 && s * (b.x - x) >= 0) {
      const f = (x - a.x) / (b.x - a.x || 1e-9);
      return tr.frames[i - 1].t + f * (tr.frames[i].t - tr.frames[i - 1].t);
    }
  }
  return null;
}

/** First movement for a static start: CoM moves more than 1.5% of the frame from where it began. */
export function firstMovement(tr: PoseTrack): number | null {
  const c = comSeries(tr);
  const i0 = c.findIndex((p) => !!p);
  if (i0 < 0) return null;
  const p0 = c[i0]!;
  const d = (p: Pt | null) => (p ? Math.hypot(p.x - p0.x, p.y - p0.y) : 0);
  for (let i = i0 + 1; i < c.length; i++) {
    if (d(c[i]) > 0.015) {
      // walk back to where the movement really began
      let j = i;
      while (j > i0 + 1 && d(c[j - 1]) > 0.002) j--;
      return tr.frames[j - 1].t;
    }
  }
  return null;
}

export interface TimingResult { dir: Dir; start: number | null; finish: number | null; time: number | null; speed: number | null }
export function timingOf(tr: PoseTrack, tm: Timing): TimingResult {
  const dir = tm.dir === 'auto' ? autoDir(tr) : tm.dir;
  const finish = tm.finishX != null ? crossing(tr, tm.finishX, dir) : null;
  const start = tm.mode === 'static' ? firstMovement(tr) : tm.startX != null ? crossing(tr, tm.startX, dir) : null;
  const time = start != null && finish != null && finish > start ? +(finish - start + (tm.mode === 'static' ? tm.reaction : 0)).toFixed(3) : null;
  const speed = time && tm.meters ? +(tm.meters / time).toFixed(2) : null;
  return { dir, start, finish, time, speed };
}

// ── view styles: ported from SprintLab's PoseOverlay (same colours and segment sizes) ──
export type ViewMode = 'video' | 'skeleton' | 'body' | 'neon' | 'grad' | 'analytics' | 'bio';
export const VIEW_MODES: { id: ViewMode; label: string }[] = [
  { id: 'video', label: 'Video' }, { id: 'skeleton', label: 'Skeleton' }, { id: 'body', label: 'Body' }, { id: 'neon', label: 'Neon' },
  { id: 'grad', label: 'Grad' }, { id: 'analytics', label: 'Analytics' }, { id: 'bio', label: 'Bio' },
];
/** Modes that hide the video and show the figure on a dark stage (as in SprintLab). */
export const darkStage = (m: ViewMode) => m !== 'video' && m !== 'analytics';

type P = { x: number; y: number } | null;

/** Draw the figure in one of SprintLab's styles. k = MediaPipe landmarks (normalized). */
export function drawStyled(ctx: CanvasRenderingContext2D, k0: number[], W: number, H: number, mode: ViewMode) {
  const k = fixSides(k0);
  // SprintLab sizes are for a ~640 px picture with a person ~420 px tall: scale to the figure itself
  const bp = bodyPx(k0, H);
  const sc = bp ? Math.max(0.08, bp / 420) : Math.max(1, uiBase(W, H) / 640);
  const vis = (i: number) => k[i * 3 + 2] >= 0.3;
  const get = (i: number): P => (vis(i) ? { x: k[i * 3] * W, y: k[i * 3 + 1] * H } : null);
  const lSho = get(11), rSho = get(12), lElb = get(13), rElb = get(14), lWri = get(15), rWri = get(16);
  const lHip = get(23), rHip = get(24), lKne = get(25), rKne = get(26), lAnk = get(27), rAnk = get(28);
  const lHeel = get(29), rHeel = get(30), lToe = get(31), rToe = get(32), nose = get(0);
  const shoMid = lSho && rSho ? { x: (lSho.x + rSho.x) / 2, y: (lSho.y + rSho.y) / 2 } : null;
  const hipMid = lHip && rHip ? { x: (lHip.x + rHip.x) / 2, y: (lHip.y + rHip.y) / 2 } : null;
  ctx.save();

  if (mode === 'analytics') {
    // Kinovea-style over video: left blue, right red, centre white, every landmark dotted
    const L = new Set([11, 13, 15, 17, 19, 21, 23, 25, 27, 29, 31]), R = new Set([12, 14, 16, 18, 20, 22, 24, 26, 28, 30, 32]);
    const CON: [number, number][] = [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24], [23, 25], [25, 27], [27, 29], [29, 31], [27, 31], [24, 26], [26, 28], [28, 30], [30, 32], [28, 32]];
    for (const [a, b] of CON) {
      const pa = get(a), pb = get(b);
      if (!pa || !pb) continue;
      ctx.strokeStyle = L.has(a) && L.has(b) ? '#3b82f6' : R.has(a) && R.has(b) ? '#ef4444' : 'rgba(255,255,255,0.85)';
      ctx.lineWidth = 2.5 * sc; ctx.beginPath(); ctx.moveTo(pa.x, pa.y); ctx.lineTo(pb.x, pb.y); ctx.stroke();
    }
    for (const i of [0, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32]) {
      const q = get(i);
      if (!q) continue;
      ctx.beginPath(); ctx.arc(q.x, q.y, 5 * sc, 0, Math.PI * 2);
      ctx.fillStyle = L.has(i) ? '#3b82f6' : R.has(i) ? '#ef4444' : '#ffffff'; ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.5)'; ctx.lineWidth = 1; ctx.stroke();
    }
    ctx.restore();
    return;
  }

  const seg = (pa: P, pb: P, hw0: number, fill: string, stroke: string, sw: number) => {
    if (!pa || !pb) return;
    const hw = hw0 * sc, dx = pb.x - pa.x, dy = pb.y - pa.y, len = Math.hypot(dx, dy);
    if (len < 2) return;
    ctx.save(); ctx.translate((pa.x + pb.x) / 2, (pa.y + pb.y) / 2); ctx.rotate(Math.atan2(dy, dx));
    ctx.beginPath(); ctx.ellipse(0, 0, len / 2 + hw * 0.35, hw, 0, 0, Math.PI * 2);
    ctx.fillStyle = fill; ctx.fill(); ctx.strokeStyle = stroke; ctx.lineWidth = sw * sc; ctx.stroke(); ctx.restore();
  };
  const segNeon = (pa: P, pb: P, hw0: number, color: string) => {
    if (!pa || !pb) return;
    const hw = hw0 * sc, dx = pb.x - pa.x, dy = pb.y - pa.y, len = Math.hypot(dx, dy);
    if (len < 2) return;
    ctx.save(); ctx.translate((pa.x + pb.x) / 2, (pa.y + pb.y) / 2); ctx.rotate(Math.atan2(dy, dx));
    ctx.shadowColor = color; ctx.shadowBlur = 22 * sc;
    ctx.beginPath(); ctx.ellipse(0, 0, len / 2 + hw * 0.35, hw, 0, 0, Math.PI * 2); ctx.fillStyle = color + 'bb'; ctx.fill();
    ctx.shadowBlur = 8 * sc;
    ctx.beginPath(); ctx.ellipse(0, 0, (len / 2 + hw * 0.35) * 0.6, hw * 0.4, 0, 0, Math.PI * 2); ctx.fillStyle = '#ffffffaa'; ctx.fill();
    ctx.restore();
  };
  const segGrad = (pa: P, pb: P, hw0: number, color: string, hi: string) => {
    if (!pa || !pb) return;
    const hw = hw0 * sc, dx = pb.x - pa.x, dy = pb.y - pa.y, len = Math.hypot(dx, dy);
    if (len < 2) return;
    ctx.save(); ctx.translate((pa.x + pb.x) / 2, (pa.y + pb.y) / 2); ctx.rotate(Math.atan2(dy, dx));
    const g = ctx.createLinearGradient(0, -hw, 0, hw);
    g.addColorStop(0, color + '55'); g.addColorStop(0.3, color); g.addColorStop(0.48, hi); g.addColorStop(0.52, hi); g.addColorStop(0.7, color); g.addColorStop(1, color + '55');
    ctx.beginPath(); ctx.ellipse(0, 0, len / 2 + hw * 0.35, hw, 0, 0, Math.PI * 2); ctx.fillStyle = g; ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.4)'; ctx.lineWidth = 1; ctx.stroke(); ctx.restore();
  };
  // Same segment list and widths for every body-type mode
  const each = (f: (a: P, b: P, hw: number, part: 'b' | 'l' | 'r') => void) => {
    f(rHip, rKne, 8, 'r'); f(rKne, rAnk, 6, 'r'); f(rHeel, rToe, 3, 'r'); f(rSho, rElb, 6, 'b');
    f(rElb, rWri, 5, 'b'); f(lSho, rSho, 5, 'b'); f(lHip, rHip, 5, 'b'); f(shoMid, hipMid, 11, 'b');
    f(lHip, lKne, 8, 'l'); f(lKne, lAnk, 6, 'l'); f(lHeel, lToe, 3, 'l'); f(lSho, lElb, 6, 'b'); f(lElb, lWri, 5, 'b');
  };
  const dot = (q: P, r: number, fill: string, stroke?: string, sw = 1) => {
    if (!q) return;
    ctx.beginPath(); ctx.arc(q.x, q.y, r * sc, 0, Math.PI * 2); ctx.fillStyle = fill; ctx.fill();
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = sw * sc; ctx.stroke(); }
  };

  if (mode === 'body') {
    const C = { b: '#3b82f6', l: '#10b981', r: '#06b6d4' }, S = 'rgba(0,0,0,0.75)';
    each((a, b, hw, part) => seg(a, b, hw, C[part], S, 1.5));
    dot(lWri, 4, C.b, S, 1.5); dot(rWri, 4, C.b, S, 1.5); dot(nose, 11, C.b, S, 1.5);
  } else if (mode === 'neon') {
    const C = { b: '#00e5ff', l: '#b2ff00', r: '#ff00e5' };
    each((a, b, hw, part) => segNeon(a, b, hw, C[part]));
    for (const w of [lWri, rWri, nose]) {
      if (!w) continue;
      ctx.save(); ctx.shadowColor = C.b; ctx.shadowBlur = 20 * sc;
      ctx.beginPath(); ctx.arc(w.x, w.y, (w === nose ? 11 : 4) * sc, 0, Math.PI * 2); ctx.fillStyle = C.b + 'bb'; ctx.fill(); ctx.restore();
    }
  } else if (mode === 'grad') {
    const C = { b: ['#3b82f6', '#93c5fd'], l: ['#10b981', '#6ee7b7'], r: ['#06b6d4', '#67e8f9'] } as const;
    each((a, b, hw, part) => segGrad(a, b, hw, C[part][0], C[part][1]));
    dot(lWri, 4, C.b[1], 'rgba(0,0,0,0.45)'); dot(rWri, 4, C.b[1], 'rgba(0,0,0,0.45)');
    if (nose) {
      const g = ctx.createRadialGradient(nose.x - 4 * sc, nose.y - 4 * sc, sc, nose.x, nose.y, 11 * sc);
      g.addColorStop(0, C.b[1]); g.addColorStop(1, C.b[0] + '88');
      ctx.beginPath(); ctx.arc(nose.x, nose.y, 11 * sc, 0, Math.PI * 2); ctx.fillStyle = g; ctx.fill();
    }
  } else if (mode === 'bio') {
    const C = { b: '#f1f5f9', l: '#f59e0b', r: '#38bdf8' }, S = 'rgba(0,0,0,0.85)', k2 = 1.15;
    each((a, b, hw, part) => seg(a, b, Math.round(hw * k2), C[part], S, 2.5));
    dot(lWri, 5, C.b, S, 2.5); dot(rWri, 5, C.b, S, 2.5); dot(nose, Math.round(11 * k2), C.b, S, 2.5);
  }
  ctx.restore();
}

/** SprintLab-style measuring grid: every 10% of the frame, stronger every 50%. */
export function drawGrid(ctx: CanvasRenderingContext2D, W: number, H: number) {
  ctx.save();
  for (let i = 1; i < 10; i++) {
    ctx.strokeStyle = i === 5 ? 'rgba(0,229,255,0.45)' : 'rgba(255,255,255,0.16)';
    ctx.lineWidth = i === 5 ? 1.5 : 1;
    ctx.beginPath(); ctx.moveTo((W * i) / 10, 0); ctx.lineTo((W * i) / 10, H); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, (H * i) / 10); ctx.lineTo(W, (H * i) / 10); ctx.stroke();
  }
  ctx.restore();
}

/** Centre of mass marker with its recent path. */
export function drawCoM(ctx: CanvasRenderingContext2D, tr: PoseTrack, t: number, W: number, H: number) {
  const k = poseAt(tr, t);
  const c = comOf(k);
  const fs = Math.max(10, uiBase(W, H) / 70);
  ctx.save();
  const end = Math.round(t * tr.fps), start = Math.max(0, end - Math.round(tr.fps * 1));
  let prev: Pt | null = null;
  for (let i = start; i <= Math.min(end, tr.frames.length - 1); i++) {
    const q = comOf(tr.frames[i]?.k);
    if (q && prev) { ctx.strokeStyle = `rgba(200,120,255,${0.15 + 0.7 * ((i - start) / (end - start + 1))})`; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(prev.x * W, prev.y * H); ctx.lineTo(q.x * W, q.y * H); ctx.stroke(); }
    prev = q;
  }
  if (c) {
    const x = c.x * W, y = c.y * H, r = fs * 0.75;
    ctx.fillStyle = '#C878FF'; ctx.strokeStyle = '#FFFFFF'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(x, y - r); ctx.lineTo(x + r, y); ctx.lineTo(x, y + r); ctx.lineTo(x - r, y); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.font = `800 ${fs * 0.8}px Inter, sans-serif`; ctx.fillStyle = '#E6C6FF'; ctx.fillText('CoM', x + r + 4, y + fs * 0.3);
  }
  ctx.restore();
}

/** Start (green) and finish (red) lines for sprint timing. */
export function drawGates(ctx: CanvasRenderingContext2D, tm: Timing, W: number, H: number, res: TimingResult | null, groundY: number | null = null) {
  // No lines through the picture: each gate is a marker on the ground (on the lane when it is set),
  // joined by one horizontal line — the same line the athlete runs along.
  const fs = Math.max(11, uiBase(W, H) / 60);
  const y = (groundY ?? 0.92) * H;
  ctx.save();
  const mark = (x: number, col: string, label: string) => {
    const px = x * W;
    ctx.fillStyle = col; ctx.strokeStyle = 'rgba(0,0,0,0.7)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(px, y); ctx.lineTo(px - fs * 0.6, y - fs * 1.1); ctx.lineTo(px + fs * 0.6, y - fs * 1.1); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.font = `800 ${fs}px Inter, sans-serif`;
    const w = ctx.measureText(label).width + fs;
    const ty = y - fs * 2.6;
    ctx.fillStyle = 'rgba(5,8,14,0.85)'; ctx.fillRect(px - w / 2, ty - fs * 0.8, w, fs * 1.6);
    ctx.fillStyle = col; ctx.textAlign = 'center'; ctx.fillText(label, px, ty + fs * 0.35); ctx.textAlign = 'start';
  };
  const xs = [tm.mode === 'flying' ? tm.startX : null, tm.finishX].filter((x): x is number => x != null);
  if (xs.length === 2) {
    ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(xs[0] * W, y); ctx.lineTo(xs[1] * W, y); ctx.stroke();
  }
  if (tm.mode === 'flying' && tm.startX != null) mark(tm.startX, '#34C759', res?.start != null ? `START ${res.start.toFixed(2)} s` : 'START');
  if (tm.finishX != null) mark(tm.finishX, '#FF3B30', res?.finish != null ? `FINISH ${res.finish.toFixed(2)} s` : 'FINISH');
  ctx.restore();
}
