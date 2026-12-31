import { angle, fixSides, type PoseTrack } from './pose';

/**
 * What the athlete is doing in a clip, read from the pose itself (no tag needed).
 * run   — legs cycle out of phase (one knee drives while the other extends) or the body travels.
 * lower — knees bend and extend together with little travel (squat, jump, hinge).
 * upper — legs stay still while an arm moves through a large range (shoulder test, arm raise).
 * still — nothing moves much (posture hold).
 */
export type MovementKind = 'run' | 'lower' | 'upper' | 'still' | 'unknown';

export interface Movement {
  kind: MovementKind;
  label: string;
  kneeRange: number | null;   // degrees, the larger knee's 5th–95th percentile range
  armRange: number | null;    // degrees, the larger arm's range
  /** Arm elevation = angle between the trunk (shoulder→hip) and the upper arm (shoulder→elbow): 0 at the side, 180 straight up. */
  shoulder: { left: number; right: number; leftAt: number; rightAt: number; diff: number; trunkAtPeak: number; raises: number; view: 'front' | 'side' } | null;
}

const LABEL: Record<MovementKind, string> = {
  run: 'Running',
  lower: 'Lower-body movement',
  upper: 'Shoulder / arm movement',
  still: 'Holding still',
  unknown: 'Not recognised',
};

/** Short clip names for each movement. */
export const MOVE_NAME: Record<Exclude<MovementKind, 'unknown'>, string> = { run: 'Sprint', lower: 'Lower body', upper: 'Shoulder / arm', still: 'Posture hold' };

const pct = (xs: number[], p: number) => { const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.max(0, Math.round((p / 100) * (s.length - 1))))]; };
const range = (xs: number[]) => (xs.length ? pct(xs, 95) - pct(xs, 5) : 0);
function corr(a: number[], b: number[]) {
  const n = a.length; if (n < 3) return 0;
  const ma = a.reduce((s, x) => s + x, 0) / n, mb = b.reduce((s, x) => s + x, 0) / n;
  let sab = 0, saa = 0, sbb = 0;
  for (let i = 0; i < n; i++) { const da = a[i] - ma, db = b[i] - mb; sab += da * db; saa += da * da; sbb += db * db; }
  return saa && sbb ? sab / Math.sqrt(saa * sbb) : 0;
}

/** Count raises: rises above 60% of the peak after dropping below 35% of it. */
function countRaises(xs: number[], peak: number) {
  let up = false, n = 0;
  for (const x of xs) {
    if (!up && x >= peak * 0.6) { up = true; n++; }
    else if (up && x <= peak * 0.35) up = false;
  }
  return n;
}

export function recognize(tr: PoseTrack | null): Movement {
  const none: Movement = { kind: 'unknown', label: LABEL.unknown, kneeRange: null, armRange: null, shoulder: null };
  if (!tr) return none;
  const t: number[] = [], lK: number[] = [], rK: number[] = [], lA: number[] = [], rA: number[] = [], trunk: number[] = [], hipX: number[] = [], bodyH: number[] = [], shW: number[] = [];
  for (const f of tr.frames) {
    if (!f.k) continue;
    const k = fixSides(f.k);
    const g = (i: number) => ({ x: k[i * 3] * tr.w, y: k[i * 3 + 1] * tr.h, v: k[i * 3 + 2] });
    if (![11, 12, 13, 14, 23, 24, 25, 26, 27, 28].every((i) => g(i).v > 0.4)) continue;
    const sh = { x: (g(11).x + g(12).x) / 2, y: (g(11).y + g(12).y) / 2 }, hp = { x: (g(23).x + g(24).x) / 2, y: (g(23).y + g(24).y) / 2 };
    t.push(f.t);
    lK.push(180 - angle(g(23), g(25), g(27))); rK.push(180 - angle(g(24), g(26), g(28)));
    lA.push(angle(g(23), g(11), g(13))); rA.push(angle(g(24), g(12), g(14)));
    trunk.push((Math.atan2(Math.abs(sh.x - hp.x), hp.y - sh.y) * 180) / Math.PI);
    hipX.push(hp.x); bodyH.push(Math.abs((g(27).y + g(28).y) / 2 - sh.y)); shW.push(Math.abs(g(11).x - g(12).x));
  }
  if (t.length < 12) return none;
  const H = pct(bodyH, 50) || 1;
  const kneeRange = Math.max(range(lK), range(rK));
  const armRange = Math.max(range(lA), range(rA));
  const travel = range(hipX) / H;
  const kneesTogether = corr(lK, rK);
  const legsMove = kneeRange >= 30;
  let kind: MovementKind;
  if (legsMove && (travel >= 0.6 || tr.camera?.moving || kneesTogether < 0.2)) kind = 'run';
  else if (legsMove) kind = 'lower';
  else if (armRange >= 40) kind = 'upper';
  else kind = 'still';

  let shoulder: Movement['shoulder'] = null;
  if (kind === 'upper') {
    const li = lA.indexOf(Math.max(...lA)), ri = rA.indexOf(Math.max(...rA));
    const left = pct(lA, 98), right = pct(rA, 98);
    const main = left >= right ? lA : rA;
    const peakI = left >= right ? li : ri;
    // Shoulders wide apart relative to body height = facing the camera.
    const view = pct(shW, 50) / H > 0.15 ? 'front' : 'side';
    shoulder = { left, right, leftAt: t[li], rightAt: t[ri], diff: Math.abs(left - right), trunkAtPeak: trunk[peakI], raises: countRaises(main, Math.max(...main)), view };
  }
  return { kind, label: LABEL[kind], kneeRange, armRange, shoulder };
}

/** Live arm elevation for one pose (0 at the side, 180 straight up). */
export function armsAt(k: number[] | null, w: number, h: number): { left: number; right: number } | null {
  if (!k) return null;
  const f = fixSides(k);
  const g = (i: number) => ({ x: f[i * 3] * w, y: f[i * 3 + 1] * h, v: f[i * 3 + 2] });
  if (![11, 12, 13, 14, 23, 24].every((i) => g(i).v > 0.4)) return null;
  return { left: angle(g(23), g(11), g(13)), right: angle(g(24), g(12), g(14)) };
}
