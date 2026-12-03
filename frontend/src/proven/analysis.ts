// PROVEN Flow analysis: pure functions on SprintLab's own outputs
// (CoM track, merged ground contacts, joint series). Mirrors SprintLab's
// CoMTab timing math so the report matches what the telemetry panel shows.

import type { GroundContactEvent } from '../components/dashboard/useSprintMetrics';
import { applyLimiters } from './limiters';
import type { LimiterResult } from './limiters';

export type Dir = 'ltr' | 'rtl';

export interface P { x: number; y: number }

/** A CoM sample is missing when pose found no one (SprintLab stores 0,0). */
const valid = (p: P | undefined): p is P => !!p && !(p.x === 0 && p.y === 0);

/** Direction of travel from where the hips start and end. */
export function detectDirection(com: P[]): Dir | null {
  const pts = com.filter(valid);
  if (pts.length < 5) return null;
  const k = Math.max(1, Math.floor(pts.length * 0.1));
  const avg = (arr: P[]) => arr.reduce((s, p) => s + p.x, 0) / arr.length;
  const first = avg(pts.slice(0, k));
  const last = avg(pts.slice(-k));
  if (Math.abs(last - first) < 1) return null;
  return last > first ? 'ltr' : 'rtl';
}

/**
 * Fractional frame where the CoM (pose pixels) crosses a vertical line at markerX.
 * Same rule as SprintLab CoMTab.findCrossing, but skips frames with no pose.
 */
export function findCrossing(com: P[], markerX: number, dir: Dir, startFrom = 0): number | null {
  const pos = dir === 'ltr';
  let prevIdx = -1;
  for (let fi = Math.max(0, startFrom); fi < com.length; fi++) {
    if (!valid(com[fi])) continue;
    if (prevIdx >= 0) {
      const prev = com[prevIdx].x;
      const curr = com[fi].x;
      const crosses = pos ? prev < markerX && curr >= markerX : prev > markerX && curr <= markerX;
      if (crosses) {
        const frac = Math.abs((markerX - prev) / (curr - prev));
        return prevIdx + frac * (fi - prevIdx);
      }
    }
    prevIdx = fi;
  }
  return null;
}

/** Linear interpolation of a per-frame series at a fractional frame. */
export function interp(series: number[], frac: number): number {
  const lo = Math.max(0, Math.floor(frac));
  const hi = Math.min(lo + 1, series.length - 1);
  const t = frac - lo;
  return (series[lo] ?? 0) * (1 - t) + (series[hi] ?? 0) * t;
}

interface KP { x: number; y: number; score: number }

/** Shank + thigh + trunk as a share of standing height (Drillis & Contini
 *  segment proportions: knee 0.285 H, ankle 0.039 H, hip 0.530 H, shoulder 0.818 H). */
export const LEG_TRUNK_FRACTION = (0.285 - 0.039) + (0.530 - 0.285) + (0.818 - 0.530);

/**
 * Pixels per metre from the athlete's own body, for a side-on camera.
 * A segment seen side-on can only look shorter than it is (never longer),
 * so a high percentile of each segment's length across the clip is used.
 * COCO-WholeBody indices: 5/6 shoulders, 11/12 hips, 13/14 knees, 15/16 ankles.
 */
export function bodyScalePxPerMeter(
  getKeypoints: (f: number) => KP[],
  nFrames: number,
  heightM: number,
  minScore = 0.5,
): number | null {
  if (!(heightM > 0.8 && heightM < 2.5) || nFrames < 3) return null;
  const shank: number[] = [];
  const thigh: number[] = [];
  const trunk: number[] = [];
  const ok = (p?: KP) => !!p && p.score >= minScore;
  const d = (a: KP, b: KP) => Math.hypot(a.x - b.x, a.y - b.y);
  for (let f = 0; f < nFrames; f++) {
    const k = getKeypoints(f);
    if (!k || k.length < 17) continue;
    for (const [hip, knee, ankle] of [[11, 13, 15], [12, 14, 16]] as const) {
      if (ok(k[knee]) && ok(k[ankle])) shank.push(d(k[knee], k[ankle]));
      if (ok(k[hip]) && ok(k[knee])) thigh.push(d(k[hip], k[knee]));
    }
    if (ok(k[5]) && ok(k[6]) && ok(k[11]) && ok(k[12])) {
      const sh = { x: (k[5].x + k[6].x) / 2, y: (k[5].y + k[6].y) / 2, score: 1 };
      const hp = { x: (k[11].x + k[12].x) / 2, y: (k[11].y + k[12].y) / 2, score: 1 };
      trunk.push(d(sh, hp));
    }
  }
  if (shank.length < 5 || thigh.length < 5 || trunk.length < 5) return null;
  const p90 = (a: number[]) => {
    const s = [...a].sort((x, y) => x - y);
    return s[Math.min(s.length - 1, Math.floor(s.length * 0.9))];
  };
  const sumPx = p90(shank) + p90(thigh) + p90(trunk);
  return sumPx / (LEG_TRUNK_FRACTION * heightM);
}

/**
 * Hip-midpoint track straight from the pose (same rule as SprintLab's CoM:
 * both hips at score ≥ 0.35, else 0,0). Available before any calibration.
 */
export function hipTrack(getKeypoints: (f: number) => KP[], nFrames: number, minScore = 0.35): P[] {
  const out: P[] = [];
  for (let f = 0; f < nFrames; f++) {
    const k = getKeypoints(f);
    const l = k?.[11];
    const r = k?.[12];
    out.push(l && r && l.score >= minScore && r.score >= minScore
      ? { x: (l.x + r.x) / 2, y: (l.y + r.y) / 2 }
      : { x: 0, y: 0 });
  }
  return out;
}

/** First movement: hips move more than 1% of the frame width from where they
 *  start (SprintLab's own proposal rule, using the first frame with a pose). */
export function firstMovementFrame(track: P[], frameW: number): number | null {
  const i0 = track.findIndex(valid);
  if (i0 < 0) return null;
  const thr = frameW > 0 ? frameW * 0.01 : 5;
  for (let fi = i0 + 1; fi < track.length; fi++) {
    if (valid(track[fi]) && Math.abs(track[fi].x - track[i0].x) > thr) return fi;
  }
  return null;
}

/** Parse 70, 70in, 5'10, 5' 10", 5-10, 178cm, 1.78m → metres. */
export function parseHeight(s: string): number | null {
  const t = s.trim().toLowerCase();
  if (!t) return null;
  let m = t.match(/^(\d)\s*['’\- ]\s*(\d{1,2}(?:\.\d+)?)\s*(?:"|”|in)?$/);
  if (m) return (+m[1] * 12 + +m[2]) * 0.0254;
  m = t.match(/^(\d+(?:\.\d+)?)\s*cm$/);
  if (m) return +m[1] / 100;
  m = t.match(/^(\d(?:\.\d+)?)\s*m$/);
  if (m) return +m[1];
  m = t.match(/^(\d+(?:\.\d+)?)\s*(?:in|")?$/);
  if (m) {
    const v = +m[1];
    if (v >= 36 && v <= 96) return v * 0.0254; // inches
    if (v >= 100 && v <= 230) return v / 100; // cm
  }
  return null;
}

export type FlagLevel = 'check' | 'error';

export interface Flag {
  level: FlagLevel;
  message: string;
  /** Frame to jump to when the coach reviews it. */
  frame?: number;
}

/**
 * Quality checks on the ground contacts inside [f0, f1].
 * The demo shows SprintLab can miss steps; these find where.
 */
export function contactFlags(
  contacts: GroundContactEvent[],
  fps: number,
  f0: number,
  f1: number,
  maxContact: number,
): Flag[] {
  const flags: Flag[] = [];
  const inWin = contacts
    .filter((c) => c.contactFrame >= f0 - 1 && c.contactFrame <= f1 + 1)
    .sort((a, b) => a.contactFrame - b.contactFrame);

  if (inWin.length === 0) {
    flags.push({ level: 'error', message: 'No ground contacts found in the measured zone.' });
    return flags;
  }

  // Same foot twice in a row → a step between was likely missed.
  for (let i = 1; i < inWin.length; i++) {
    if (inWin[i].foot === inWin[i - 1].foot) {
      flags.push({
        level: 'check',
        message: `${cap(inWin[i].foot)} foot twice in a row (frames ${inWin[i - 1].contactFrame} and ${inWin[i].contactFrame}). A step between may be missed.`,
        frame: Math.round((inWin[i - 1].contactFrame + inWin[i].contactFrame) / 2),
      });
    }
  }

  // Unusually long gap between touchdowns → missed step.
  const gaps: number[] = [];
  for (let i = 1; i < inWin.length; i++) gaps.push(inWin[i].contactFrame - inWin[i - 1].contactFrame);
  if (gaps.length >= 2) {
    const med = median(gaps);
    gaps.forEach((g, i) => {
      if (g > med * 1.6) {
        const a = inWin[i].contactFrame;
        const b = inWin[i + 1].contactFrame;
        // Skip if already flagged as a same-foot pair.
        if (inWin[i].foot !== inWin[i + 1].foot) {
          flags.push({
            level: 'check',
            message: `Long gap between touchdowns (frames ${a}–${b}, ${(g / fps).toFixed(3)} s vs typical ${(med / fps).toFixed(3)} s). A step may be missed.`,
            frame: Math.round((a + b) / 2),
          });
        }
      }
    });
  }

  // Contact times outside a believable sprint range.
  inWin.forEach((c) => {
    if (c.contactTime < 0.06 || c.contactTime > maxContact) {
      flags.push({
        level: 'check',
        message: `Contact at frame ${c.contactFrame} lasts ${(c.contactTime * 1000).toFixed(0)} ms, outside the expected range. Check touchdown and lift-off.`,
        frame: c.contactFrame,
      });
    }
  });

  return flags;
}

export interface Metric {
  label: string;
  value: string;
  note?: string;
}

export interface FlowReport {
  testId: string;
  testName: string;
  athlete: string;
  recordedAt: string;
  fps: number;
  direction: Dir;
  metrics: Metric[];
  flags: Flag[];
  /** Limiter rules from the PROVEN database, applied to this rep. */
  limiters: LimiterResult[];
  /** Raw numbers for saving to the athlete record. */
  data: Record<string, number | null>;
}

export interface ReportInput {
  testId: string;
  testName: string;
  athlete: string;
  mode: 'static' | 'flying';
  zoneMeters: number;
  fps: number;
  dir: Dir;
  com: P[];
  comX: number[]; // metres, SprintLab comSeries.x
  contacts: GroundContactEvent[];
  startLineX: number; // pose pixels
  finishLineX: number;
  firstMovement: number | null;
  shin: { left: number[]; right: number[] };
  torso: number[];
}

export function buildReport(r: ReportInput): FlowReport {
  const flags: Flag[] = [];
  const metrics: Metric[] = [];
  const data: Record<string, number | null> = {};
  const fpsNote = r.fps < 100 ? `Video is ${Math.round(r.fps)} fps; 200+ fps is needed for contact-time accuracy.` : null;
  if (fpsNote) flags.push({ level: 'check', message: fpsNote });

  let f0: number;
  let f1: number;

  if (r.mode === 'static') {
    if (r.firstMovement === null) {
      flags.push({ level: 'error', message: 'First movement not detected.' });
      return { ...base(r), metrics, flags, data, limiters: [] };
    }
    f0 = r.firstMovement;
    const cross = findCrossing(r.com, r.finishLineX, r.dir, f0);
    if (cross === null) {
      flags.push({ level: 'error', message: 'Hips never cross the finish line in this clip.' });
      f1 = r.com.length - 1;
      data.time = null;
    } else {
      f1 = cross;
      const t = (cross - f0) / r.fps;
      data.time = t;
      metrics.push({
        label: `0–${Math.round(r.zoneMeters / 0.9144)} yd time`,
        value: `${t.toFixed(2)} s`,
        note: 'First movement to hips crossing the line (video)',
      });
    }
  } else {
    const entry = findCrossing(r.com, r.startLineX, r.dir, 0);
    const exit = entry !== null ? findCrossing(r.com, r.finishLineX, r.dir, Math.floor(entry)) : null;
    if (entry === null || exit === null || exit <= entry) {
      flags.push({
        level: 'error',
        message: entry === null ? 'Hips never reach the entry line.' : 'Hips never reach the exit line.',
      });
      return { ...base(r), metrics, flags, data, limiters: [] };
    }
    f0 = entry;
    f1 = exit;
    const t = (exit - entry) / r.fps;
    const dist = Math.abs(interp(r.comX, exit) - interp(r.comX, entry));
    const v = t > 0 ? dist / t : 0;
    data.time = t;
    data.velocity = v;
    metrics.push({ label: 'Zone time', value: `${t.toFixed(3)} s`, note: `Hips from entry to exit line` });
    metrics.push({ label: 'Average velocity', value: `${v.toFixed(2)} m/s`, note: `${(v * 2.23694).toFixed(1)} mph` });
  }

  // Contacts inside the measured zone.
  const zone = r.contacts
    .filter((c) => c.contactFrame >= f0 - 1 && c.contactFrame <= f1)
    .sort((a, b) => a.contactFrame - b.contactFrame);
  const gct = zone.map((c) => c.contactTime).filter((v) => v > 0);
  const flight = zone.map((c) => c.flightTimeBefore).filter((v) => v > 0);
  const stepLen = zone.map((c) => c.stepLength).filter((v): v is number => v != null && v > 0);
  const stepFreq = zone.map((c) => c.stepFrequency).filter((v): v is number => v != null && v > 0);

  data.steps = zone.length;
  data.avgContact = gct.length ? mean(gct) : null;
  data.avgFlight = flight.length ? mean(flight) : null;
  data.avgStepLength = stepLen.length ? mean(stepLen) : null;
  data.avgStepFreq = stepFreq.length ? mean(stepFreq) : null;

  metrics.push({ label: 'Steps', value: `${zone.length}` });
  if (data.avgContact != null) metrics.push({ label: 'Avg contact time', value: `${Math.round(data.avgContact * 1000)} ms` });
  if (data.avgFlight != null) metrics.push({ label: 'Avg flight time', value: `${Math.round(data.avgFlight * 1000)} ms` });
  if (data.avgStepLength != null) metrics.push({ label: 'Avg step length', value: `${data.avgStepLength.toFixed(2)} m` });
  if (data.avgStepFreq != null) metrics.push({ label: 'Avg step frequency', value: `${data.avgStepFreq.toFixed(2)} Hz` });

  // Start-specific: first step and projection angles at first touchdown.
  if (r.mode === 'static' && zone.length > 0) {
    const first = zone[0];
    data.firstContact = first.contactTime;
    data.firstStepLength = first.stepLength;
    const shinSeries = first.foot === 'left' ? r.shin.left : r.shin.right;
    const shin = shinSeries[first.contactFrame];
    const torso = r.torso[first.contactFrame];
    data.firstShinAngle = shin ?? null;
    data.firstTorsoAngle = torso ?? null;
    metrics.push({ label: 'First contact time', value: `${Math.round(first.contactTime * 1000)} ms` });
    if (first.stepLength != null) metrics.push({ label: 'First step length', value: `${first.stepLength.toFixed(2)} m`, note: 'From the start line' });
    if (shin != null) metrics.push({ label: 'Shin angle, 1st touchdown', value: `${shin.toFixed(0)}°`, note: 'From horizontal; lower = more projection' });
    if (torso != null) metrics.push({ label: 'Torso angle, 1st touchdown', value: `${torso.toFixed(0)}°`, note: 'From horizontal; 90° = upright' });
  }

  flags.push(...contactFlags(r.contacts, r.fps, f0, f1, r.mode === 'static' ? 0.4 : 0.3));

  // Torso angle averaged over the zone (max-velocity posture).
  let zoneTorso: number | null = null;
  if (r.mode === 'flying') {
    const a = Math.max(0, Math.floor(f0));
    const b = Math.min(r.torso.length - 1, Math.ceil(f1));
    const vals = r.torso.slice(a, b + 1).filter((v) => Number.isFinite(v));
    zoneTorso = vals.length ? mean(vals) : null;
    data.zoneTorso = zoneTorso;
  }
  const limiters = applyLimiters(r.mode, {
    firstTouchdownTorso: data.firstTorsoAngle ?? null,
    firstTouchdownShin: data.firstShinAngle ?? null,
    firstStepLength: data.firstStepLength ?? null,
    zoneContactMs: data.avgContact != null ? data.avgContact * 1000 : null,
    zoneTorso,
    zoneStepFreq: data.avgStepFreq ?? null,
  });

  return { ...base(r), metrics, flags, data, limiters };
}

function base(r: ReportInput) {
  return {
    testId: r.testId,
    testName: r.testName,
    athlete: r.athlete,
    recordedAt: new Date().toISOString(),
    fps: r.fps,
    direction: r.dir,
  };
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const mean = (a: number[]) => a.reduce((s, v) => s + v, 0) / a.length;
function median(a: number[]) {
  const s = [...a].sort((x, y) => x - y);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}
