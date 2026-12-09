// Screens: rep counts with a pass / fail for every rep (PROVEN Measurement Rules v1, "Screens").
// A rep = the joint angle that drives the movement goes at least 30° away from where it started and
// comes back within 10°. Single-leg screens are counted per side. Criteria that need a front view are
// reported as "needs the front view" when the clip is side-on.
import type { PoseTrack } from './pose';
import { cleanTrack } from './steps';

export type ScreenId = 'scr_ohs' | 'scr_sls' | 'scr_hip' | 'scr_wall' | 'scr_ankle';
export interface ScreenRep { n: number; side: 'L' | 'R' | null; t: number; pass: boolean; fails: string[]; notChecked: string[] }
export interface ScreenResult { screen: ScreenId; reps: ScreenRep[]; required: number; perSide: boolean; view: 'front' | 'side'; complete: boolean; summary: string }

const P = (k: number[], i: number, w: number, h: number) => ({ x: k[i * 3] * w, y: k[i * 3 + 1] * h, v: k[i * 3 + 2] });
type Pt = { x: number; y: number };
const ang = (a: Pt, b: Pt, c: Pt) => { const v1 = [a.x - b.x, a.y - b.y], v2 = [c.x - b.x, c.y - b.y]; const d = Math.hypot(...v1) * Math.hypot(...v2); return d ? (Math.acos(Math.max(-1, Math.min(1, (v1[0] * v2[0] + v1[1] * v2[1]) / d))) * 180) / Math.PI : NaN; };
/** Lean of a segment from vertical (°, 0 = upright), top point → bottom point. */
const lean = (top: Pt, bottom: Pt) => (Math.atan2(Math.abs(top.x - bottom.x), Math.abs(bottom.y - top.y)) * 180) / Math.PI;

const SIDE = { L: { sh: 11, hip: 23, knee: 25, ank: 27, heel: 29, toe: 31, wr: 15 }, R: { sh: 12, hip: 24, knee: 26, ank: 28, heel: 30, toe: 32, wr: 16 } } as const;

export const SCREEN_RULES: Record<ScreenId, { name: string; required: number; perSide: boolean }> = {
  scr_ohs: { name: 'Overhead squat', required: 3, perSide: false },
  scr_sls: { name: 'Single-leg squat', required: 3, perSide: true },
  scr_hip: { name: 'Hip flexion knee raise', required: 3, perSide: true },
  scr_wall: { name: 'Wall drill (sprint position)', required: 3, perSide: true },
  scr_ankle: { name: 'Knee-to-wall ankle mobility', required: 3, perSide: true },
};

/** Front view when the shoulders are wide compared with the trunk's height. */
function viewOf(tr: PoseTrack): 'front' | 'side' {
  const r: number[] = [];
  for (const f of tr.frames) {
    const k = f.k; if (!k) continue;
    const a = P(k, 11, tr.w, tr.h), b = P(k, 12, tr.w, tr.h), c = P(k, 23, tr.w, tr.h);
    if (a.v > 0.3 && b.v > 0.3 && c.v > 0.3) r.push(Math.abs(a.x - b.x) / Math.max(1, Math.abs(c.y - a.y)));
  }
  r.sort((x, y) => x - y);
  return r.length && r[Math.floor(r.length / 2)] > 0.35 ? 'front' : 'side';
}

/** Peaks of a series that rise ≥ 30° above the valley before them and fall back within 10° of it. */
export function cycles(xs: (number | null)[], fps: number, minRise = 30, back = 10): number[] {
  const sm = xs.map((_, i) => { const w = xs.slice(Math.max(0, i - 2), i + 3).filter((v): v is number => v != null && Number.isFinite(v)); return xs[i] == null || !w.length ? null : w.reduce((a, b) => a + b, 0) / w.length; });
  const out: number[] = [];
  let valley: number | null = null, peakI = -1, peak = -Infinity, rising = false;
  for (let i = 0; i < sm.length; i++) {
    const v = sm[i];
    if (v == null) continue;
    if (valley == null) { valley = v; continue; }
    if (!rising) {
      if (v < valley) valley = v;
      else if (v - valley >= minRise) { rising = true; peak = v; peakI = i; }
    } else {
      if (v > peak) { peak = v; peakI = i; }
      if (v <= valley + back) {
        if (!out.length || peakI - out[out.length - 1] > fps * 0.6) out.push(peakI);
        rising = false; valley = v; peak = -Infinity;
      }
    }
  }
  return out;
}

export function countScreen(screen: ScreenId, tr0: PoseTrack): ScreenResult {
  const tr = cleanTrack(tr0).tr;
  const { w, h, fps } = tr;
  const rule = SCREEN_RULES[screen];
  const view = viewOf(tr);
  const g = (k: number[], i: number) => P(k, i, w, h);
  const ok = (k: number[] | null, ids: number[]): k is number[] => !!k && ids.every((i) => k[i * 3 + 2] > 0.3);
  const reps: ScreenRep[] = [];
  const frontOnly = (fails: string[], notChecked: string[], label: string, bad: boolean) => { if (view === 'front') { if (bad) fails.push(label); } else notChecked.push(`${label} (needs the front view)`); };

  if (screen === 'scr_ohs') {
    const drive = tr.frames.map((f) => { const k = f.k; if (!ok(k, [23, 24, 25, 26, 27, 28])) return null; return 180 - (ang(g(k, 23), g(k, 25), g(k, 27)) + ang(g(k, 24), g(k, 26), g(k, 28))) / 2; });
    cycles(drive, fps).forEach((i, n) => {
      const k = tr.frames[i].k!; const fails: string[] = [], notChecked: string[] = [];
      const hipY = (g(k, 23).y + g(k, 24).y) / 2, kneeY = (g(k, 25).y + g(k, 26).y) / 2;
      if (hipY < kneeY - 0.02 * h) fails.push('hips above knee height');
      for (const s of ['L', 'R'] as const) { const S = SIDE[s]; if (ok(k, [S.heel, S.toe]) && g(k, S.heel).y < g(k, S.toe).y - 0.015 * h) { fails.push('heels lift'); break; } }
      const S = SIDE.L;
      if (ok(k, [S.sh, S.hip, S.knee, S.ank])) { const d = Math.abs(lean(g(k, S.sh), g(k, S.hip)) - lean(g(k, S.knee), g(k, S.ank))); if (d > 15) fails.push(`trunk ${Math.round(d)}° off parallel to the shins`); }
      if (ok(k, [15, 16, 0]) && (g(k, 15).y > g(k, 0).y || g(k, 16).y > g(k, 0).y)) fails.push('arms drop below the head');
      if (view === 'front' && ok(k, [25, 26, 27, 28])) { const kneeW = Math.abs(g(k, 25).x - g(k, 26).x), ankW = Math.abs(g(k, 27).x - g(k, 28).x); frontOnly(fails, notChecked, 'knees cave in', kneeW < ankW * 0.8); } else frontOnly(fails, notChecked, 'knees cave in', false);
      reps.push({ n: n + 1, side: null, t: tr.frames[i].t, pass: !fails.length, fails, notChecked });
    });
  } else {
    for (const s of ['L', 'R'] as const) {
      const S = SIDE[s], O = SIDE[s === 'L' ? 'R' : 'L'];
      const drive = tr.frames.map((f) => {
        const k = f.k;
        if (screen === 'scr_sls') { // stance knee bends while the other foot is off the ground
          if (!ok(k, [S.hip, S.knee, S.ank, O.ank])) return null;
          return g(k, O.ank).y < g(k, S.ank).y - 0.03 * h ? 180 - ang(g(k, S.hip), g(k, S.knee), g(k, S.ank)) : 0;
        }
        if (screen === 'scr_ankle') { if (!ok(k, [S.knee, S.ank])) return null; return lean(g(k, S.knee), g(k, S.ank)); }
        // knee raise / wall drill: this side's thigh comes up (hip flexion)
        if (!ok(k, [S.sh, S.hip, S.knee])) return null;
        return 180 - ang(g(k, S.sh), g(k, S.hip), g(k, S.knee));
      });
      cycles(drive, fps, screen === 'scr_ankle' ? 15 : 30, screen === 'scr_ankle' ? 6 : 10).forEach((i) => {
        const k = tr.frames[i].k!; const fails: string[] = [], notChecked: string[] = [];
        if (screen === 'scr_sls') {
          const flex = 180 - ang(g(k, S.hip), g(k, S.knee), g(k, S.ank));
          if (flex < 60) fails.push(`knee bends only ${Math.round(flex)}°`);
          if (ok(k, [S.sh, S.hip]) && lean(g(k, S.sh), g(k, S.hip)) > 15) fails.push('trunk leans over 15°');
          frontOnly(fails, notChecked, 'knee drifts inside the foot', ok(k, [S.hip, S.knee, S.ank]) && Math.abs(g(k, S.knee).x - g(k, S.ank).x) > Math.abs(g(k, S.hip).x - g(k, S.ank).x) + 0.02 * w);
          frontOnly(fails, notChecked, 'pelvis drops over 10°', ok(k, [23, 24]) && (Math.atan2(Math.abs(g(k, 23).y - g(k, 24).y), Math.abs(g(k, 23).x - g(k, 24).x)) * 180) / Math.PI > 10);
        } else if (screen === 'scr_ankle') {
          const sh = lean(g(k, S.knee), g(k, S.ank));
          if (sh < 35) fails.push(`shin only ${Math.round(sh)}° forward`);
          if (ok(k, [S.heel, S.toe]) && g(k, S.heel).y < g(k, S.toe).y - 0.015 * h) fails.push('heel lifts');
        } else {
          const flex = 180 - ang(g(k, S.sh), g(k, S.hip), g(k, S.knee));
          const need = screen === 'scr_hip' ? 90 : 80;
          if (flex < need) fails.push(`thigh reaches ${Math.round(flex)}° (needs ${need}°)`);
          if (ok(k, [O.hip, O.knee, O.ank])) {
            if (screen === 'scr_hip' && ang(g(k, O.hip), g(k, O.knee), g(k, O.ank)) < 165) fails.push('standing knee bends');
            if (screen === 'scr_wall' && ok(k, [O.sh]) && ang(g(k, O.sh), g(k, O.hip), g(k, O.ank)) < 170) fails.push('ankle, hip and shoulder not in a line');
            if (screen === 'scr_wall' && Math.abs(lean(g(k, S.sh), g(k, S.hip)) - lean(g(k, O.knee), g(k, O.ank))) > 10) fails.push('trunk and stance shin not parallel');
          }
          if (screen === 'scr_hip') {
            if (ok(k, [S.sh, S.hip]) && lean(g(k, S.sh), g(k, S.hip)) > 10) fails.push('trunk leans over 10°');
            frontOnly(fails, notChecked, 'pelvis tilts over 5°', ok(k, [23, 24]) && (Math.atan2(Math.abs(g(k, 23).y - g(k, 24).y), Math.abs(g(k, 23).x - g(k, 24).x)) * 180) / Math.PI > 5);
          }
        }
        reps.push({ n: 0, side: s, t: tr.frames[i].t, pass: !fails.length, fails, notChecked });
      });
    }
    reps.sort((a, b) => a.t - b.t).forEach((r, i) => { r.n = i + 1; });
  }
  const per = (s: 'L' | 'R') => reps.filter((r) => r.side === s).length;
  const complete = rule.perSide ? per('L') >= rule.required && per('R') >= rule.required : reps.length >= rule.required;
  const failed = reps.filter((r) => !r.pass);
  const reasons = [...new Set(failed.flatMap((r) => r.fails))];
  const count = rule.perSide ? `${per('L')} left, ${per('R')} right` : `${reps.length} reps`;
  const summary = `${count}: ${reps.length - failed.length} pass, ${failed.length} fail${reasons.length ? ` (${reasons.join('; ')})` : ''}${complete ? '' : ` · incomplete: ${rule.required}${rule.perSide ? ' per side' : ''} required`}`;
  return { screen, reps, required: rule.required, perSide: rule.perSide, view, complete, summary };
}
