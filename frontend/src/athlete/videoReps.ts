// Reps from a training clip's pose track, for every kind of drill (same modes as the sensor
// detectors). A rep is one full cycle of the joint or body point that drives the movement:
//   lift:   knee / hip bend (squats, hinges, lunges) or elbow bend (presses, pulls), whichever moves most;
//           each side on its own, so alternating work (dead bugs, lunges) counts both sides;
//           with straight legs and arms (calf raises) the whole body rising onto the toes
//   plyo / landing: the hips rise and come back down (jumps, hops, bounds)
//   sprint / rhythm / carry / agility / conditioning: foot strikes (steps)
//   throw:  the wrists travel up and through
//   hold:   seconds the athlete stays still in position
import type { PoseTrack } from './pose';
import { footStrikes } from './pose';
import { cycles } from './reps';
import { cleanTrack } from './steps';
import type { Mode } from './trainingReps';

export interface VideoReps { reps: number; unit: 'reps' | 'steps' | 's'; times: number[]; signal: string; tracked_pct: number }

type Pt = { x: number; y: number; v: number };
const P = (k: number[], i: number, w: number, h: number): Pt => ({ x: k[i * 3] * w, y: k[i * 3 + 1] * h, v: k[i * 3 + 2] });
const ang = (a: Pt, b: Pt, c: Pt) => { const v1 = [a.x - b.x, a.y - b.y], v2 = [c.x - b.x, c.y - b.y]; const d = Math.hypot(...v1) * Math.hypot(...v2); return d ? (Math.acos(Math.max(-1, Math.min(1, (v1[0] * v2[0] + v1[1] * v2[1]) / d))) * 180) / Math.PI : NaN; };
const seen = (k: number[] | null, ids: number[]): k is number[] => !!k && ids.every((i) => k[i * 3 + 2] > 0.3);
const range = (xs: (number | null)[]) => { const v = xs.filter((x): x is number => x != null && Number.isFinite(x)).sort((a, b) => a - b); return v.length < 6 ? 0 : v[Math.floor(v.length * 0.95)] - v[Math.floor(v.length * 0.05)]; };

/** Bend of a joint on one side (0 = straight). */
function sideBend(tr: PoseTrack, a: number, b: number, c: number): (number | null)[] {
  return tr.frames.map((f) => (seen(f.k, [a, b, c]) ? 180 - ang(P(f.k!, a, tr.w, tr.h), P(f.k!, b, tr.w, tr.h), P(f.k!, c, tr.w, tr.h)) : null));
}
/** How high the hips sit above the feet, in % of leg length, with slow drift (the athlete or phone moving) taken out. */
function bodyRise(tr: PoseTrack): (number | null)[] {
  const raw = tr.frames.map((f) => {
    const k = f.k; if (!k) return null;
    const legs: { y: number; len: number }[] = [];
    for (const s of [0, 1]) {
      if (!seen(k, [23 + s, 25 + s, 27 + s])) continue;
      const h = P(k, 23 + s, tr.w, tr.h), kn = P(k, 25 + s, tr.w, tr.h), an = P(k, 27 + s, tr.w, tr.h);
      legs.push({ y: h.y, len: Math.hypot(h.x - kn.x, h.y - kn.y) + Math.hypot(kn.x - an.x, kn.y - an.y) });
    }
    const feet = [29, 30, 31, 32].filter((i) => k[i * 3 + 2] > 0.3).map((i) => P(k, i, tr.w, tr.h).y);
    if (!legs.length || !feet.length) return null;
    const len = Math.max(...legs.map((l) => l.len));
    return len ? ((Math.max(...feet) - legs.reduce((x, l) => x + l.y, 0) / legs.length) / len) * 100 : null;
  });
  const n = Math.max(2, Math.round(tr.fps * 1.25));
  return raw.map((x, i) => {
    if (x == null) return null;
    const w = raw.slice(Math.max(0, i - n), i + n + 1).filter((v): v is number => v != null);
    return x - w.reduce((a, b) => a + b, 0) / w.length;
  });
}
/** Pearson correlation of two series over the frames where both are seen. */
function corr(a: (number | null)[], b: (number | null)[]): number {
  const p = a.map((x, i) => [x, b[i]] as const).filter((q): q is readonly [number, number] => q[0] != null && q[1] != null);
  if (p.length < 10) return 1;
  const ma = p.reduce((s, q) => s + q[0], 0) / p.length, mb = p.reduce((s, q) => s + q[1], 0) / p.length;
  let sab = 0, saa = 0, sbb = 0;
  for (const [x, y] of p) { sab += (x - ma) * (y - mb); saa += (x - ma) ** 2; sbb += (y - mb) ** 2; }
  return saa && sbb ? sab / Math.sqrt(saa * sbb) : 1;
}
/** Reps from the two sides. Sides that move together (squats, presses) are one rep each time: the clearer side counts.
 *  Sides that take turns (dead bugs, alternating lunges) each add their own reps. */
function bothSides(tr: PoseTrack, sides: (number | null)[][], minRange: number): { times: number[]; r: number } {
  const per = sides.map((s) => {
    const sr = range(s);
    if (sr < minRange || s.filter((x) => x != null).length < s.length * 0.4) return { r: sr, times: null as number[] | null };
    const rise = Math.max(minRange, sr * 0.5);
    return { r: sr, times: cycles(s, tr.fps, rise, Math.min(15, rise / 3)).map((i) => tr.frames[i]?.t ?? 0) };
  });
  const ok = per.filter((p) => p.times);
  const r = Math.max(0, ...per.map((p) => p.r));
  if (!ok.length) return { times: [], r };
  if (ok.length === 1 || corr(sides[0], sides[1]) > -0.2) return { times: ok.sort((x, y) => y.r - x.r)[0].times!, r };
  const all = ok.flatMap((p) => p.times!).sort((x, y) => x - y);
  return { times: all.filter((t, i) => i === 0 || t - all[i - 1] > 0.35), r };
}
/** Height of a body point in body-heights (up = bigger), so the rise threshold works at any zoom. */
function riseSeries(tr: PoseTrack, ids: number[]): (number | null)[] {
  const sizes = tr.frames.map((f) => (seen(f.k, [11, 27]) ? Math.abs(P(f.k!, 27, tr.w, tr.h).y - P(f.k!, 11, tr.w, tr.h).y) : NaN)).filter(Number.isFinite).sort((a, b) => a - b);
  const body = sizes.length ? sizes[Math.floor(sizes.length / 2)] : tr.h / 2;
  return tr.frames.map((f) => (seen(f.k, ids) ? (-ids.reduce((s, i) => s + P(f.k!, i, tr.w, tr.h).y, 0) / ids.length / body) * 100 : null));
}

/** Exercises where the legs and arms stay straight and the body rises onto the toes. */
const ON_TOES = /calf raise|heel raise|heel rise/i;

export function countVideoReps(tr0: PoseTrack, mode: Mode | null, exercise?: string | null): VideoReps {
  const running = mode === 'sprint' || mode === 'rhythm' || mode === 'carry' || mode === 'agility' || mode === 'conditioning' || mode === 'plyo' || mode === 'landing';
  const tr = cleanTrack(tr0, { upright: running }).tr;
  const tracked = tr.frames.length ? (100 * tr.frames.filter((f) => f.k).length) / tr.frames.length : 0;
  const tAt = (i: number) => tr.frames[i]?.t ?? 0;
  const done = (times: number[], unit: VideoReps['unit'], signal: string): VideoReps => ({ reps: times.length, unit, times, signal, tracked_pct: Math.round(tracked) });

  if (mode === 'hold') {
    // Seconds of the clip where the athlete is seen and the hips barely move.
    const ys = riseSeries(tr, [23, 24]);
    let still = 0;
    for (let i = 1; i < ys.length; i++) if (ys[i] != null && ys[i - 1] != null && Math.abs(ys[i]! - ys[i - 1]!) < 0.6) still++;
    const secs = Math.round(still / tr.fps);
    return { reps: secs, unit: 's', times: [], signal: 'time still in position', tracked_pct: Math.round(tracked) };
  }
  if (mode === 'sprint' || mode === 'rhythm' || mode === 'carry' || mode === 'agility' || mode === 'conditioning') {
    return done(footStrikes(tr), 'steps', 'foot strikes');
  }
  if (mode === 'plyo' || mode === 'landing') {
    return done(cycles(riseSeries(tr, [23, 24]), tr.fps, 6, 3).map(tAt), 'reps', 'hips rise and land');
  }
  if (mode === 'throw') {
    return done(cycles(riseSeries(tr, [15, 16]), tr.fps, 25, 10).map(tAt), 'reps', 'arms travel up and through');
  }
  if (exercise && ON_TOES.test(exercise)) return onToes(tr, tAt, done);
  // Lifts (and anything unknown): whichever joint moves most drives the rep, each side counted.
  const joints = [
    { sides: [sideBend(tr, 23, 25, 27), sideBend(tr, 24, 26, 28)], name: 'knee bend' },
    { sides: [sideBend(tr, 11, 23, 25), sideBend(tr, 12, 24, 26)], name: 'hip bend' },
    { sides: [sideBend(tr, 11, 13, 15), sideBend(tr, 12, 14, 16)], name: 'elbow bend' },
  ].map((j) => ({ ...j, r: Math.max(...j.sides.map(range)) })).sort((a, b) => b.r - a.r);
  const best = joints[0];
  if (best.r >= 25) return done(bothSides(tr, best.sides, 25).times, 'reps', best.name);
  return onToes(tr, tAt, done, best.name);
}

/** Calf raises: the body rising onto the toes and back down. */
function onToes(tr: PoseTrack, tAt: (i: number) => number, done: (t: number[], u: VideoReps['unit'], s: string) => VideoReps, none = 'body rises onto the toes'): VideoReps {
  const rise = bodyRise(tr), rr = range(rise);
  if (rr < 5) return done([], 'reps', none);
  const up = Math.max(3, rr * 0.45);
  return done(cycles(rise, tr.fps, up, up / 3).map(tAt), 'reps', 'body rises onto the toes');
}
