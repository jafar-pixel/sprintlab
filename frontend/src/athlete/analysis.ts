// Sports analysis of one clip from its own pose track (no assessment needed).
// Everything here is measured from the video: per-step events, ground contact,
// foot placement vs hip, knee drive, trunk, left/right — each with the times it was seen,
// so the coach can jump straight to the frame.

import { anglesOf, footStrikes } from './pose';
import type { PoseTrack } from './pose';

export interface Step { t: number; side: 'L' | 'R'; contactMs: number | null; footAheadPct: number | null; kneeAtStrike: number | null }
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

/** Per-step events: which foot, ground contact time, foot placement ahead of the hip, knee bend at touchdown. */
export function stepsOf(tr: PoseTrack): Step[] {
  const strikes = footStrikes(tr);
  const H = bodyH(tr);
  const dir = travelDirection(tr);
  const out: Step[] = [];
  for (const t of strikes) {
    const i = Math.min(tr.frames.length - 1, Math.round(t * tr.fps));
    const k = tr.frames[i]?.k;
    if (!k) continue;
    const l = K(k, 27), r = K(k, 28);
    const side: 'L' | 'R' = l.y >= r.y ? 'L' : 'R';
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
    out.push({ t, side, contactMs, footAheadPct, kneeAtStrike });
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
