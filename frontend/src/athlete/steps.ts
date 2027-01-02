// Footsteps, measured: a step is a foot that is PLANTED (still on the ground) after it travelled.
// 1. Clean the pose track: repeated video frames, impossible poses, one-frame jumps and
//    left/right leg label swaps are removed or fixed, short gaps are filled.
// 2. Find, per foot, the frames where it stands still at ground level (stance).
// 3. Each stance after the foot moved is one step: touchdown = first planted frame,
//    contact time = how long it stays planted, position = the median foot spot while planted.
// 4. Each step says if its distance can be trusted (side-on, same distance from the camera).
import type { PoseTrack } from './pose';
import { detectContacts } from '../components/dashboard/useSprintMetrics';

export interface CleanReport { frames: number; dupes: number; rejected: number; swaps: number; filled: number }

const LEG_L = [25, 27, 29, 31], LEG_R = [26, 28, 30, 32];
const vis = (k: number[], i: number) => k[i * 3 + 2] ?? 0;
const med = (xs: number[]) => { if (!xs.length) return NaN; const s = [...xs].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };

/** Foot point (ankle, heel, toe average; lowest y) in pixels, or null. */
export function footPx(k: number[] | null | undefined, side: 'L' | 'R', w: number, h: number): { x: number; y: number } | null {
  if (!k) return null;
  const ids = side === 'L' ? [27, 29, 31] : [28, 30, 32];
  const ok = ids.filter((i) => vis(k, i) > 0.3);
  if (!ok.length) return null;
  return { x: (ok.reduce((a, i) => a + k[i * 3], 0) / ok.length) * w, y: Math.max(...ok.map((i) => k[i * 3 + 1])) * h };
}
const hipPx = (k: number[], w: number, h: number) => (vis(k, 23) > 0.3 && vis(k, 24) > 0.3 ? { x: ((k[69] + k[72]) / 2) * w, y: ((k[70] + k[73]) / 2) * h } : null);
/** Body height in px for one frame: nose (or shoulders) to the lowest foot. */
function heightPx(k: number[], w: number, h: number): number | null {
  const fl = footPx(k, 'L', w, h), fr = footPx(k, 'R', w, h);
  const fy = Math.max(fl?.y ?? -1, fr?.y ?? -1);
  if (fy < 0) return null;
  if (vis(k, 0) > 0.3) { const v = fy - k[1] * h; return v > 0 ? v * 1.07 : null; }
  if (vis(k, 11) > 0.3 && vis(k, 12) > 0.3) { const v = fy - ((k[34] + k[37]) / 2) * h; return v > 0 ? v * 1.22 : null; }
  return null;
}

function swapLegs(k: number[]): number[] {
  const o = k.slice();
  LEG_L.forEach((a, j) => { const b = LEG_R[j]; for (let q = 0; q < 3; q++) { o[a * 3 + q] = k[b * 3 + q]; o[b * 3 + q] = k[a * 3 + q]; } });
  return o;
}

/** A pose track with bad frames removed and leg labels made continuous. */
/** upright: false for lifts and floor work (lying, legs up, only part of the body in view), where the running checks would throw good frames away. */
export function cleanTrack(tr: PoseTrack, { upright = true }: { upright?: boolean } = {}): { tr: PoseTrack; report: CleanReport } {
  const { w, h } = tr;
  const n = tr.frames.length;
  const ks: (number[] | null)[] = tr.frames.map((f) => (f.k && f.k.length >= 99 ? f.k : null));
  const rep: CleanReport = { frames: n, dupes: 0, rejected: 0, swaps: 0, filled: 0 };

  // 1. Repeated frames: the video gave the same picture twice (variable frame rate). Not a new moment.
  for (let i = n - 1; i > 0; i--) {
    const a = tr.frames[i].k, b = tr.frames[i - 1].k;
    if (a && b && a.length === b.length && a.every((v, j) => Math.abs(v - b[j]) < 1e-6)) { ks[i] = null; rep.dupes++; }
  }
  // 2. Impossible poses: feet above the hips, or legs far shorter / longer than usual.
  const legs = ks.map((k) => {
    if (!k) return NaN;
    const hp = hipPx(k, w, h), fl = footPx(k, 'L', w, h), fr = footPx(k, 'R', w, h);
    if (!hp || (!fl && !fr)) return NaN;
    return Math.max(fl?.y ?? -Infinity, fr?.y ?? -Infinity) - hp.y;
  });
  const legMed = med(legs.filter((x) => x > 0));
  if (upright) ks.forEach((k, i) => {
    if (!k) return;
    const L = legs[i];
    const hp = hipPx(k, w, h);
    const feetAbove = hp && [footPx(k, 'L', w, h), footPx(k, 'R', w, h)].some((f) => f && f.y < hp.y);
    if (!Number.isFinite(L) || L <= 0 || feetAbove || (Number.isFinite(legMed) && (L < 0.45 * legMed || L > 1.8 * legMed))) { ks[i] = null; rep.rejected++; }
  });
  // 3. One-frame jumps: a frame far from both neighbours while they agree (another person / glitch).
  for (let i = 1; i < n - 1; i++) {
    const a = ks[i - 1], b = ks[i], c = ks[i + 1];
    if (!a || !b || !c) continue;
    const pa = hipPx(a, w, h), pb = hipPx(b, w, h), pc = hipPx(c, w, h);
    const H = heightPx(b, w, h) ?? legMed * 2;
    if (!pa || !pb || !pc || !(H > 0)) continue;
    const d = (p: { x: number; y: number }, q: { x: number; y: number }) => Math.hypot(p.x - q.x, p.y - q.y);
    if (d(pa, pb) > 0.25 * H && d(pb, pc) > 0.25 * H && d(pa, pc) < 0.15 * H) { ks[i] = null; rep.rejected++; }
  }
  // 4. Leg labels: keep each leg on its own path (the tracker swaps left and right, mostly side-on).
  let prev: number[] | null = null, prevI = -99, prev2: number[] | null = null, prev2I = -99;
  for (let i = 0; i < n; i++) {
    const k = ks[i];
    if (!k) continue;
    if (prev && i - prevI <= Math.max(3, Math.round(tr.fps * 0.1))) {
      const pred = (side: 'L' | 'R') => {
        const p1 = footPx(prev, side, w, h); if (!p1) return null;
        const p0 = prev2 && prevI - prev2I <= Math.max(3, Math.round(tr.fps * 0.1)) ? footPx(prev2, side, w, h) : null;
        if (!p0) return p1;
        const g = (i - prevI) / (prevI - prev2I);
        return { x: p1.x + (p1.x - p0.x) * g, y: p1.y + (p1.y - p0.y) * g };
      };
      const PL = pred('L'), PR = pred('R'), L = footPx(k, 'L', w, h), R = footPx(k, 'R', w, h);
      if (PL && PR && L && R) {
        const d = (p: { x: number; y: number }, q: { x: number; y: number }) => Math.hypot(p.x - q.x, p.y - q.y);
        const same = d(L, PL) + d(R, PR), cross = d(L, PR) + d(R, PL);
        if (cross < 0.6 * same) { ks[i] = swapLegs(k); rep.swaps++; }
      }
    }
    prev2 = prev; prev2I = prevI; prev = ks[i]; prevI = i;
  }
  // 5. Fill gaps of up to 3 frames between good frames (straight line).
  let last = -1;
  for (let i = 0; i < n; i++) {
    if (!ks[i]) continue;
    const gap = i - last - 1;
    if (last >= 0 && gap > 0 && gap <= Math.max(3, Math.round(tr.fps * 0.1))) {
      const A = ks[last]!, B = ks[i]!;
      for (let j = 1; j <= gap; j++) {
        const u = j / (gap + 1);
        ks[last + j] = A.map((v, q) => (q % 3 === 2 ? Math.min(v, B[q]) * 0.95 : v + (B[q] - v) * u));
        rep.filled++;
      }
    }
    last = i;
  }
  return { tr: { ...tr, frames: tr.frames.map((f, i) => ({ t: f.t, k: ks[i] })) }, report: rep };
}

export interface Plant { side: 'L' | 'R'; a: number; b: number; x: number; y: number; H: number; moved: number | null }

/** Stance phases per foot: frames where the foot is still and at ground level. */
export function plantsOf(tr: PoseTrack): Plant[] {
  const { w, h, fps } = tr;
  const n = tr.frames.length;
  const Hraw = tr.frames.map((f) => (f.k ? heightPx(f.k, w, h) : null));
  const win = Math.max(3, Math.round(fps * 0.5));
  const Hloc = Hraw.map((_, i) => med(Hraw.slice(Math.max(0, i - win), i + win + 1).filter((x): x is number => x != null && x > 0)));
  const feet = { L: tr.frames.map((f) => footPx(f.k, 'L', w, h)), R: tr.frames.map((f) => footPx(f.k, 'R', w, h)) };
  const gw = Math.max(2, Math.round(fps * 0.2)); // ground level nearby (it changes when the athlete comes closer)
  const ground = tr.frames.map((_, i) => {
    let g = -Infinity;
    for (let j = Math.max(0, i - gw); j <= Math.min(n - 1, i + gw); j++) g = Math.max(g, feet.L[j]?.y ?? -Infinity, feet.R[j]?.y ?? -Infinity);
    return g;
  });
  const out: Plant[] = [];
  for (const side of ['L', 'R'] as const) {
    const F = feet[side];
    const k = Math.max(1, Math.round(fps / 60)); // speed over ±1/60 s, whatever the frame rate
    const planted = F.map((p, i) => {
      const a = F[i - k], b = F[i + k], H = Hloc[i];
      if (!p || !a || !b || !(H > 0)) return null; // unknown
      const speed = Math.hypot(b.x - a.x, b.y - a.y) / ((2 * k) / fps) / H; // body heights per second
      return speed < 0.9 && p.y >= ground[i] - 0.06 * H;
    });
    // runs of planted frames (a single wobbling frame inside a stance doesn't break it)
    let i = 0;
    while (i < n) {
      if (planted[i] !== true) { i++; continue; }
      let b = i;
      while (b + 1 < n && (planted[b + 1] === true || (planted[b + 2] === true && planted[b + 1] === false && b + 2 - i < 3))) b++;
      // a standing foot carries the body: it is never clearly above the other foot (that one is swinging)
      const other = feet[side === 'L' ? 'R' : 'L'];
      const lows: number[] = [];
      for (let j = i; j <= b; j++) { const p = F[j], o = other[j]; if (p && o && Hloc[j] > 0) lows.push((p.y - o.y) / Hloc[j]); }
      if (b - i + 1 >= Math.max(2, Math.round(fps * 0.03)) && !(lows.length && med(lows) < -0.03)) {
        const xs: number[] = [], ys: number[] = [];
        for (let j = i; j <= b; j++) { const p = F[j]; if (p) { xs.push(p.x); ys.push(p.y); } }
        out.push({ side, a: i, b, x: med(xs), y: med(ys), H: Hloc[i], moved: null });
      }
      i = b + 1;
    }
  }
  // how far each foot travelled since its last stance (null = no stance before: standing start)
  for (const side of ['L', 'R'] as const) {
    const ps = out.filter((p) => p.side === side).sort((p, q) => p.a - q.a);
    ps.forEach((p, j) => {
      const q = ps[j - 1];
      if (q && p.a - q.b <= fps * 1.2) {
        // the foot must have swung between the two stances (not just tracking jitter)
        const F = feet[side];
        let vmax = 0;
        for (let k = q.b + 1; k < p.a; k++) { const a = F[k - 1], c = F[k + 1]; if (a && c) vmax = Math.max(vmax, Math.hypot(c.x - a.x, c.y - a.y) / (2 / fps) / p.H); }
        p.moved = vmax > 1.2 ? Math.hypot(p.x - q.x, p.y - q.y) / p.H : 0;
      }
      else {
        // first stance: count it if the foot was seen swinging just before
        const F = feet[side];
        let sw = 0;
        for (let k = p.a - 1; k >= Math.max(1, p.a - 6); k--) {
          const a = F[k - 1], c = F[k + 1];
          if (!a || !c) break;
          if (Math.hypot(c.x - a.x, c.y - a.y) / (2 / tr.fps) / p.H > 1.2) sw++;
        }
        p.moved = sw >= 2 ? 1 : null;
      }
    });
  }
  return out.sort((p, q) => p.a - q.a);
}

export interface FootStep { i: number; t: number; side: 'L' | 'R'; contactMs: number | null; x: number; y: number; H: number; issue: string | null }

/** Steps = stances that come after the foot swung and landed somewhere new (≥ 15% of body height away in the picture). */
export function plantedSteps(tr: PoseTrack): FootStep[] {
  const steps = plantsOf(tr)
    .filter((p) => p.moved != null && p.moved >= 0.15)
    .map((p) => {
      const dur = (p.b - p.a + 1) / tr.fps;
      return { i: p.a, t: tr.frames[p.a].t, side: p.side, contactMs: dur <= 0.5 ? Math.round(dur * 1000) : null, x: p.x / tr.w, y: p.y / tr.h, H: p.H, issue: null as string | null };
    });
  // Can each step's distance be measured? Side-on and the same distance from the camera as the step before.
  steps.forEach((s, j) => {
    const p = steps[j - 1];
    if (!p) return;
    if (s.t - p.t > 0.8) { s.issue = 'gap before this step (a step was missed)'; return; }
    const dx = Math.abs(s.x - p.x) * tr.w, dy = Math.abs(s.y - p.y) * tr.h;
    if (Math.abs(s.H - p.H) / Math.max(s.H, p.H) > 0.08 || dy > dx * 0.6) s.issue = 'athlete moving toward or away from the camera';
  });
  return steps;
}

/**
 * Footsteps exactly as SprintLab finds them (the PROVEN Lab engine): for each foot, the lower of heel
 * and big toe; on the ground while it is in the bottom 10% of that foot's height range; gaps under
 * 4 frames merged; contacts of 50–600 ms kept. Run on the cleaned, ground-fixed track, so a panning
 * camera doesn't move the ground. Each step then gets the same measurability check as above.
 */
export function sprintLabSteps(tr0: PoseTrack): FootStep[] {
  const tr = cleanTrack(tr0).tr;
  const { w, h, fps } = tr;
  const MIN = 0.35; // SprintLab's keypoint score threshold
  const col = (i: number) => tr.frames.map((f) => (f.k && (f.k[i * 3 + 2] ?? 0) >= MIN ? { x: f.k[i * 3] * w, y: f.k[i * 3 + 1] * h } : null));
  const com = tr.frames.map((f) => (f.k && f.k[23 * 3 + 2] >= MIN && f.k[24 * 3 + 2] >= MIN ? { x: ((f.k[69] + f.k[72]) / 2) * w, y: ((f.k[70] + f.k[73]) / 2) * h } : null));
  const Hraw = tr.frames.map((f) => (f.k ? heightPx(f.k, w, h) : null));
  const win = Math.max(3, Math.round(fps * 0.5));
  const Hat = (i: number) => med(Hraw.slice(Math.max(0, i - win), i + win + 1).filter((x): x is number => x != null && x > 0));
  // The ground where it is at each moment: a following / tilting camera, or an athlete coming toward
  // the camera, moves the ground up and down the picture. Each foot is measured against the ground
  // around that moment (and the body's size then), so one clip-wide floor doesn't miss or invent steps.
  const low = tr.frames.map((f) => { if (!f.k) return null; let y = -1; for (const i of [29, 30, 31, 32]) if ((f.k[i * 3 + 2] ?? 0) >= MIN) y = Math.max(y, f.k[i * 3 + 1] * h); return y >= 0 ? y : null; });
  // ground samples = the planted moments: the lowest foot point is at its lowest for ±0.12 s around it
  const rad = Math.max(2, Math.round(fps * 0.12));
  const gs: [number, number][] = [];
  for (let i = 0; i < low.length; i++) {
    const y = low[i];
    if (y == null) continue;
    let top = -Infinity;
    for (let j = Math.max(0, i - rad); j <= Math.min(low.length - 1, i + rad); j++) { const v = low[j]; if (v != null && v > top) top = v; }
    if (y >= top - 0.5) gs.push([i, y]);
  }
  // the ground through the clip: joined from one planted moment to the next
  const ground: (number | null)[] = low.map((_, i) => {
    if (!gs.length) return null;
    if (i <= gs[0][0]) return gs[0][1];
    if (i >= gs[gs.length - 1][0]) return gs[gs.length - 1][1];
    let a = 0, b = gs.length - 1;
    while (b - a > 1) { const m = (a + b) >> 1; if (gs[m][0] <= i) a = m; else b = m; }
    const [i0, y0] = gs[a], [i1, y1] = gs[b];
    return i1 === i0 ? y0 : y0 + ((y1 - y0) * (i - i0)) / (i1 - i0);
  });
  const Hall = Hraw.filter((x): x is number => x != null && x > 0);
  const Hmed = Hall.length ? med(Hall) : NaN;
  const g0 = med(ground.filter((x): x is number => x != null));
  const level = (i: number, y: number) => { const g = ground[i], Hl = Hat(i); if (g == null || !Number.isFinite(g0)) return y; const sc = Number.isFinite(Hmed) && Number.isFinite(Hl) && Hl > 0 ? Hmed / Hl : 1; return g0 + (y - g) * sc; };
  const colL = (i: number) => col(i).map((p, j) => (p ? { x: p.x, y: level(j, p.y) } : null));
  const left = detectContacts(colL(29), colL(31), fps, 'left', com, [], null);
  const right = detectContacts(colL(30), colL(32), fps, 'right', com, left, null);
  // where the foot landed, in the picture as filmed
  const site = (frame: number, foot: 'left' | 'right') => { const hh = col(foot === 'left' ? 29 : 30)[frame], tt = col(foot === 'left' ? 31 : 32)[frame]; return hh && tt ? (hh.y > tt.y ? hh : tt) : hh ?? tt ?? { x: 0, y: 0 }; };
  const steps: FootStep[] = [...left, ...right].sort((a, b) => a.contactFrame - b.contactFrame).map((c) => { const p = site(c.contactFrame, c.foot); return {
    i: c.contactFrame, t: tr.frames[c.contactFrame]?.t ?? c.contactFrame / fps, side: c.foot === 'left' ? 'L' : 'R',
    contactMs: Math.round(c.contactTime * 1000), x: p.x / w, y: p.y / h, H: Hat(c.contactFrame), issue: null,
  }; });
  steps.forEach((s, j) => {
    const p = steps[j - 1];
    if (!p) return;
    if (s.t - p.t > 0.8) { s.issue = 'gap before this step (a step was missed)'; return; }
    const dx = Math.abs(s.x - p.x) * w, dy = Math.abs(s.y - p.y) * h;
    if (Math.abs(s.H - p.H) / Math.max(s.H, p.H) > 0.08 || dy > dx * 0.6) s.issue = 'athlete moving toward or away from the camera';
  });
  return steps;
}

/**
 * The run inside a clip, from the footsteps alone (no lane needed), for any athlete.
 * Running steps are short contacts (≤ 0.32 s) close together (≤ 0.55 s apart); walking and standing are not.
 * The run is the longest chain of running steps (at least 4), plus up to 2 longer braking steps right after it.
 * Returns [first step time, last step time] or null when there is no run.
 */
export function runWindow(steps: { t: number; contactMs: number | null }[]): [number, number] | null {
  const s = [...steps].sort((a, b) => a.t - b.t);
  const fast = (x: { contactMs: number | null }) => x.contactMs == null || x.contactMs <= 320;
  let best: [number, number] | null = null, a = -1;
  const close = (i: number) => { if (a < 0) return; const n = i - a; if (n >= 4 && (!best || n > best[1] - best[0] + 1)) best = [a, i - 1]; a = -1; };
  for (let i = 0; i < s.length; i++) {
    const ok = fast(s[i]) && (a < 0 || s[i].t - s[i - 1].t <= 0.55);
    if (!ok) close(i);
    if (fast(s[i]) && a < 0) a = i;
  }
  close(s.length);
  if (!best) return null;
  let [i0, i1] = best as [number, number];
  // braking steps: longer contacts, still close together
  for (let k = 0; k < 2 && i1 + 1 < s.length && s[i1 + 1].t - s[i1].t <= 0.6 && (s[i1 + 1].contactMs ?? 0) <= 450; k++) i1++;
  return [s[i0].t, s[i1].t];
}

/** The camera followed the athlete during [a, b]: the hips barely move across the picture while steps happen. */
export function followsInWindow(tr: { w: number; frames: { t: number; k: number[] | null }[] }, a: number, b: number): boolean {
  const xs = tr.frames.filter((f) => f.t >= a && f.t <= b && f.k && f.k[23 * 3 + 2] > 0.4 && f.k[24 * 3 + 2] > 0.4).map((f) => (f.k![69] + f.k![72]) / 2);
  if (xs.length < 5) return false;
  const sorted = [...xs].sort((p, q) => p - q);
  const span = sorted[Math.floor(sorted.length * 0.9)] - sorted[Math.floor(sorted.length * 0.1)];
  return span < 0.2;
}
