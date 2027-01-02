// Reps from a training clip's pose track, for every kind of drill (same modes as the sensor
// detectors). A rep is one full cycle of the joint or body point that drives the movement:
//   lift:   knee / hip bend (squats, hinges, lunges) or elbow bend (presses, pulls), whichever moves most;
//           with straight legs and arms (calf raises) the heel rising off the floor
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

/** Bend of a joint (0 = straight), averaged over both sides when both are seen. */
function bendSeries(tr: PoseTrack, a: [number, number], b: [number, number], c: [number, number]): (number | null)[] {
  return tr.frames.map((f) => {
    const k = f.k; const out: number[] = [];
    for (const s of [0, 1] as const) if (seen(k, [a[s], b[s], c[s]])) out.push(180 - ang(P(k!, a[s], tr.w, tr.h), P(k!, b[s], tr.w, tr.h), P(k!, c[s], tr.w, tr.h)));
    return out.length ? out.reduce((x, y) => x + y, 0) / out.length : null;
  });
}
/** Heel height above the toes in % of shin length (up = bigger), for the side that moves most. */
function heelSeries(tr: PoseTrack): (number | null)[] {
  const side = (s: 0 | 1) => tr.frames.map((f) => {
    const k = f.k, heel = 29 + s, toe = 31 + s, knee = 25 + s, ankle = 27 + s;
    if (!seen(k, [heel, toe, knee, ankle])) return null;
    const shin = Math.hypot(P(k!, knee, tr.w, tr.h).x - P(k!, ankle, tr.w, tr.h).x, P(k!, knee, tr.w, tr.h).y - P(k!, ankle, tr.w, tr.h).y);
    return shin ? ((P(k!, toe, tr.w, tr.h).y - P(k!, heel, tr.w, tr.h).y) / shin) * 100 : null;
  });
  const a = side(0), b = side(1);
  return range(a) >= range(b) ? a : b;
}
/** Height of a body point in body-heights (up = bigger), so the rise threshold works at any zoom. */
function riseSeries(tr: PoseTrack, ids: number[]): (number | null)[] {
  const sizes = tr.frames.map((f) => (seen(f.k, [11, 27]) ? Math.abs(P(f.k!, 27, tr.w, tr.h).y - P(f.k!, 11, tr.w, tr.h).y) : NaN)).filter(Number.isFinite).sort((a, b) => a - b);
  const body = sizes.length ? sizes[Math.floor(sizes.length / 2)] : tr.h / 2;
  return tr.frames.map((f) => (seen(f.k, ids) ? (-ids.reduce((s, i) => s + P(f.k!, i, tr.w, tr.h).y, 0) / ids.length / body) * 100 : null));
}

export function countVideoReps(tr0: PoseTrack, mode: Mode | null): VideoReps {
  const tr = cleanTrack(tr0).tr;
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
  // Lifts (and anything unknown): whichever joint moves most drives the rep.
  const opts = [
    { s: bendSeries(tr, [23, 24], [25, 26], [27, 28]), name: 'knee bend' },
    { s: bendSeries(tr, [11, 12], [23, 24], [25, 26]), name: 'hip bend' },
    { s: bendSeries(tr, [11, 12], [13, 14], [15, 16]), name: 'elbow bend' },
  ].map((o) => ({ ...o, r: range(o.s) })).sort((a, b) => b.r - a.r);
  const best = opts[0];
  if (best.r < 25) {
    // Legs and arms stay straight (calf raises): count the heel rising off the floor.
    const heel = heelSeries(tr), hr = range(heel);
    if (hr < 6) return done([], 'reps', best.name);
    const up = Math.max(6, hr * 0.5);
    return done(cycles(heel, tr.fps, up, up / 3).map(tAt), 'reps', 'heel rise');
  }
  const rise = Math.max(25, best.r * 0.5);
  return done(cycles(best.s, tr.fps, rise, Math.min(15, rise / 3)).map(tAt), 'reps', best.name);
}
