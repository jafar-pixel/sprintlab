// Sports analysis of one clip from its own pose track (no assessment needed).
// Everything here is measured from the video: per-step events, ground contact,
// foot placement vs hip, knee drive, trunk, left/right — each with the times it was seen,
// so the coach can jump straight to the frame.

import { anglesOf, footStrikes } from './pose';
import type { PoseTrack } from './pose';
import { cleanTrack, sprintLabSteps } from './steps';

export interface Step { t: number; side: 'L' | 'R'; contactMs: number | null; footAheadPct: number | null; kneeAtStrike: number | null; x: number | null; y: number | null; manual?: boolean; issue?: string | null }
export interface Finding {
  key: string;                 // PROVEN fault key
  name: string;
  value: number; unit: string;
  threshold: string;
  times: number[];             // where to look (seconds)
  severity: 'watch' | 'fix';
  note: string;
}
export interface ClipAnalysis { steps: Step[]; findings: Finding[]; numbers: Record<string, number>; direction: 1 | -1 | 0 }

const K = (k: number[], i: number) => ({ x: k[i * 3], y: k[i * 3 + 1], v: k[i * 3 + 2] });
const med = (xs: number[]) => { if (!xs.length) return NaN; const s = [...xs].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };
const r1 = (x: number) => Math.round(x * 10) / 10;

/** Which way the athlete travels across the frame (+1 → right, -1 → left, 0 = in place). */
export function travelDirection(tr: PoseTrack): 1 | -1 | 0 {
  const xs = tr.frames.flatMap((f) => (f.k && f.k[23 * 3 + 2] > 0.4 ? [(f.k[69] + f.k[72]) / 2] : []));
  if (xs.length < 6) return 0;
  const d = med(xs.slice(-5)) - med(xs.slice(0, 5));
  return Math.abs(d) < 0.08 ? 0 : d > 0 ? 1 : -1;
}

/** Body height in frame units (nose to lowest ankle), median over the clip. */
function bodyH(tr: PoseTrack) {
  return med(tr.frames.flatMap((f) => (f.k ? [Math.max(f.k[27 * 3 + 1], f.k[28 * 3 + 1]) - f.k[1]] : [])).filter((x) => x > 0.05));
}

/** Which way the athlete faces (+1 right, -1 left): nose vs ears, works even when the camera follows the runner. */
export function facingDirection(tr: PoseTrack): 1 | -1 | 0 {
  const xs = tr.frames.flatMap((f) => {
    const k = f.k;
    if (!k || k[2] < 0.3) return [];
    const ears = [7, 8].filter((i) => k[i * 3 + 2] > 0.2);
    if (!ears.length) return [];
    const ex = ears.reduce((a, i) => a + k[i * 3], 0) / ears.length;
    return [Math.sign(k[0] - ex)];
  });
  if (xs.length < 5) return 0;
  const m = xs.reduce((a, b) => a + b, 0) / xs.length;
  return Math.abs(m) < 0.3 ? 0 : m > 0 ? 1 : -1;
}

/**
 * Steps from how far apart the feet are (relative to the body), so a camera that pans
 * with the runner still works. Each time the feet are furthest apart one foot is landing
 * in front: a peak with the left foot ahead = left touchdown, right ahead = right touchdown.
 * The time is then snapped to the frame where that foot is lowest (on the ground).
 */
export function separationStrikes(tr: PoseTrack): { t: number; side: 'L' | 'R' }[] {
  const dir = travelDirection(tr) || facingDirection(tr);
  if (!dir) return [];
  const H = bodyH(tr);
  if (!Number.isFinite(H) || H <= 0) return [];
  const raw = tr.frames.map((f) => (f.k && f.k[27 * 3 + 2] > 0.3 && f.k[28 * 3 + 2] > 0.3 ? (dir * (f.k[27 * 3] - f.k[28 * 3])) / H : NaN));
  const d = raw.map((_, i) => { const w = raw.slice(Math.max(0, i - 1), i + 2).filter(Number.isFinite); return w.length ? w.reduce((a, b) => a + b, 0) / w.length : NaN; });
  const mags = d.filter(Number.isFinite).map(Math.abs).sort((a, b) => a - b);
  if (mags.length < 8) return [];
  const thr = Math.max(0.03, mags[Math.floor(mags.length * 0.9)] * 0.35);
  const minGap = Math.max(2, Math.round(0.12 * tr.fps));
  const out: { t: number; side: 'L' | 'R'; i: number }[] = [];
  for (let i = 1; i < d.length - 1; i++) {
    const v = d[i];
    if (!Number.isFinite(v) || Math.abs(v) < thr) continue;
    const win = d.slice(Math.max(0, i - minGap), i + minGap + 1).filter(Number.isFinite);
    const isPeak = v > 0 ? v === Math.max(...win) : v === Math.min(...win);
    if (!isPeak) continue;
    const side: 'L' | 'R' = v > 0 ? 'L' : 'R';
    const last = out[out.length - 1];
    if (last && last.side === side) { if (Math.abs(v) > Math.abs(d[last.i])) out[out.length - 1] = { t: tr.frames[i].t, side, i }; continue; }
    if (last && i - last.i < minGap) continue;
    out.push({ t: tr.frames[i].t, side, i });
  }
  // snap each to the lowest point of the landing foot nearby (contact)
  const reach = Math.max(1, Math.round(0.08 * tr.fps));
  return out.map(({ side, i }) => {
    const ank = side === 'L' ? 27 : 28;
    let best = i, by = -Infinity;
    for (let j = Math.max(0, i - reach); j <= Math.min(tr.frames.length - 1, i + reach); j++) {
      const k = tr.frames[j].k;
      if (k && k[ank * 3 + 2] > 0.3 && k[ank * 3 + 1] > by) { by = k[ank * 3 + 1]; best = j; }
    }
    return { t: tr.frames[best].t, side };
  });
}

/** True when the athlete barely moves across the frame while stepping (camera follows them). */
export function cameraFollows(tr: PoseTrack, steps: Step[]): boolean {
  return steps.length >= 4 && travelDirection(tr) === 0;
}

/** Per-step events: which foot, ground contact time, foot placement ahead of the hip, knee bend at touchdown. */
export function stepsOf(raw: PoseTrack): Step[] {
  const tr = cleanTrack(raw).tr;
  // Footsteps the SprintLab way (same engine as the PROVEN Lab), on the cleaned, ground-fixed track.
  const planted = sprintLabSteps(tr);
  if (planted.length >= 2) {
    const H = bodyH(tr), dir = travelDirection(tr);
    return planted.map((p) => {
      const k = tr.frames[p.i]?.k;
      const hip = p.side === 'L' ? 23 : 24, knee = p.side === 'L' ? 25 : 26, ank = p.side === 'L' ? 27 : 28;
      let footAheadPct: number | null = null, kneeAtStrike: number | null = null;
      if (k) {
        const hp = K(k, hip), an = K(k, ank), kn = K(k, knee);
        if (dir && Number.isFinite(H) && hp.v > 0.4 && an.v > 0.4 && !p.issue) footAheadPct = r1((100 * dir * (an.x - hp.x)) / H);
        if (hp.v > 0.4 && kn.v > 0.4 && an.v > 0.4) {
          const v1 = [(hp.x - kn.x) * tr.w, (hp.y - kn.y) * tr.h], v2 = [(an.x - kn.x) * tr.w, (an.y - kn.y) * tr.h];
          const c = (v1[0] * v2[0] + v1[1] * v2[1]) / (Math.hypot(...v1) * Math.hypot(...v2));
          kneeAtStrike = Math.round(180 - (Math.acos(Math.max(-1, Math.min(1, c))) * 180) / Math.PI);
        }
      }
      return { t: p.t, side: p.side, contactMs: p.contactMs, footAheadPct, kneeAtStrike, x: p.x, y: p.y, issue: p.issue };
    });
  }
  // No planted feet (camera follows the runner, the ground moves in the picture): timing from the legs scissoring.
  const sep = separationStrikes(tr);
  const strikes: { t: number; side: 'L' | 'R' | null }[] = sep.length >= 2 ? sep : footStrikes(tr).map((t) => ({ t, side: null }));
  const H = bodyH(tr);
  const dir = travelDirection(tr);
  const out: Step[] = [];
  for (const st of strikes) {
    const t = st.t;
    const i = Math.min(tr.frames.length - 1, Math.round(t * tr.fps));
    const k = tr.frames[i]?.k;
    if (!k) continue;
    const l = K(k, 27), r = K(k, 28);
    const side: 'L' | 'R' = st.side ?? (l.y >= r.y ? 'L' : 'R');
    const ank = side === 'L' ? 27 : 28, hip = side === 'L' ? 23 : 24, knee = side === 'L' ? 25 : 26;
    // Ground contact: frames around the strike where that ankle stays within 1.5% of body height of its lowest point.
    let contactMs: number | null = null;
    const yAt = (j: number) => { const f = tr.frames[j]?.k; return f && f[ank * 3 + 2] > 0.4 ? f[ank * 3 + 1] : NaN; };
    const y0 = yAt(i);
    if (Number.isFinite(y0) && Number.isFinite(H)) {
      const tol = 0.015 * H;
      let a = i, b = i;
      while (a > 0 && Math.abs(yAt(a - 1) - y0) <= tol) a--;
      while (b < tr.frames.length - 1 && Math.abs(yAt(b + 1) - y0) <= tol) b++;
      contactMs = Math.round(((b - a + 1) / tr.fps) * 1000);
    }
    const hp = K(k, hip), an = K(k, ank), kn = K(k, knee);
    const footAheadPct = dir && Number.isFinite(H) && hp.v > 0.4 && an.v > 0.4 ? r1((100 * dir * (an.x - hp.x)) / H) : null;
    let kneeAtStrike: number | null = null;
    if (hp.v > 0.4 && kn.v > 0.4 && an.v > 0.4) {
      const v1 = [hp.x * tr.w - kn.x * tr.w, hp.y * tr.h - kn.y * tr.h], v2 = [an.x * tr.w - kn.x * tr.w, an.y * tr.h - kn.y * tr.h];
      const c = (v1[0] * v2[0] + v1[1] * v2[1]) / (Math.hypot(...v1) * Math.hypot(...v2));
      kneeAtStrike = Math.round(180 - (Math.acos(Math.max(-1, Math.min(1, c))) * 180) / Math.PI);
    }
    const fp = footAt(k, side);
    // No foot was ever still on the ground in the picture: the ground moved (camera following) — timing only.
    out.push({ t, side, contactMs, footAheadPct, kneeAtStrike, x: fp?.x ?? null, y: fp?.y ?? null, issue: 'no foot stands still in the picture (camera moving?) — timing only' });
  }
  return out;
}

/** Turn the clip's numbers into findings the coach can check frame by frame. Thresholds are coaching rules of thumb. */
export function analyzeClip(tr: PoseTrack, m: Record<string, number>): ClipAnalysis {
  const steps = stepsOf(tr);
  const A = anglesOf(tr);
  const dir = travelDirection(tr);
  const findings: Finding[] = [];
  const numbers: Record<string, number> = {};

  const contacts = steps.map((s) => s.contactMs).filter((x): x is number => x != null);
  if (contacts.length >= 2) {
    numbers.contact_ms = Math.round(med(contacts));
    const slow = steps.filter((s) => (s.contactMs ?? 0) > 140);
    if (numbers.contact_ms > 140) findings.push({
      key: 'long_contact', name: 'Long ground contact', value: numbers.contact_ms, unit: 'ms', threshold: 'sprinting: under ~120–140 ms',
      times: slow.map((s) => s.t), severity: numbers.contact_ms > 180 ? 'fix' : 'watch',
      note: `Phone estimate at ${tr.fps} fps (±${Math.round(1000 / tr.fps)} ms).`,
    });
    const L = steps.filter((s) => s.side === 'L' && s.contactMs != null).map((s) => s.contactMs!);
    const R = steps.filter((s) => s.side === 'R' && s.contactMs != null).map((s) => s.contactMs!);
    if (L.length && R.length) { numbers.contact_left_ms = Math.round(med(L)); numbers.contact_right_ms = Math.round(med(R)); }
  }
  const ahead = steps.map((s) => s.footAheadPct).filter((x): x is number => x != null);
  if (dir && ahead.length >= 2) {
    numbers.foot_ahead_pct = r1(med(ahead));
    const far = steps.filter((s) => (s.footAheadPct ?? 0) > 18);
    if (numbers.foot_ahead_pct > 18) findings.push({
      key: 'overstride', name: 'Foot lands ahead of the hip', value: numbers.foot_ahead_pct, unit: '% of height', threshold: 'max speed: close under the hip',
      times: far.map((s) => s.t), severity: numbers.foot_ahead_pct > 28 ? 'fix' : 'watch',
      note: 'Measured at touchdown, side view.',
    });
  }
  if (Number.isFinite(m.max_knee_drive)) {
    numbers.max_knee_drive = m.max_knee_drive;
    if (m.max_knee_drive < 65) {
      const peak = Math.max(...A.map((a) => Math.max(a.lHip, a.rHip)));
      findings.push({
        key: 'low_knee_drive', name: 'Low knee drive', value: m.max_knee_drive, unit: '° hip flexion', threshold: 'sprinting: ~70°+',
        times: A.filter((a) => Math.max(a.lHip, a.rHip) >= peak - 3).map((a) => a.t).slice(0, 4), severity: m.max_knee_drive < 55 ? 'fix' : 'watch',
        note: 'Highest thigh position reached in the clip.',
      });
    }
  }
  if (A.length >= 8) {
    const tr2 = A.map((a) => a.trunk);
    const mean = tr2.reduce((s, x) => s + x, 0) / tr2.length;
    const sd = Math.sqrt(tr2.reduce((s, x) => s + (x - mean) ** 2, 0) / tr2.length);
    numbers.trunk_lean_deg = r1(mean); numbers.trunk_sway_deg = r1(sd);
    if (sd > 6) findings.push({
      key: 'trunk_control', name: 'Trunk moving around', value: r1(sd), unit: '° sway', threshold: 'steady: under ~6°',
      times: A.filter((a) => Math.abs(a.trunk - mean) > 1.5 * sd).map((a) => a.t).slice(0, 6), severity: sd > 10 ? 'fix' : 'watch',
      note: `Average lean ${r1(mean)}° from vertical.`,
    });
  }
  if (Number.isFinite(m.knee_asym_pct) && m.knee_asym_pct > 15) {
    findings.push({
      key: 'left_right', name: 'Left–right difference', value: m.knee_asym_pct, unit: '% knee range', threshold: 'under ~15%',
      times: steps.slice(0, 4).map((s) => s.t), severity: m.knee_asym_pct > 25 ? 'fix' : 'watch',
      note: `Left knee range ${m.left_knee_range}°, right ${m.right_knee_range}°.`,
    });
  }
  if (steps.length >= 4) {
    const gaps = steps.slice(1).map((s, i) => s.t - steps[i].t);
    const g = gaps.reduce((s, x) => s + x, 0) / gaps.length;
    const cv = Math.sqrt(gaps.reduce((s, x) => s + (x - g) ** 2, 0) / gaps.length) / g;
    numbers.rhythm_cv_pct = r1(100 * cv);
    if (cv > 0.18) findings.push({
      key: 'rhythm_break', name: 'Uneven rhythm', value: r1(100 * cv), unit: '% step-time variation', threshold: 'under ~15%',
      times: steps.filter((_, i) => i > 0 && Math.abs(gaps[i - 1] - g) > g * 0.25).map((s) => s.t), severity: cv > 0.28 ? 'fix' : 'watch',
      note: 'Time between foot strikes should stay even.',
    });
  }
  return { steps, findings, numbers, direction: dir };
}


// ── steps & stride ────────────────────────────────────────────────────────
/** Foot position on the ground (between ankle, heel and toe) for one side, normalized 0..1. */
export function footAt(k: number[] | null | undefined, side: 'L' | 'R'): { x: number; y: number } | null {
  if (!k) return null;
  const ids = side === 'L' ? [27, 29, 31] : [28, 30, 32];
  const ok = ids.filter((i) => k[i * 3 + 2] > 0.3);
  if (!ok.length) return null;
  return { x: ok.reduce((a, i) => a + k[i * 3], 0) / ok.length, y: Math.max(...ok.map((i) => k[i * 3 + 1])) };
}

/** A touchdown the coach added by hand at a frame (foot position from the pose at that frame). */
export function manualStep(tr: PoseTrack, t: number, side: 'L' | 'R', at?: { x: number; y: number } | null): Step {
  const i = Math.min(tr.frames.length - 1, Math.max(0, Math.round(t * tr.fps)));
  const fp = at ?? footAt(tr.frames[i]?.k, side);
  return { t: +t.toFixed(3), side, contactMs: null, footAheadPct: null, kneeAtStrike: null, x: fp?.x ?? null, y: fp?.y ?? null, manual: true };
}

/** Auto steps, minus the ones the coach removed, plus the ones they added — in time order. */
export function mergeSteps(auto: Step[], added: Step[], removed: number[], manualOnly = false): Step[] {
  const keep = manualOnly ? [] : auto.filter((s) => !removed.some((r) => Math.abs(r - s.t) < 0.02));
  return [...keep, ...added].sort((a, b) => a.t - b.t);
}

/** Metres per pixel: from a calibration line (known distance), else from the athlete's height. */
export interface Scale { mPerPx: number; source: 'calibration' | 'height'; toM?: (x: number) => number }
export function scaleFrom(tr: PoseTrack, cal: { pts: [[number, number], [number, number]]; meters: number } | null, heightM: number | null): Scale | null {
  if (cal && cal.meters > 0) {
    const px = Math.hypot((cal.pts[1][0] - cal.pts[0][0]) * tr.w, (cal.pts[1][1] - cal.pts[0][1]) * tr.h);
    if (px > 5) return { mPerPx: cal.meters / px, source: 'calibration' };
  }
  const H = bodyH(tr);
  if (heightM && Number.isFinite(H) && H > 0.05) return { mPerPx: heightM / (H * tr.h * 1.07), source: 'height' };
  return null;
}

export interface StrideRow { i: number; t: number; side: 'L' | 'R'; stepM: number | null; strideM: number | null; stepS: number | null; manual?: boolean; why?: string | null }
export interface StrideSummary {
  rows: StrideRow[]; count: number; left: number; right: number;
  stepM: number | null; strideM: number | null; strideL: number | null; strideR: number | null;
  stepRateHz: number | null; speedMs: number | null; scale: Scale | null;
  measured: number; // step lengths that could be measured
}

const avg = (xs: (number | null)[]) => { const v = xs.filter((x): x is number => x != null && Number.isFinite(x)); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
const r2 = (x: number | null) => (x == null ? null : Math.round(x * 100) / 100);

/** Step length (foot to next foot), stride length (same foot to same foot), step rate and speed. */
export function strideOf(tr: PoseTrack, steps: Step[], scale: Scale | null): StrideSummary {
  const dist = (a: Step, b: Step) => (scale && a.x != null && b.x != null ? (scale.toM ? Math.abs(scale.toM(b.x) - scale.toM(a.x)) : Math.abs(b.x - a.x) * tr.w * scale.mPerPx) : null);
  const inLimits = (x: number | null, [lo, hi]: readonly [number, number]) => (x != null && x >= lo && x <= hi ? x : null);
  const rows: StrideRow[] = steps.map((s, i) => {
    const prev = steps[i - 1];
    let same: Step | undefined, j0 = -1;
    for (let j = i - 1; j >= 0; j--) if (steps[j].side === s.side) { same = steps[j]; j0 = j; break; }
    // a distance counts only when every step in it can be measured (side-on, no missed step)
    const okStep = !!prev && !s.issue && s.t - prev.t <= 0.8;
    const okStride = !!same && j0 >= 0 && steps.slice(j0 + 1, i + 1).every((x) => !x.issue) && s.t - same.t <= 1.4;
    const stepM = okStep ? inLimits(r2(dist(prev!, s)), [0.3, 3.0]) : null;
    const strideM = okStride ? inLimits(r2(dist(same!, s)), [0.6, 5.5]) : null;
    const why = !prev ? null : s.issue ?? (s.t - prev.t > 0.8 ? 'gap before this step' : stepM == null && scale && okStep ? 'outside human limits — check the marks' : null);
    return {
      i: i + 1, t: s.t, side: s.side, manual: s.manual,
      stepM, strideM,
      stepS: prev && s.t - prev.t <= 0.8 ? r2(s.t - prev.t) : null,
      why,
    };
  });
  const gaps = rows.map((r) => r.stepS).filter((x): x is number => x != null && x > 0);
  const stepRateHz = gaps.length ? r2(1 / (gaps.reduce((a, b) => a + b, 0) / gaps.length)) : null;
  const stepM = r2(avg(rows.map((r) => r.stepM)));
  return {
    rows, count: steps.length,
    left: steps.filter((s) => s.side === 'L').length, right: steps.filter((s) => s.side === 'R').length,
    stepM, strideM: r2(avg(rows.map((r) => r.strideM))),
    strideL: r2(avg(rows.filter((r) => r.side === 'L').map((r) => r.strideM))),
    strideR: r2(avg(rows.filter((r) => r.side === 'R').map((r) => r.strideM))),
    stepRateHz, speedMs: stepM != null && stepRateHz != null ? r2(stepM * stepRateHz) : null, scale,
    measured: rows.filter((r) => r.stepM != null).length,
  };
}
