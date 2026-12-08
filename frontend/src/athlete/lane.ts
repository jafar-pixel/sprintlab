// One simple calibration: the lane. The coach taps the START mark and the FINISH mark on the ground,
// the app makes a level line between them, and the coach enters the real distance (filled from the test).
// The same two marks are the timing lines and the scale. Every foot contact is placed on the lane in metres.
// Checks stop impossible numbers from ever showing.
import type { PoseTrack } from './pose';

export interface Lane { start: [number, number]; finish: [number, number]; meters: number }
export const YARD = 0.9144;

/** The finish tap is levelled to the start tap: the lane is a horizontal line. */
export function levelLane(start: [number, number], finish: [number, number], meters: number): { lane: Lane; tilt: number } {
  return { lane: { start, finish: [finish[0], start[1]], meters }, tilt: Math.abs(finish[1] - start[1]) };
}

/** Metres per pixel along the lane (horizontal only). */
export function laneMPerPx(tr: Pick<PoseTrack, 'w'>, lane: Lane): number | null {
  const px = Math.abs(lane.finish[0] - lane.start[0]) * tr.w;
  return px > 5 && lane.meters > 0 ? lane.meters / px : null;
}

/** Where a foot is on the lane, in metres from the start mark (normalised x in). */
export function onLane(x: number, lane: Lane): number {
  return ((x - lane.start[0]) / (lane.finish[0] - lane.start[0])) * lane.meters;
}

/** The distance the test uses, read from the clip's name ("10-yd accel to decel", "30 m fly"); default 10 yd. */
export function laneDefault(name: string | null | undefined): { value: number; unit: 'yd' | 'm' } {
  const m = /(\d+(?:\.\d+)?)\s*-?\s*(yd|yards?|m|meters?|metres?)\b/i.exec(name ?? '');
  if (!m) return { value: 10, unit: 'yd' };
  return { value: Number(m[1]), unit: /^y/i.test(m[2]) ? 'yd' : 'm' };
}

export interface LaneCheck { level: 'error' | 'warn'; message: string }

// Frames hold flat keypoints: x, y, visibility per point (normalised 0-1).
const K = (k: number[], i: number) => ({ x: k[i * 3], y: k[i * 3 + 1], v: k[i * 3 + 2] });
const hipOf = (k: number[]) => { const a = K(k, 23), b = K(k, 24); return a.v > 0.3 && b.v > 0.3 ? { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } : null; };

/**
 * Is this lane usable? Checks, in plain words:
 *  - the two marks are far enough apart and level (camera side-on)
 *  - the athlete runs across the frame, not toward or away from the camera
 *  - the camera did not move
 *  - the scale fits the athlete's height
 */
export function laneChecks(tr: PoseTrack, lane: Lane, tilt: number, heightM: number | null): LaneCheck[] {
  const out: LaneCheck[] = [];
  const span = Math.abs(lane.finish[0] - lane.start[0]);
  if (span < 0.15) out.push({ level: 'error', message: 'The two marks are too close together on screen. Use marks further apart, or move the camera back.' });
  if (tilt > 0.08) out.push({ level: 'warn', message: 'The start and finish marks are not level on screen: the camera is not side-on to the lane, so distances will be off.' });
  if (tr.camera?.moving) out.push({ level: 'error', message: 'The camera moved during the clip. Put it on a tripod: a moving camera can’t measure distance.' });

  // Direction of travel: hips across the clip.
  const hips = tr.frames.map((f) => (f.k ? hipOf(f.k) : null)).filter((h): h is { x: number; y: number } => !!h);
  if (hips.length > 10) {
    const xs = hips.map((h) => h.x), ys = hips.map((h) => h.y);
    const dx = Math.max(...xs) - Math.min(...xs), dy = (Math.max(...ys) - Math.min(...ys)) * (tr.h / tr.w);
    if (dy > dx * 0.8) out.push({ level: 'warn', message: 'Part of the clip runs toward or away from the camera. Steps there are counted and timed, but their lengths can’t be measured — only side-on steps are.' });
  }

  // Scale vs the athlete: standing height in pixels × scale should be a human height.
  const mpp = laneMPerPx(tr, lane);
  if (mpp) {
    const heights = tr.frames.map((f) => {
      const k = f.k;
      if (!k || k.length < 99 || K(k, 0).v < 0.3) return null;
      return (Math.max(K(k, 27).y, K(k, 28).y) - K(k, 0).y) * tr.h;
    }).filter((h): h is number => h != null && h > 0).sort((a, b) => a - b);
    if (heights.length > 5) {
      const px = heights[Math.floor(heights.length * 0.9)]; // near-upright frames
      const est = px * mpp * 1.07;
      if (est < 1.0 || est > 2.3) out.push({ level: 'error', message: `With these marks the athlete would be ${est.toFixed(1)} m tall. Check that the marks are where the athlete runs and the distance is right.` });
      else if (heightM && Math.abs(est - heightM) / heightM > 0.2) out.push({ level: 'warn', message: `With these marks the athlete measures ${est.toFixed(2)} m tall; the profile says ${heightM.toFixed(2)} m. Check the marks.` });
    }
  }
  return out;
}

/** Human limits: a number past these is a calibration or tracking error, not a result. */
export const LIMITS = { stepM: [0.3, 3.0] as const, strideM: [0.6, 5.5] as const, speedMs: 12.5 };
export function implausible(s: { stepM: number | null; strideM: number | null; speedMs: number | null }): string | null {
  if (s.speedMs != null && s.speedMs > LIMITS.speedMs) return `Speed ${s.speedMs.toFixed(1)} m/s is faster than any human: the lane marks or distance are wrong.`;
  if (s.stepM != null && (s.stepM < LIMITS.stepM[0] || s.stepM > LIMITS.stepM[1])) return `A ${s.stepM.toFixed(2)} m step isn't possible: the lane marks or distance are wrong, or the wrong person is tracked.`;
  if (s.strideM != null && s.strideM > LIMITS.strideM[1]) return `A ${s.strideM.toFixed(2)} m stride isn't possible: check the lane marks.`;
  return null;
}
