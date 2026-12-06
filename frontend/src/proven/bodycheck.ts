// PROVEN Body Check: one clip at the start of an assessment, measured from markerless pose.
// The athlete, in one take: stands tall (side or front) → 3 overhead squats → balances on
// each leg → walks / easy jogs ~10 m. The AI finds each part on its own and measures:
//   · Height from the video (needs a ruler/poles) vs the profile, body proportions, posture
//   · Overhead squat: reps, depth, trunk lean, shin angle (ankle mobility), knees caving in, L/R
//   · Single-leg balance each side: hold time, sway, hip drop, knee control, L vs R
//   · Gait: cadence, step-time symmetry, step length and speed (when calibrated)
//   · A body-proportion signature, compared with the athlete's past checks (Face ID consent only)
// Keypoints: COCO-WholeBody (PROVEN Lab pose server), pixel coords in the pose frame.

import type { FlowReport, Flag, Metric } from './analysis';

export interface KP { x: number; y: number; score: number }
type Get = (f: number) => KP[];

const NOSE = 0, LEYE = 1, REYE = 2, LSH = 5, RSH = 6, LWR = 9, RWR = 10, LHIP = 11, RHIP = 12, LKNEE = 13, RKNEE = 14, LANK = 15, RANK = 16;
const OK = 0.3;
const EYE_TO_ANKLE = 0.897; // eye height − ankle height, as a share of standing height (anthropometric tables)

export type Part = 'stand' | 'squat' | 'single_left' | 'single_right' | 'gait' | 'other';
export const PART_NAMES: Record<Part, string> = {
  stand: 'Standing tall', squat: 'Overhead squat', single_left: 'Single-leg · left', single_right: 'Single-leg · right', gait: 'Walk / jog', other: '—',
};

const ok = (k: KP[] | undefined, ...ids: number[]) => !!k && ids.every((i) => (k[i]?.score ?? 0) >= OK);
const mid = (a: KP, b: KP) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);
const median = (v: number[]) => { if (!v.length) return NaN; const s = [...v].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };
const mean = (v: number[]) => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : NaN);
const sd = (v: number[]) => { const m = mean(v); return Math.sqrt(mean(v.map((x) => (x - m) ** 2))); };
/** Inside angle at b (degrees), 180 = straight. */
export const angle = (a: { x: number; y: number }, b: { x: number; y: number }, c: { x: number; y: number }) => {
  const v1 = { x: a.x - b.x, y: a.y - b.y }, v2 = { x: c.x - b.x, y: c.y - b.y };
  const d = (v1.x * v2.x + v1.y * v2.y) / (Math.hypot(v1.x, v1.y) * Math.hypot(v2.x, v2.y) || 1);
  return (Math.acos(Math.max(-1, Math.min(1, d))) * 180) / Math.PI;
};
/** Lean of a segment from vertical (degrees). */
const lean = (top: { x: number; y: number }, bottom: { x: number; y: number }) => (Math.atan2(Math.abs(top.x - bottom.x), Math.abs(bottom.y - top.y)) * 180) / Math.PI;
/** Tilt of a left–right line from level (degrees, signed: + = left side lower). */
const tilt = (l: KP, r: KP) => (Math.atan2(l.y - r.y, Math.abs(l.x - r.x) || 1) * 180) / Math.PI;

export interface BodyInput {
  get: Get;
  frames: number;
  fps: number;
  /** Pose-frame pixels per metre (ruler or poles); null = not calibrated. */
  ppm: number | null;
  /** True when ppm came from the athlete's height (then the height check can't be independent). */
  ppmFromHeight?: boolean;
  heightM: number | null;
  athlete: string;
  testId: string;
  testName: string;
  /** Signature from the athlete's previous body check (only passed with Face ID consent). */
  previous?: Signature | null;
}
export interface Signature { leg: number; thighShin: number; torsoLeg: number; arm: number }

/** Per-frame label: which part of the check the athlete is doing. */
export function segment(get: Get, n: number, fps: number): { labels: Part[]; body: number } {
  // body scale: standing height in px from upright frames (eyes → ankles)
  const tall: number[] = [];
  for (let f = 0; f < n; f++) {
    const k = get(f);
    if (!ok(k, LHIP, RHIP, LKNEE, RKNEE, LANK, RANK)) continue;
    const kneeA = Math.min(angle(k[LHIP], k[LKNEE], k[LANK]), angle(k[RHIP], k[RKNEE], k[RANK]));
    if (kneeA < 165) continue;
    const top = ok(k, LEYE, REYE) ? mid(k[LEYE], k[REYE]) : ok(k, NOSE) ? k[NOSE] : null;
    if (top) tall.push((mid(k[LANK], k[RANK]).y - top.y) / EYE_TO_ANKLE);
  }
  const body = median(tall) || 0;
  const labels: Part[] = new Array(n).fill('other');
  if (!body) return { labels, body };
  const hip: ({ x: number; y: number } | null)[] = [];
  for (let f = 0; f < n; f++) { const k = get(f); hip.push(ok(k, LHIP, RHIP) ? mid(k[LHIP], k[RHIP]) : null); }
  const standY = median(hip.flatMap((h, f) => { const k = get(f); return h && ok(k, LKNEE, RKNEE, LANK, RANK) && Math.min(angle(k[LHIP], k[LKNEE], k[LANK]), angle(k[RHIP], k[RKNEE], k[RANK])) > 165 ? [h.y] : []; }));
  const w = Math.max(2, Math.round(fps * 0.25));
  for (let f = 0; f < n; f++) {
    const k = get(f), h = hip[f];
    if (!h || !ok(k, LKNEE, RKNEE, LANK, RANK)) continue;
    const a = hip[Math.max(0, f - w)], b = hip[Math.min(n - 1, f + w)];
    const speed = a && b ? Math.abs(b.x - a.x) / ((2 * w) / fps) / body : 0; // body-heights per second
    const footGap = Math.abs(k[LANK].y - k[RANK].y) / body;
    const drop = (h.y - standY) / body;
    if (speed > 0.3) labels[f] = 'gait';
    else if (footGap > 0.07) labels[f] = k[LANK].y > k[RANK].y ? 'single_left' : 'single_right'; // lower ankle = standing leg
    else if (drop > 0.08) labels[f] = 'squat';
    else if (Math.min(angle(k[LHIP], k[LKNEE], k[LANK]), angle(k[RHIP], k[RKNEE], k[RANK])) > 162 && speed < 0.08) labels[f] = 'stand';
  }
  // smooth: majority over ~0.4 s, then drop runs shorter than 0.4 s
  const half = Math.max(1, Math.round(fps * 0.2));
  const sm = labels.map((_, f) => {
    const c: Record<string, number> = {};
    for (let g = Math.max(0, f - half); g <= Math.min(n - 1, f + half); g++) c[labels[g]] = (c[labels[g]] ?? 0) + 1;
    return Object.entries(c).sort((p, q) => q[1] - p[1])[0][0] as Part;
  });
  const minRun = Math.round(fps * 0.4);
  let i = 0;
  while (i < n) {
    let j = i; while (j < n && sm[j] === sm[i]) j++;
    if (j - i < minRun) for (let g = i; g < j; g++) sm[g] = 'other';
    i = j;
  }
  // squat reps include the stand-up between them: merge squat runs separated by short gaps
  for (let f = 0; f < n; f++) {
    if (sm[f] !== 'squat') continue;
    let g = f + 1; while (g < n && sm[g] !== 'squat' && g - f < fps * 1.5) g++;
    if (g < n && sm[g] === 'squat' && g - f > 1) for (let q = f + 1; q < g; q++) sm[q] = 'squat';
  }
  return { labels: sm, body };
}

const runs = (labels: Part[], p: Part) => {
  const out: [number, number][] = [];
  let i = 0;
  while (i < labels.length) {
    if (labels[i] !== p) { i++; continue; }
    let j = i; while (j < labels.length && labels[j] === p) j++;
    out.push([i, j - 1]); i = j;
  }
  return out;
};
const longest = (labels: Part[], p: Part) => runs(labels, p).sort((a, b) => b[1] - b[0] - (a[1] - a[0]))[0] ?? null;

export function buildBodyReport(inp: BodyInput): FlowReport & { parts: { part: Part; from: number; to: number }[]; signature: Signature | null } {
  const { get, frames: n, fps, ppm } = inp;
  const metrics: Metric[] = [];
  const flags: Flag[] = [];
  const data: Record<string, number | null> = {};
  const { labels, body } = segment(get, n, fps);
  const parts = (['stand', 'squat', 'single_left', 'single_right', 'gait'] as Part[]).flatMap((p) => runs(labels, p).map(([a, b]) => ({ part: p, from: a, to: b })));
  if (!body) {
    flags.push({ level: 'error', message: 'Could not see the athlete standing tall. Start the clip with them standing still, whole body in frame (head to feet).' });
    return { testId: inp.testId, testName: inp.testName, athlete: inp.athlete, recordedAt: new Date().toISOString(), fps, direction: 'ltr', metrics, flags, limiters: [], steps: [], stepSource: '', data, parts, signature: null };
  }
  const pct = (px: number) => (100 * px) / body;
  let signature: Signature | null = null;
  // Front or side, judged on the frames of each movement (a clip can change camera between parts).
  const viewOf = (fs: number[]): 'front' | 'side' | null => {
    const w = fs.filter((f) => ok(get(f), LSH, RSH)).map((f) => Math.abs(get(f)[LSH].x - get(f)[RSH].x));
    return w.length < 3 ? null : median(w) > 0.15 * body ? 'front' : 'side';
  };
  const clipS = n / fps;

  // ── standing tall: height + proportions + posture ─────────────────────
  const st = longest(labels, 'stand');
  let view: 'front' | 'side' = 'side';
  if (st) {
    const fs = range(st[0], st[1]).filter((f) => ok(get(f), LSH, RSH, LHIP, RHIP, LKNEE, RKNEE, LANK, RANK));
    const ks = fs.map(get);
    const shW = median(ks.map((k) => Math.abs(k[LSH].x - k[RSH].x)));
    view = shW > 0.15 * body ? 'front' : 'side';
    const statPx = median(fs.flatMap((f) => { const k = get(f); const top = ok(k, LEYE, REYE) ? mid(k[LEYE], k[REYE]) : ok(k, NOSE) ? k[NOSE] : null; return top ? [(mid(k[LANK], k[RANK]).y - top.y) / EYE_TO_ANKLE] : []; }));
    if (ppm && !inp.ppmFromHeight) {
      const hm = statPx / ppm;
      data.videoHeightM = +hm.toFixed(3);
      metrics.push({ label: 'Height (video)', value: `${(hm * 100).toFixed(1)} cm`, note: `${toFtIn(hm)} · from the calibrated video` });
      if (inp.heightM) {
        const diff = (hm - inp.heightM) * 100;
        data.heightDiffCm = +diff.toFixed(1);
        metrics.push({ label: 'vs profile height', value: `${diff >= 0 ? '+' : ''}${diff.toFixed(1)} cm`, note: `profile ${(inp.heightM * 100).toFixed(0)} cm` });
        if (Math.abs(diff) > 4) flags.push({ level: 'check', message: `Video height is ${Math.abs(diff).toFixed(0)} cm ${diff > 0 ? 'taller' : 'shorter'} than the profile. Re-measure the athlete, or check the ruler/poles were at the athlete's distance.`, frame: st[0] });
      }
    } else {
      flags.push({ level: 'check', message: ppm ? 'Height check needs a ruler or the poles (this clip was scaled from the athlete\'s own height).' : 'Height check needs calibration: draw a ruler or mark the poles, at the athlete\'s distance from the camera.' });
    }
    // proportions (each side; the clearer one in side view)
    const seg = (a: number, b: number) => median(ks.map((k) => dist(k[a], k[b])));
    const legL = seg(LHIP, LANK), legR = seg(RHIP, RANK);
    const thigh = mean([seg(LHIP, LKNEE), seg(RHIP, RKNEE)]), shin = mean([seg(LKNEE, LANK), seg(RKNEE, RANK)]);
    const torso = median(ks.map((k) => dist(mid(k[LSH], k[RSH]), mid(k[LHIP], k[RHIP]))));
    const armOk = ks.filter((k) => ok(k, LWR, RWR));
    const arm = armOk.length ? median(armOk.map((k) => mean([dist(k[LSH], k[LWR]), dist(k[RSH], k[RWR])]))) : NaN;
    const leg = mean([legL, legR]);
    signature = { leg: +pct(leg).toFixed(1), thighShin: +(thigh / shin).toFixed(3), torsoLeg: +(torso / leg).toFixed(3), arm: Number.isFinite(arm) ? +pct(arm).toFixed(1) : 0 };
    metrics.push(
      { label: 'Leg length', value: `${pct(leg).toFixed(1)} % of height`, note: ppm && !inp.ppmFromHeight ? `${((leg / ppm) * 100).toFixed(0)} cm` : undefined },
      { label: 'Thigh : shin', value: (thigh / shin).toFixed(2) },
      { label: 'Torso : leg', value: (torso / leg).toFixed(2) },
    );
    if (Number.isFinite(arm)) metrics.push({ label: 'Arm length', value: `${pct(arm).toFixed(1)} % of height` });
    Object.assign(data, { legPct: signature.leg, thighShin: signature.thighShin, torsoLeg: signature.torsoLeg, armPct: signature.arm || null });
    const trunk = median(ks.map((k) => lean(mid(k[LSH], k[RSH]), mid(k[LHIP], k[RHIP]))));
    metrics.push({ label: 'Standing trunk lean', value: `${trunk.toFixed(1)}°` });
    data.standTrunkDeg = +trunk.toFixed(1);
    if (view === 'front') {
      const sh = median(ks.map((k) => tilt(k[LSH], k[RSH]))), hp = median(ks.map((k) => tilt(k[LHIP], k[RHIP])));
      const legDiff = (100 * Math.abs(legL - legR)) / leg;
      metrics.push({ label: 'Shoulder level', value: `${Math.abs(sh).toFixed(1)}° ${sh > 0 ? 'left low' : 'right low'}` }, { label: 'Hip level', value: `${Math.abs(hp).toFixed(1)}° ${hp > 0 ? 'left low' : 'right low'}` }, { label: 'Leg length L vs R', value: `${legDiff.toFixed(1)} %` });
      Object.assign(data, { shoulderTiltDeg: +sh.toFixed(1), hipTiltDeg: +hp.toFixed(1), legDiffPct: +legDiff.toFixed(1) });
      if (Math.abs(hp) > 3) flags.push({ level: 'check', message: `Hips not level standing (${Math.abs(hp).toFixed(1)}°). Worth a closer look at pelvis / leg length.`, frame: st[0] });
    }
    if (trunk > 8) flags.push({ level: 'check', message: `Leans ${trunk.toFixed(0)}° standing tall — check posture.`, frame: st[0] });
    metrics.push({ label: 'Camera view', value: view === 'front' ? 'Front' : 'Side', note: view === 'side' ? 'knee cave-in and hip level need a front view' : 'trunk lean and shin angle need a side view' });
  } else {
    flags.push({ level: 'check', message: 'No still standing found (needs 3 s). Start with the athlete standing tall and still, whole body in frame.' });
  }

  // ── overhead squat ───────────────────────────────────────────────────
  const sq = runs(labels, 'squat');
  if (sq.length) {
    const fs = sq.flatMap(([a, b]) => range(a, b)).filter((f) => ok(get(f), LHIP, RHIP, LKNEE, RKNEE, LANK, RANK));
    const sqView = viewOf(fs) ?? view;
    const hy = fs.map((f) => mid(get(f)[LHIP], get(f)[RHIP]).y);
    const bottoms: number[] = [];
    for (let i = 1; i < fs.length - 1; i++) {
      const lo = Math.max(0, i - Math.round(fps * 0.5)), hi = Math.min(fs.length - 1, i + Math.round(fps * 0.5));
      let isMax = true;
      for (let j = lo; j <= hi; j++) if (hy[j] > hy[i]) { isMax = false; break; }
      if (isMax && (!bottoms.length || fs[i] - bottoms[bottoms.length - 1] > fps * 0.6)) bottoms.push(fs[i]);
    }
    const reps = bottoms.map((f) => {
      const k = get(f);
      const kl = angle(k[LHIP], k[LKNEE], k[LANK]), kr = angle(k[RHIP], k[RKNEE], k[RANK]);
      return {
        f, knee: (kl + kr) / 2, lr: Math.abs(kl - kr),
        belowKnee: mid(k[LHIP], k[RHIP]).y >= mid(k[LKNEE], k[RKNEE]).y,
        trunk: ok(k, LSH, RSH) ? lean(mid(k[LSH], k[RSH]), mid(k[LHIP], k[RHIP])) : NaN,
        shin: mean([lean(k[LKNEE], k[LANK]), lean(k[RKNEE], k[RANK])]),
        caveIn: Math.abs(k[LKNEE].x - k[RKNEE].x) / (Math.abs(k[LANK].x - k[RANK].x) || 1),
      };
    });
    if (reps.length) {
      const depth = median(reps.map((r) => r.knee));
      metrics.push({ label: 'Squat reps', value: `${reps.length}`, note: `${sqView === 'front' ? 'front' : 'side'} view` });
      if (sqView === 'side') {
        // knee angle is only true in a side view (from the front it is foreshortened)
        metrics.push({ label: 'Squat depth (knee angle)', value: `${depth.toFixed(0)}°`, note: `${reps.filter((r) => r.belowKnee).length}/${reps.length} with hips below knees` });
        Object.assign(data, { squatKneeDeg: +depth.toFixed(1) });
        if (depth > 110) flags.push({ level: 'check', message: `Shallow squat (knee ${depth.toFixed(0)}°). Often ankle or hip mobility.`, frame: reps[0].f });
      } else {
        metrics.push({ label: 'Squat depth', value: `${reps.filter((r) => r.belowKnee).length}/${reps.length} reps hips below knees`, note: 'knee angle needs a side view' });
      }
      Object.assign(data, { squatReps: reps.length });
      if (sqView === 'side') {
        const tr = median(reps.map((r) => r.trunk)), sh = median(reps.map((r) => r.shin));
        metrics.push({ label: 'Trunk lean at the bottom', value: `${tr.toFixed(0)}°` }, { label: 'Shin angle (ankle mobility)', value: `${sh.toFixed(0)}°`, note: 'forward from vertical; more = more ankle bend' });
        Object.assign(data, { squatTrunkDeg: +tr.toFixed(1), squatShinDeg: +sh.toFixed(1) });
        if (tr > 45) flags.push({ level: 'check', message: `Leans forward ${tr.toFixed(0)}° at the bottom — check ankle mobility and upper-back / core.`, frame: reps[0].f });
        if (sh < 25) flags.push({ level: 'check', message: `Shins stay upright (${sh.toFixed(0)}°): limited ankle bend.`, frame: reps[0].f });
      } else {
        const cave = median(reps.map((r) => r.caveIn)), lr = median(reps.map((r) => r.lr));
        metrics.push({ label: 'Knees vs feet at the bottom', value: `${(cave * 100).toFixed(0)} %`, note: 'knee width ÷ ankle width; under ~80 % = knees caving in' }, { label: 'Knee angle L vs R', value: `${lr.toFixed(0)}°` });
        Object.assign(data, { squatKneeWidthPct: +(cave * 100).toFixed(0), squatLRDeg: +lr.toFixed(1) });
        if (cave < 0.8) flags.push({ level: 'check', message: 'Knees cave in at the bottom of the squat (valgus) — hip strength / control.', frame: reps[0].f });
        if (lr > 10) flags.push({ level: 'check', message: `Squats unevenly: ${lr.toFixed(0)}° more bend on one side.`, frame: reps[0].f });
      }
    }
  } else {
    flags.push({ level: 'check', message: 'No overhead squat found.' });
  }

  // ── single-leg balance, each side ──────────────────────────────────────
  const legs: Record<'left' | 'right', { hold: number; sway: number; drop: number | null; f: number } | null> = { left: null, right: null };
  for (const side of ['left', 'right'] as const) {
    const r = longest(labels, side === 'left' ? 'single_left' : 'single_right');
    if (!r) { flags.push({ level: 'check', message: `No single-leg balance on the ${side} leg found.` }); continue; }
    const fs = range(r[0], r[1]).filter((f) => ok(get(f), LHIP, RHIP));
    const xs = fs.map((f) => mid(get(f)[LHIP], get(f)[RHIP]).x);
    // Hip drop (Trendelenburg) = the FREE-leg side of the pelvis going DOWN. tilt(l, r) is + when the
    // left hip is lower, so standing on the left (free right) a drop is a negative tilt. A hip that rises
    // (knee lifted high) is not a drop.
    const drops = (viewOf(fs) ?? view) === 'front' ? fs.map((f) => { const t = tilt(get(f)[LHIP], get(f)[RHIP]); return side === 'left' ? -t : t; }) : [];
    legs[side] = { hold: (r[1] - r[0] + 1) / fps, sway: pct(sd(xs)), drop: drops.length ? Math.max(0, median(drops)) : null, f: r[0] };
  }
  for (const side of ['left', 'right'] as const) {
    const s = legs[side]; if (!s) continue;
    const short = s.hold < 3;
    metrics.push({ label: `Balance · ${side} leg`, value: `${s.hold.toFixed(1)} s`, note: `${short ? 'under 3 s on video: not judged (the Body Check holds 10 s) · ' : ''}sway ${s.sway.toFixed(1)} % of height${s.drop != null ? ` · hip drop ${s.drop.toFixed(1)}°` : ''}` });
    data[`balance${side === 'left' ? 'L' : 'R'}S`] = +s.hold.toFixed(2);
    data[`sway${side === 'left' ? 'L' : 'R'}Pct`] = +s.sway.toFixed(2);
    if (s.drop != null && s.drop > 5) flags.push({ level: 'check', message: `Hip drops ${s.drop.toFixed(0)}° standing on the ${side} leg — glute med (side glute) control.`, frame: s.f });
  }
  if (legs.left && legs.right) {
    const asym = (100 * Math.abs(legs.left.sway - legs.right.sway)) / Math.max(legs.left.sway, legs.right.sway, 0.1);
    metrics.push({ label: 'Balance L vs R', value: `${asym.toFixed(0)} % difference in sway` });
    data.balanceAsymPct = +asym.toFixed(1);
    if (asym > 30) flags.push({ level: 'check', message: `Steadier on the ${legs.left.sway < legs.right.sway ? 'left' : 'right'} leg (${asym.toFixed(0)} % less sway).` });
  }

  // ── gait ───────────────────────────────────────────────────────────────
  const g = longest(labels, 'gait');
  if (g && g[1] - g[0] > fps * 1) {
    const fs = range(g[0], g[1]).filter((f) => ok(get(f), LANK, RANK, LHIP, RHIP));
    const sep = fs.map((f) => get(f)[LANK].x - get(f)[RANK].x);
    const peaks: { f: number; lead: 'left' | 'right'; len: number }[] = [];
    const w = Math.max(2, Math.round(fps * 0.15));
    for (let i = w; i < sep.length - w; i++) {
      const v = Math.abs(sep[i]);
      let top = v > 0.08 * body;
      for (let j = i - w; j <= i + w && top; j++) if (Math.abs(sep[j]) > v) top = false;
      if (top) peaks.push({ f: fs[i], lead: (sep[i] > 0) === (mid(get(fs[fs.length - 1])[LHIP], get(fs[fs.length - 1])[RHIP]).x > mid(get(fs[0])[LHIP], get(fs[0])[RHIP]).x) ? 'left' : 'right', len: v });
    }
    if (peaks.length >= 3) {
      const dur = (peaks[peaks.length - 1].f - peaks[0].f) / fps;
      const cadence = ((peaks.length - 1) / dur) * 60;
      const times = peaks.slice(1).map((p, i) => ({ lead: p.lead, t: (p.f - peaks[i].f) / fps }));
      const tl = mean(times.filter((t) => t.lead === 'left').map((t) => t.t)), tr = mean(times.filter((t) => t.lead === 'right').map((t) => t.t));
      const sym = Number.isFinite(tl) && Number.isFinite(tr) ? (100 * Math.abs(tl - tr)) / ((tl + tr) / 2) : NaN;
      metrics.push({ label: 'Cadence', value: `${cadence.toFixed(0)} steps/min` });
      data.cadence = +cadence.toFixed(1);
      if (Number.isFinite(sym)) {
        metrics.push({ label: 'Step timing L vs R', value: `${sym.toFixed(0)} % difference` });
        data.gaitAsymPct = +sym.toFixed(1);
        if (sym > 10) flags.push({ level: 'check', message: `Uneven steps: ${sym.toFixed(0)} % difference between left and right step times.`, frame: peaks[0].f });
      }
      if (ppm && view === 'side') {
        const sl = median(peaks.map((p) => p.len)) / ppm;
        const h0 = mid(get(fs[0])[LHIP], get(fs[0])[RHIP]), h1 = mid(get(fs[fs.length - 1])[LHIP], get(fs[fs.length - 1])[RHIP]);
        const speed = Math.abs(h1.x - h0.x) / ppm / ((fs[fs.length - 1] - fs[0]) / fps);
        metrics.push({ label: 'Step length', value: `${(sl * 100).toFixed(0)} cm` }, { label: 'Speed', value: `${speed.toFixed(2)} m/s` });
        Object.assign(data, { gaitStepM: +sl.toFixed(3), gaitSpeedMs: +speed.toFixed(2) });
      }
    } else flags.push({ level: 'check', message: 'Walk/jog too short to measure — 10 m across the frame, side-on.' });
  } else {
    flags.push({ level: 'check', message: 'No walk / jog found. The camera must stay still while the athlete walks or jogs 10 m across the frame.' });
  }

  // ── identity: body-proportion signature vs past checks (Face ID consent only) ──
  if (signature && inp.previous) {
    const p = inp.previous;
    const diffs = [Math.abs(signature.leg - p.leg) / p.leg, Math.abs(signature.thighShin - p.thighShin) / p.thighShin, Math.abs(signature.torsoLeg - p.torsoLeg) / p.torsoLeg];
    const d = 100 * mean(diffs);
    data.identityDiffPct = +d.toFixed(1);
    metrics.push({ label: 'Body match vs last check', value: d <= 6 ? `✓ matches (${d.toFixed(1)} %)` : `⚠ ${d.toFixed(1)} % different` });
    if (d > 6) flags.push({ level: 'check', message: `Body proportions differ ${d.toFixed(0)} % from ${inp.athlete}'s last check. Confirm this is the right athlete (or a growth spurt / different camera view).` });
  }

  return {
    testId: inp.testId, testName: inp.testName, athlete: inp.athlete, recordedAt: new Date().toISOString(),
    fps, direction: 'ltr', metrics, flags, limiters: [], steps: [], stepSource: 'Body Check (markerless pose)', data, parts, signature,
  };
}

function range(a: number, b: number) { const o: number[] = []; for (let i = a; i <= b; i++) o.push(i); return o; }
function toFtIn(m: number) { const inch = m / 0.0254; return `${Math.floor(inch / 12)}′${Math.round(inch % 12)}″`; }

/** The athlete's last Body Check proportions — only when Face ID consent is on (it's a biometric comparison). */
export async function previousSignature(athleteId: string | null): Promise<Signature | null> {
  const { sb } = await import('./cloud');
  if (!sb || !athleteId) return null;
  const { data: c } = await sb.from('proven_face_consent').select('consent').eq('athlete_id', athleteId).maybeSingle();
  if (!c?.consent) return null;
  const { data } = await sb.from('proven_measurements').select('metric, value, measured_at').eq('athlete_id', athleteId).eq('exercise_key', 'body')
    .in('metric', ['legPct', 'thighShin', 'torsoLeg', 'armPct']).order('measured_at', { ascending: false }).limit(12);
  const last = (m: string) => Number(data?.find((r) => r.metric === m)?.value ?? NaN);
  const s = { leg: last('legPct'), thighShin: last('thighShin'), torsoLeg: last('torsoLeg'), arm: last('armPct') || 0 };
  return [s.leg, s.thighShin, s.torsoLeg].every(Number.isFinite) ? s : null;
}
