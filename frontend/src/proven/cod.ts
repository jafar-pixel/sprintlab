// PROVEN change-of-direction tests, measured from the athlete's raw pose.
//
// 5-10-5 (Cam A, side-on at the 5-yd line, 0–10 yd in view): start straddling
// the middle line, 5 yd one way, 10 yd back, 5 yd through the middle.
// Accel → decel (Cam B, side-on at the 20-yd line, 15–25 yd in view): 10-yd
// acceleration from the 10-yd line, then stop within 5 yd of the 20.

import type { Dir, Flag, FlowReport, Metric, P } from './analysis';
import { detectStepsLocal, firstMovementFrame } from './analysis';

export const YD = 0.9144;
interface KP { x: number; y: number; score: number }

const valid = (p: P) => p.x !== 0 || p.y !== 0;

/** Hip x per frame: gaps filled, light moving-average smoothing. */
export function smoothX(com: P[], fps: number): number[] {
  const n = com.length;
  const raw = com.map((p) => (valid(p) ? p.x : NaN));
  const idx = raw.map((v, i) => (Number.isNaN(v) ? -1 : i)).filter((i) => i >= 0);
  if (!idx.length) return raw;
  const filled = raw.slice();
  for (let i = 0; i < n; i++) {
    if (!Number.isNaN(filled[i])) continue;
    const after = idx.find((j) => j > i);
    const before = [...idx].reverse().find((j) => j < i);
    if (before === undefined) filled[i] = raw[after!];
    else if (after === undefined) filled[i] = raw[before];
    else filled[i] = raw[before] + ((raw[after] - raw[before]) * (i - before)) / (after - before);
  }
  const h = Math.max(1, Math.round(fps * 0.04));
  return filled.map((_, i) => {
    let s = 0;
    let c = 0;
    for (let j = Math.max(0, i - h); j <= Math.min(n - 1, i + h); j++) { s += filled[j]; c++; }
    return s / c;
  });
}

/** Frame where x crosses `lineX` moving in `sign` direction, sub-frame. */
export function crossing(x: number[], lineX: number, sign: 1 | -1, from = 0): number | null {
  for (let i = Math.max(1, from); i < x.length; i++) {
    const a = (x[i - 1] - lineX) * sign;
    const b = (x[i] - lineX) * sign;
    if (a < 0 && b >= 0) return i - 1 + (-a) / (b - a);
  }
  return null;
}

/** The turn after `from`: the extreme x reached before the path comes back
 *  by `back` px, having gone at least `minGo` px in direction `sign`. */
export function findTurn(x: number[], from: number, sign: 1 | -1, minGo: number, back: number): number | null {
  const x0 = x[from];
  let best = from;
  for (let i = from + 1; i < x.length; i++) {
    if ((x[i] - x[best]) * sign > 0) best = i;
    if ((x[best] - x0) * sign >= minGo && (x[best] - x[i]) * sign >= back) return best;
  }
  return null;
}

/** Ground contact of the plant foot at a turn: the foot farthest toward the
 *  turn; contact = frames its ankle is near-still around the turn. */
export function plantContact(
  getKeypoints: (f: number) => KP[], turn: number, sign: 1 | -1, fps: number, ppm: number, nFrames: number,
): { foot: 'left' | 'right'; from: number; to: number; ms: number; reachX: number } | null {
  const ankle = { left: 15, right: 16 } as const;
  const toes = { left: [15, 17, 19], right: [16, 20, 22] } as const;
  const w = Math.round(fps * 0.3);
  let pick: { foot: 'left' | 'right'; reach: number } | null = null;
  for (const foot of ['left', 'right'] as const) {
    for (let f = Math.max(0, turn - w); f <= Math.min(nFrames - 1, turn + w); f++) {
      const k = getKeypoints(f);
      for (const i of toes[foot]) {
        const p = k?.[i];
        if (!p || p.score < 0.3) continue;
        if (!pick || p.x * sign > pick.reach * sign) pick = { foot, reach: p.x };
      }
    }
  }
  if (!pick) return null;
  const still = (0.6 * ppm) / fps; // px per frame
  const ax = (f: number) => {
    const p = getKeypoints(f)?.[ankle[pick!.foot]];
    return p && p.score >= 0.3 ? p : null;
  };
  // centre the search on the frame where that ankle is slowest near the turn
  let c = turn;
  let cBest = Infinity;
  for (let f = Math.max(1, turn - w); f <= Math.min(nFrames - 1, turn + w); f++) {
    const a = ax(f);
    const b = ax(f - 1);
    if (!a || !b) continue;
    const v = Math.hypot(a.x - b.x, a.y - b.y);
    if (v < cBest) { cBest = v; c = f; }
  }
  if (cBest > still) return { foot: pick.foot, from: c, to: c, ms: 0, reachX: pick.reach };
  const slow = (f: number) => {
    const a = ax(f);
    const b = ax(f - 1);
    return !!a && !!b && Math.hypot(a.x - b.x, a.y - b.y) <= still;
  };
  let s = c;
  let e = c;
  while (s - 1 > 0 && slow(s - 1)) s--;
  while (e + 1 < nFrames && slow(e + 1)) e++;
  return { foot: pick.foot, from: s - 1, to: e, ms: ((e - (s - 1) + 1) / fps) * 1000, reachX: pick.reach };
}

export interface AgilityInput {
  com: P[];
  getKeypoints: (f: number) => KP[];
  fps: number;
  frameW: number;
  ppm: number;
  /** x (px) of the middle (start/finish) line, and of the 0- and 10-yd lines. */
  lines?: { mid: number; a: number; b: number } | null;
}

export interface AgilityResult {
  start: number;
  turn1: number | null;
  turn2: number | null;
  finish: number | null;
  firstSign: 1 | -1;
  plants: (ReturnType<typeof plantContact>)[];
  lineMiss: (number | null)[]; // m short of the turn line (negative = past it)
  mid: number;
}

export function analyzeAgility(a: AgilityInput): AgilityResult | null {
  const x = smoothX(a.com, a.fps);
  const start = firstMovementFrame(a.com, a.frameW);
  if (start === null) return null;
  const s0 = Math.max(0, start - 1);
  const mid = a.lines?.mid ?? x[s0];
  // first leg direction: where the hips go in the first 0.3 s
  const look = Math.min(x.length - 1, start + Math.round(a.fps * 0.3));
  const firstSign: 1 | -1 = x[look] >= x[s0] ? 1 : -1;
  const yd = YD * a.ppm;
  const turn1 = findTurn(x, s0, firstSign, 2.5 * yd, 1 * yd);
  const turn2 = turn1 === null ? null : findTurn(x, turn1, (-firstSign) as 1 | -1, 5 * yd, 1 * yd);
  const finish = turn2 === null ? null : crossing(x, mid, firstSign, turn2);
  const plants = [turn1, turn2].map((t, i) =>
    t === null ? null : plantContact(a.getKeypoints, t, (i === 0 ? firstSign : -firstSign) as 1 | -1, a.fps, a.ppm, x.length),
  );
  const lineX = [mid + firstSign * 5 * yd, mid - firstSign * 5 * yd];
  if (a.lines) {
    const toward = (sg: number) => (sg > 0 ? Math.max(a.lines!.a, a.lines!.b) : Math.min(a.lines!.a, a.lines!.b));
    lineX[0] = toward(firstSign);
    lineX[1] = toward(-firstSign);
  }
  const lineMiss = plants.map((p, i) => {
    if (!p) return null;
    const sg = i === 0 ? firstSign : -firstSign;
    return ((lineX[i] - p.reachX) * sg) / a.ppm;
  });
  return { start, turn1, turn2, finish, firstSign, plants, lineMiss, mid };
}

export interface DecelInput {
  com: P[];
  getKeypoints: (f: number) => KP[];
  fps: number;
  ppm: number;
  dir: Dir;
  /** x (px) of the 20-yd line. */
  line20: number;
}

export interface DecelResult {
  cross: number | null;
  stop: number | null;
  entrySpeed: number | null; // m/s
  stopDistance: number | null; // m past the 20, hips
  timeToStop: number | null; // s
  peakDecel: number | null; // m/s²
  steps: ReturnType<typeof detectStepsLocal>;
}

export function analyzeDecel(d: DecelInput): DecelResult {
  const x = smoothX(d.com, d.fps);
  const sign: 1 | -1 = d.dir === 'ltr' ? 1 : -1;
  const n = x.length;
  const v = x.map((_, i) => {
    const a = Math.max(0, i - 1);
    const b = Math.min(n - 1, i + 1);
    return b > a ? (((x[b] - x[a]) * sign) / (b - a)) * d.fps / d.ppm : 0;
  });
  const cross = crossing(x, d.line20, sign);
  const empty: DecelResult = { cross, stop: null, entrySpeed: null, stopDistance: null, timeToStop: null, peakDecel: null, steps: [] };
  if (cross === null) return empty;
  const c = Math.round(cross);
  const win = Math.max(1, Math.round(d.fps * 0.05));
  let es = 0;
  let ec = 0;
  for (let i = Math.max(0, c - win); i <= Math.min(n - 1, c + win); i++) { es += v[i]; ec++; }
  const entrySpeed = es / ec;
  // stopped: forward speed under 0.25 m/s, or the hips start coming back
  const hold = Math.max(2, Math.round(d.fps * 0.1));
  let stop: number | null = null;
  for (let i = c + 1; i < n; i++) {
    let ok = true;
    for (let j = i; j < Math.min(n, i + hold); j++) if (v[j] > 0.25) { ok = false; break; }
    if (ok) { stop = i; break; }
  }
  if (stop === null) return { ...empty, entrySpeed };
  const stopDistance = ((x[stop] - d.line20) * sign) / d.ppm;
  const timeToStop = (stop - cross) / d.fps;
  let peak = 0;
  const dt = Math.max(1, Math.round(d.fps * 0.05));
  for (let i = c; i + dt <= stop; i++) peak = Math.max(peak, ((v[i] - v[i + dt]) * d.fps) / dt);
  const steps = detectStepsLocal(d.getKeypoints, d.fps, c, Math.min(n - 1, stop + Math.round(d.fps * 0.15)), d.ppm, d.dir);
  return { cross, stop, entrySpeed, stopDistance, timeToStop, peakDecel: peak || null, steps };
}

// ── Reports ───────────────────────────────────────────────────────────────
const s2 = (s: number) => `${s.toFixed(2)} s`;

function base(testId: string, testName: string, athlete: string, fps: number, dir: Dir): FlowReport {
  return {
    testId, testName, athlete, recordedAt: new Date().toISOString(), fps, direction: dir,
    metrics: [], flags: [], limiters: [], steps: [], stepSource: 'PROVEN step detector', data: {},
  };
}

export function agilityReport(t: { id: string; name: string }, athlete: string, fps: number, r: AgilityResult | null): FlowReport {
  const rep = base(t.id, t.name, athlete, fps, r && r.firstSign < 0 ? 'rtl' : 'ltr');
  const m: Metric[] = rep.metrics;
  const flags: Flag[] = rep.flags;
  if (!r) {
    flags.push({ level: 'error', message: 'Could not find the start. The athlete must be in frame and still before the first step.' });
    return rep;
  }
  const t1 = r.turn1 !== null ? (r.turn1 - r.start) / fps : null;
  const t2 = r.turn1 !== null && r.turn2 !== null ? (r.turn2 - r.turn1) / fps : null;
  const t3 = r.turn2 !== null && r.finish !== null ? (r.finish - r.turn2) / fps : null;
  const total = r.finish !== null ? (r.finish - r.start) / fps : null;
  if (total !== null) m.push({ label: 'Total time', value: s2(total), note: 'first movement to hips through the middle line' });
  if (t1 !== null) m.push({ label: 'Leg 1 · 5 yd', value: s2(t1), note: `toward the ${r.firstSign > 0 ? 'right' : 'left'} of frame` });
  if (t2 !== null) m.push({ label: 'Leg 2 · 10 yd', value: s2(t2) });
  if (t3 !== null) m.push({ label: 'Leg 3 · 5 yd', value: s2(t3) });
  r.plants.forEach((p, i) => {
    if (p) m.push({ label: `Turn ${i + 1} plant contact`, value: `${p.ms.toFixed(0)} ms`, note: `${p.foot} foot` });
  });
  if (t1 !== null && t3 !== null) {
    m.push({ label: 'Turn side difference', value: `${Math.abs(t1 - t3).toFixed(2)} s`, note: 'leg 1 vs leg 3 (same distance)' });
  }
  if (r.turn1 === null) flags.push({ level: 'error', message: 'First turn not found. Check the whole lane (0–10 yd) is in frame.', frame: r.start });
  else if (r.turn2 === null) flags.push({ level: 'error', message: 'Second turn not found.', frame: r.turn1 });
  else if (r.finish === null) flags.push({ level: 'error', message: 'Finish not found: hips never came back through the middle line.', frame: r.turn2 });
  r.lineMiss.forEach((miss, i) => {
    if (miss !== null && miss > 0.15) {
      flags.push({
        level: 'check',
        message: `Turn ${i + 1}: plant foot ${(miss * 100).toFixed(0)} cm short of the line. Check the hand touched it.`,
        frame: [r.turn1, r.turn2][i] ?? undefined,
      });
    }
  });
  r.plants.forEach((p, i) => {
    if (p && p.ms === 0) flags.push({ level: 'check', message: `Turn ${i + 1}: plant foot contact not found.`, frame: [r.turn1, r.turn2][i] ?? undefined });
  });
  if (fps < 60) flags.push({ level: 'check', message: `Clip is ${fps.toFixed(0)} fps: times are ±${(1000 / fps).toFixed(0)} ms. Use 120+ fps.` });
  Object.assign(rep.data, {
    totalS: total, leg1S: t1, leg2S: t2, leg3S: t3,
    plant1Ms: r.plants[0]?.ms ?? null, plant2Ms: r.plants[1]?.ms ?? null,
    startFrame: r.start, turn1Frame: r.turn1, turn2Frame: r.turn2, finishFrame: r.finish,
  });
  return rep;
}

export function decelReport(t: { id: string; name: string }, athlete: string, fps: number, dir: Dir, r: DecelResult): FlowReport {
  const rep = base(t.id, t.name, athlete, fps, dir);
  const m = rep.metrics;
  if (r.cross === null) {
    rep.flags.push({ level: 'error', message: 'Athlete never crossed the 20-yd line in this clip.' });
    return rep;
  }
  if (r.entrySpeed !== null) m.push({ label: 'Speed at the 20', value: `${r.entrySpeed.toFixed(2)} m/s`, note: `${(r.entrySpeed * 2.23694).toFixed(1)} mph` });
  if (r.stopDistance !== null) {
    const yd = r.stopDistance / YD;
    m.push({ label: 'Stopping distance', value: `${r.stopDistance.toFixed(2)} m`, note: `${yd.toFixed(1)} yd past the 20 (hips)` });
    if (yd > 5) rep.flags.push({ level: 'check', message: `Stopped ${yd.toFixed(1)} yd past the 20: outside the 5-yd zone.`, frame: r.stop ?? undefined });
  }
  if (r.timeToStop !== null) m.push({ label: 'Time to stop', value: s2(r.timeToStop), note: 'from the 20-yd line' });
  if (r.peakDecel !== null) m.push({ label: 'Peak deceleration', value: `${r.peakDecel.toFixed(1)} m/s²`, note: 'from hip speed, estimate' });
  m.push({ label: 'Braking steps', value: String(r.steps.length) });
  if (r.stop === null) rep.flags.push({ level: 'error', message: 'Athlete still moving at the end of the clip: keep recording until they stop.' });
  if (fps < 60) rep.flags.push({ level: 'check', message: `Clip is ${fps.toFixed(0)} fps: use 120+ fps for contact times.` });
  rep.steps = r.steps.map((s, i) => ({
    n: i + 1, foot: s.foot, frame: s.contactFrame, contactMs: Math.round(s.contactTime * 1000),
    flightMs: i === 0 ? null : Math.round(s.flightTimeBefore * 1000), lengthM: s.stepLength,
  }));
  Object.assign(rep.data, {
    entrySpeedMs: r.entrySpeed, stopDistanceM: r.stopDistance, timeToStopS: r.timeToStop,
    peakDecelMs2: r.peakDecel, brakingSteps: r.steps.length, crossFrame: r.cross, stopFrame: r.stop,
  });
  return rep;
}
