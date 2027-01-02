// Live rep count while a set is filmed: each camera frame's pose is added to a growing track and the
// same counter that reads a finished clip (videoReps) counts it again, so the live count and the clip's
// count agree. The voice says a number only when a new rep is counted, so a slow athlete hears it slowly.
import type { PoseFrame, PoseTrack } from '../pose';
import { hipOfK, liveAthlete } from '../pose';
import { countVideoReps } from '../videoReps';
import type { Mode } from '../trainingReps';

export interface LiveCount { reps: number; times: number[]; tracked_pct: number; source: 'camera' | 'sensor' }

export class LiveTrack {
  frames: PoseFrame[] = [];
  private prev: { x: number; y: number } | null = null;
  w: number; h: number;
  constructor(w: number, h: number) { this.w = w; this.h = h; }
  add(t: number, people: number[][]) {
    const k = liveAthlete(people, this.prev);
    if (k) this.prev = hipOfK(k);
    this.frames.push({ t: +t.toFixed(3), k });
  }
  track(): PoseTrack {
    const n = this.frames.length, dur = n > 1 ? this.frames[n - 1].t - this.frames[0].t : 0;
    return { fps: dur > 0 ? Math.round((n - 1) / dur) : 15, w: this.w, h: this.h, frames: this.frames, model: 'mediapipe-pose-full@live' };
  }
  count(mode: Mode | null, exercise?: string | null): LiveCount {
    const vr = countVideoReps(this.track(), mode, exercise, { live: true });
    return { reps: vr.unit === 's' ? 0 : vr.reps, times: vr.times, tracked_pct: vr.tracked_pct, source: 'camera' };
  }
}

/** What the voice says for a newly counted rep: the number, then "target reached" when it reaches the target.
 *  Counting goes on past the target; the athlete or coach ends the set. */
export function repCue(n: number, target: number): string[] {
  const out = [`n${n}`];
  if (n === target) out.push('target-reached');
  return out;
}
