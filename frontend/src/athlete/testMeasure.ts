// Measuring a clip against its Test Setup (PROVEN Measurement Rules v1).
// Works on the ground track (camera pan taken out) and the clip's lane fit (metres along the lane).
import type { PoseTrack } from './pose';
import type { LaneFit } from './lanecal';
import type { TestSetup } from './testSetups';
import { UNIT_M, fromMeters, toMeters } from './testSetups';
import { cleanTrack, footPx } from './steps';
import type { Step } from './analysis';
import { countScreen } from './reps';

export interface Result { label: string; value: string; unit?: string; raw?: number; note?: string }
export interface TestResult { results: Result[]; issues: string[]; times: { t: number; label: string }[] }

const vis = (k: number[], i: number) => k[i * 3 + 2] ?? 0;
const med = (xs: number[]) => { if (!xs.length) return NaN; const s = [...xs].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };
const r = (x: number, d = 2) => +x.toFixed(d);

/** Hip centre along the lane (metres) for every frame; null where not tracked. Lightly smoothed. */
export function hipMeters(tr: PoseTrack, fit: LaneFit): (number | null)[] {
  const raw = tr.frames.map((f) => (f.k && vis(f.k, 23) > 0.3 && vis(f.k, 24) > 0.3 ? fit.toM((f.k[69] + f.k[72]) / 2) : null));
  const w = Math.max(1, Math.round(tr.fps / 30));
  return raw.map((_, i) => {
    const xs: number[] = [];
    for (let j = i - w; j <= i + w; j++) { const v = raw[j]; if (v != null && Number.isFinite(v)) xs.push(v); }
    return raw[i] == null || !xs.length ? null : xs.reduce((a, b) => a + b, 0) / xs.length;
  });
}

/** Run direction along the lane: +1 toward larger distances, −1 back. */
function runDir(h: (number | null)[]): 1 | -1 {
  const xs = h.filter((v): v is number => v != null);
  return xs.length > 1 && xs[xs.length - 1] < xs[0] ? -1 : 1;
}

/** First movement: first frame the hips move ≥ 3 cm in the run direction and keep going (≥ 15 cm within 0.5 s). */
export function firstMovement(tr: PoseTrack, h: (number | null)[], dir: 1 | -1 = 1, from = 0): number | null {
  const base: number[] = [];
  for (let i = from; i < h.length; i++) {
    const v = h[i];
    if (v == null) continue;
    if (base.length < Math.round(tr.fps * 0.3)) { base.push(v); continue; }
    const b0 = med(base.slice(-Math.round(tr.fps * 0.3)));
    if (dir * (v - b0) >= 0.03) {
      const ahead = h.slice(i, i + Math.round(tr.fps * 0.5)).filter((x): x is number => x != null);
      if (ahead.length && dir * (Math.max(...ahead.map((x) => dir * x)) * dir - b0) >= 0.15) {
        // step back to the last frame still at the set position
        let j = i;
        while (j > from && h[j - 1] != null && dir * (h[j - 1]! - b0) >= 0.01) j--;
        return tr.frames[j].t;
      }
    }
    base.push(v);
  }
  return null;
}

/** Time the hips cross metre-position `m` going in direction `dir`, between frames. */
export function crossing(tr: PoseTrack, h: (number | null)[], m: number, dir: 1 | -1 = 1, after = -Infinity): number | null {
  for (let i = 1; i < h.length; i++) {
    const a = h[i - 1], b = h[i];
    if (a == null || b == null || tr.frames[i].t <= after) continue;
    if (dir * (a - m) < 0 && dir * (b - m) >= 0) {
      const u = (m - a) / (b - a);
      return tr.frames[i - 1].t + u * (tr.frames[i].t - tr.frames[i - 1].t);
    }
  }
  return null;
}

/** Ground contact steps inside [t0, t1]. */
const stepsIn = (steps: Step[], t0: number, t1: number) => steps.filter((s) => s.t >= t0 && s.t < t1);

// ── sprints (40 yd, acceleration, fly) ───────────────────────────────────────
export function measureSprint(tr: PoseTrack, fit: LaneFit, s: TestSetup, steps: Step[]): TestResult {
  const out: TestResult = { results: [], issues: [], times: [] };
  const h = hipMeters(tr, fit);
  const dir = runDir(h);
  const seen = h.filter((v): v is number => v != null);
  if (seen.length < 5) return { ...out, issues: ['The athlete is not tracked on the lane.'] };
  const [lo, hi] = [Math.min(...seen), Math.max(...seen)];
  const startMark = s.marks.find((m) => m.kind === 'start');
  const startM = startMark ? toMeters(s, startMark.at) : null;
  // The clock: first movement when this clip sees the start; else the first mark it sees.
  let t0: number | null = null, label0 = '';
  if (s.kind !== 'fly' && startM != null && startM >= lo - 0.5 && startM <= hi + 0.5) {
    t0 = firstMovement(tr, h, dir);
    label0 = 'first movement';
    if (t0 == null) out.issues.push('No first movement found: the athlete must be still in the set position for about 1 s.');
  }
  const marks = s.marks.filter((m) => m.kind === 'split' || m.kind === 'finish' || (s.kind === 'fly' && m.kind === 'start'))
    .map((m) => ({ ...m, t: crossing(tr, h, toMeters(s, m.at), dir, t0 ?? -Infinity) }))
    .filter((m) => m.t != null) as { at: number; label: string; t: number }[];
  if (t0 == null && marks.length) { t0 = marks[0].t; label0 = `${marks[0].label} crossing`; }
  if (t0 == null) return { ...out, issues: [...out.issues, 'No mark crossed in this clip.'] };
  out.times.push({ t: t0, label: label0 });
  const fromStart = label0 === 'first movement';
  let prevT = t0, prevAt = fromStart ? (startMark?.at ?? 0) : marks[0].at;
  const name = (v: number) => (fromStart && v === (startMark?.at ?? 0) ? 'Start' : `${+v.toFixed(2)}`);
  for (const m of marks) {
    if (m.t <= t0 + 1e-6) continue;
    // a metric mark in a yard test (the 10 m split) is reported from the start, not as a segment
    if (s.unit !== 'm' && m.label.endsWith(' m')) {
      if (fromStart) out.results.push({ label: `Start → ${m.label}`, value: `${(m.t - t0).toFixed(2)} s`, raw: m.t - t0 });
      out.times.push({ t: m.t, label: m.label });
      continue;
    }
    const split = m.t - prevT, dist = (m.at - prevAt) * UNIT_M[s.unit];
    const st = stepsIn(steps, prevT, m.t);
    out.results.push({ label: `${name(prevAt)} → ${+m.at.toFixed(2)} ${s.unit}`, value: `${split.toFixed(2)} s`, raw: split, note: `${(dist / split).toFixed(2)} m/s · ${st.length} steps${st.length > 1 ? ` · ${(st.length / split).toFixed(1)} steps/s` : ''}` });
    out.times.push({ t: m.t, label: m.label });
    prevT = m.t; prevAt = m.at;
  }
  const main = marks.filter((m) => !(s.unit !== 'm' && m.label.endsWith(' m')));
  if (main.length >= 1 && fromStart) {
    const last = main[main.length - 1];
    out.results.unshift({ label: `Time to ${last.at} ${s.unit}`, value: `${(last.t - t0).toFixed(2)} s`, raw: last.t - t0, note: 'from first movement (no reaction time)' });
  }
  if (s.kind === 'fly') {
    const g = marks.find((m) => m.at === 0), f = marks.find((m) => m.at === s.length);
    if (g && f) out.results.unshift({ label: 'Fly time', value: `${(f.t - g.t).toFixed(2)} s`, raw: f.t - g.t, note: `${((s.length * UNIT_M[s.unit]) / (f.t - g.t)).toFixed(2)} m/s` });
  }
  const contacts = steps.filter((x) => x.t >= t0! && x.contactMs != null).map((x) => x.contactMs!);
  if (contacts.length >= 2) out.results.push({ label: 'Contact time', value: `${Math.round(med(contacts))} ms`, note: `median of ${contacts.length} steps` });
  if (!marks.length) out.issues.push('The hips cross no split mark in this clip.');
  return out;
}

// ── accel to decel ───────────────────────────────────────────────────────────
export function measureAccelDecel(tr: PoseTrack, fit: LaneFit, s: TestSetup, steps: Step[]): TestResult {
  const out: TestResult = { results: [], issues: [], times: [] };
  const h = hipMeters(tr, fit);
  const dir = runDir(h);
  const brakeM = toMeters(s, 10), stopByM = toMeters(s, 15);
  const t8 = crossing(tr, h, toMeters(s, 8), dir), t10 = crossing(tr, h, brakeM, dir);
  if (t10 == null) return { ...out, issues: ['The hips never cross the brake line (10 yd) in this clip.'] };
  if (t8 != null) out.results.push({ label: 'Entry speed (8–10 yd)', value: `${((2 * UNIT_M.yd) / (t10 - t8)).toFixed(2)} m/s`, raw: (2 * UNIT_M.yd) / (t10 - t8) });
  out.times.push({ t: t10, label: 'brake line' });
  // forward speed after the brake line; stop = first frame under 0.2 m/s
  const i10 = tr.frames.findIndex((f) => f.t >= t10);
  const k = Math.max(1, Math.round(tr.fps / 15));
  let stopI = -1;
  for (let i = i10 + k; i < h.length - k; i++) {
    const a = h[i - k], b = h[i + k];
    if (a == null || b == null) continue;
    const v = (dir * (b - a)) / (tr.frames[i + k].t - tr.frames[i - k].t);
    if (v < 0.2) { stopI = i; break; }
  }
  if (stopI < 0) return { ...out, issues: [...out.issues, 'The athlete does not stop inside this clip.'] };
  const stopM = h[stopI]!, tStop = tr.frames[stopI].t;
  const stopYd = fromMeters(s, stopM);
  out.times.push({ t: tStop, label: 'stop' });
  out.results.push({ label: 'Stop point', value: `${stopYd.toFixed(1)} yd`, raw: stopYd });
  out.results.push({ label: 'Stopping distance', value: `${(dir * (stopM - brakeM)).toFixed(2)} m`, raw: dir * (stopM - brakeM), note: `${(dir * (stopM - brakeM) / UNIT_M.yd).toFixed(1)} yd past the brake line` });
  out.results.push({ label: 'Braking time', value: `${(tStop - t10).toFixed(2)} s`, raw: tStop - t10 });
  const brk = stepsIn(steps, t10, tStop + 0.05);
  out.results.push({ label: 'Braking steps', value: `${brk.length}` });
  if (dir * (stopM - stopByM) > 0) out.issues.push(`Stopped past 15 yd (at ${stopYd.toFixed(1)} yd): not a valid trial.`);
  return out;
}

// ── 5-10-5 ───────────────────────────────────────────────────────────────────
export function measure5105(tr: PoseTrack, fit: LaneFit, s: TestSetup): TestResult {
  const out: TestResult = { results: [], issues: [], times: [] };
  const h = hipMeters(tr, fit);
  const midM = toMeters(s, 5);
  // turns = where the hips reverse direction near a turn line
  const turns: number[] = [];
  const k = Math.max(2, Math.round(tr.fps * 0.15));
  for (let i = k; i < h.length - k; i++) {
    const a = h[i - k], b = h[i], c = h[i + k];
    if (a == null || b == null || c == null) continue;
    const ext = (b > a && b >= c) || (b < a && b <= c);
    if (ext && Math.abs(b - midM) > 2.5 * UNIT_M.yd && (!turns.length || i - turns[turns.length - 1] > k * 2)) turns.push(i);
  }
  if (turns.length < 2) return { ...out, issues: ['Two turns were not found in this clip.'] };
  const firstDir: 1 | -1 = h[turns[0]]! > midM ? 1 : -1;
  const t0 = firstMovement(tr, h, firstDir);
  if (t0 == null) return { ...out, issues: ['No first movement found from the set position.'] };
  // hand touch: lowest wrist within ±0.3 s of each turn
  const touch = (i: number) => {
    let best = i, by = -Infinity;
    const lineM = h[i]! > midM ? toMeters(s, 10) : toMeters(s, 0);
    let near = false;
    for (let j = Math.max(0, i - Math.round(tr.fps * 0.3)); j <= Math.min(tr.frames.length - 1, i + Math.round(tr.fps * 0.3)); j++) {
      const kk = tr.frames[j].k; if (!kk) continue;
      for (const w of [15, 16]) if (vis(kk, w) > 0.3 && kk[w * 3 + 1] > by) { by = kk[w * 3 + 1]; best = j; near = Math.abs(fit.toM(kk[w * 3]) - lineM) <= 0.1 || near; }
    }
    return { t: tr.frames[best].t, near };
  };
  const a = touch(turns[0]), b = touch(turns[1]);
  const tEnd = crossing(tr, h, midM, firstDir, b.t);
  if (tEnd == null) return { ...out, issues: ['The finish (hips back across the 5 yd line) is not in this clip.'] };
  out.times.push({ t: t0, label: 'first movement' }, { t: a.t, label: 'touch 1' }, { t: b.t, label: 'touch 2' }, { t: tEnd, label: 'finish' });
  out.results.push({ label: 'Total time', value: `${(tEnd - t0).toFixed(2)} s`, raw: tEnd - t0, note: `${firstDir > 0 ? 'right' : 'left'} first (screen direction)` });
  out.results.push({ label: 'Leg 1 (5 yd)', value: `${(a.t - t0).toFixed(2)} s` });
  out.results.push({ label: 'Leg 2 (10 yd)', value: `${(b.t - a.t).toFixed(2)} s` });
  out.results.push({ label: 'Leg 3 (5 yd)', value: `${(tEnd - b.t).toFixed(2)} s` });
  if (!a.near || !b.near) out.issues.push('A hand touch was not seen within 10 cm of a turn line: check the trial.');
  return out;
}

// ── jumps on the lane: broad and continuous broad ────────────────────────────
interface Flight { off: number; on: number; toeM: number; heelM: number }
/** Flights: stretches where both feet are clearly above their standing level. */
export function flights(tr0: PoseTrack, fit: LaneFit): Flight[] {
  const tr = cleanTrack(tr0).tr;
  const { w, h } = tr;
  const feet = tr.frames.map((f) => (f.k ? [footPx(f.k, 'L', w, h), footPx(f.k, 'R', w, h)] : null));
  const lowY = feet.map((p) => (p && p[0] && p[1] ? Math.max(p[0].y, p[1].y) : null));
  const legPx = med(tr.frames.flatMap((f) => (f.k && vis(f.k, 23) > 0.3 && vis(f.k, 27) > 0.3 ? [(f.k[27 * 3 + 1] - f.k[23 * 3 + 1]) * h] : [])).filter((x) => x > 0));
  if (!(legPx > 0)) return [];
  const out: Flight[] = [];
  const win = Math.round(tr.fps * 0.6);
  let i = 0;
  while (i < tr.frames.length) {
    const y = lowY[i];
    const ground = Math.max(...lowY.slice(Math.max(0, i - win), i + win).filter((v): v is number => v != null));
    if (y == null || !(ground - y > 0.12 * legPx)) { i++; continue; }
    let j = i;
    while (j + 1 < tr.frames.length && lowY[j + 1] != null && ground - lowY[j + 1]! > 0.05 * legPx) j++;
    let a = i; while (a > 0 && lowY[a - 1] != null && ground - lowY[a - 1]! > 0.05 * legPx) a--;
    const off = Math.max(0, a - 1), on = Math.min(tr.frames.length - 1, j + 1);
    const kOff = tr.frames[off].k, kOn = tr.frames[on].k;
    if (kOff && kOn && (tr.frames[on].t - tr.frames[off].t) > 0.12) {
      const toes = [31, 32].filter((q) => vis(kOff, q) > 0.3).map((q) => fit.toM(kOff[q * 3]));
      const heels = [29, 30].filter((q) => vis(kOn, q) > 0.3).map((q) => fit.toM(kOn[q * 3]));
      if (toes.length && heels.length) out.push({ off: tr.frames[off].t, on: tr.frames[on].t, toeM: Math.max(...toes), heelM: Math.min(...heels) });
    }
    i = j + 2;
  }
  return out;
}

const ftIn = (m: number) => { const inches = m / 0.0254; const ft = Math.floor(inches / 12); return `${ft}′${Math.round(inches - ft * 12)}″`; };

export function measureBroad(tr: PoseTrack, fit: LaneFit, s: TestSetup): TestResult {
  const out: TestResult = { results: [], issues: [], times: [] };
  const fl = flights(tr, fit);
  if (!fl.length) return { ...out, issues: ['No jump found in this clip.'] };
  const j = fl.reduce((a, b) => (b.heelM - b.toeM > a.heelM - a.toeM ? b : a));
  const lineM = toMeters(s, 0);
  const d = j.heelM - lineM;
  out.times.push({ t: j.off, label: 'takeoff' }, { t: j.on, label: 'landing' });
  out.results.push({ label: 'Distance', value: ftIn(d), raw: d, note: `${d.toFixed(2)} m · takeoff line to the closest heel` });
  out.results.push({ label: 'Flight time', value: `${Math.round((j.on - j.off) * 1000)} ms` });
  if (j.toeM > lineM + 0.02) out.issues.push(`Toes ${Math.round((j.toeM - lineM) * 100)} cm over the takeoff line: not a valid jump.`);
  return out;
}

export function measureContBroad(tr: PoseTrack, fit: LaneFit, s: TestSetup): TestResult {
  const out: TestResult = { results: [], issues: [], times: [] };
  const fl = flights(tr, fit).sort((a, b) => a.off - b.off);
  if (!fl.length) return { ...out, issues: ['No jumps found in this clip.'] };
  const startM = toMeters(s, 0);
  fl.forEach((j, i) => {
    const d = j.heelM - j.toeM;
    out.results.push({ label: `Jump ${i + 1}`, value: ftIn(d), raw: d, note: `${d.toFixed(2)} m · flight ${Math.round((j.on - j.off) * 1000)} ms${i > 0 ? ` · ground ${Math.round((j.off - fl[i - 1].on) * 1000)} ms` : ''}` });
    out.times.push({ t: j.off, label: `takeoff ${i + 1}` }, { t: j.on, label: `landing ${i + 1}` });
    if (i > 0 && j.off - fl[i - 1].on > 1) out.issues.push(`Pause over 1 s before jump ${i + 1}: not a continuous set.`);
  });
  const total = fl[fl.length - 1].heelM - startM;
  out.results.unshift({ label: 'Total distance', value: ftIn(total), raw: total, note: `${total.toFixed(2)} m · ${fl.length} jumps` });
  if (fl.length >= 2) {
    const first = fl[0].heelM - fl[0].toeM, last = fl[fl.length - 1].heelM - fl[fl.length - 1].toeM;
    out.results.push({ label: 'Drop-off', value: `${Math.round((100 * (first - last)) / first)} %`, note: 'last jump vs first' });
  }
  return out;
}

/** Standing height: 1 s standing still (hips moving under 10 cm/s), nose to the lowest heel × 1.07, in metres from the lane's scale where the athlete stands. */
export function standingHeight(tr: PoseTrack, fit: LaneFit): { m: number; t: number } | null {
  const h = hipMeters(tr, fit);
  const win = Math.round(tr.fps);
  for (let i = 0; i + win < h.length; i += Math.max(1, Math.round(tr.fps / 10))) {
    const seg = h.slice(i, i + win);
    if (seg.some((v) => v == null)) continue;
    const xs = seg as number[];
    if (Math.max(...xs) - Math.min(...xs) > 0.1) continue;
    const hs: number[] = [];
    for (let j = i; j < i + win; j++) {
      const k = tr.frames[j].k; if (!k || vis(k, 0) < 0.3) continue;
      const heel = Math.max(...[29, 30, 27, 28].filter((q) => vis(k, q) > 0.3).map((q) => k[q * 3 + 1]));
      if (!Number.isFinite(heel)) continue;
      const x = (k[69] + k[72]) / 2, d = 0.01;
      const mPerPx = Math.abs(fit.toM(x + d) - fit.toM(x)) / (d * tr.w);
      hs.push((heel - k[1]) * tr.h * mPerPx * 1.07);
    }
    if (hs.length >= win / 2) { const m = med(hs); if (m > 0.9 && m < 2.3) return { m, t: tr.frames[i].t }; }
  }
  return null;
}

/** Walk / jog 10 m: time, speed, steps, cadence. */
export function measureWalk(tr: PoseTrack, fit: LaneFit, s: TestSetup, steps: Step[]): TestResult {
  const out: TestResult = { results: [], issues: [], times: [] };
  const h = hipMeters(tr, fit);
  const dir = runDir(h);
  const ht = standingHeight(tr, fit);
  if (ht) out.results.push({ label: 'Standing height', value: `${Math.round(ht.m * 100)} cm`, raw: ht.m, note: `${Math.floor(ht.m / 0.3048)}′${Math.round((ht.m / 0.0254) % 12)}″ · nose to heel × 1.07, scaled by the lane` });
  const a = crossing(tr, h, toMeters(s, 0), dir), b = crossing(tr, h, toMeters(s, 10), dir, a ?? -Infinity);
  if (a == null || b == null) return { ...out, issues: [...out.issues, 'The hips must cross both 0 and 10 m in this clip for the walk time.'] };
  const st = stepsIn(steps, a, b);
  out.times.push({ t: a, label: '0 m' }, { t: b, label: '10 m' });
  out.results.push({ label: '10 m time', value: `${(b - a).toFixed(2)} s`, raw: b - a, note: `${(10 / (b - a)).toFixed(2)} m/s` });
  out.results.push({ label: 'Steps', value: `${st.length}`, note: st.length ? `${Math.round((st.length / (b - a)) * 60)} steps/min` : '' });
  return out;
}

/** Measure a clip against its setup. Needs a lane with at least 5 cones (rule). */
export function measureTest(tr: PoseTrack, fit: LaneFit | null, s: TestSetup | null, steps: Step[]): TestResult | null {
  if (!s) return null;
  if (s.kind === 'screen' && s.screen) {
    // screens count reps from joint angles: no lane needed
    const r = countScreen(s.screen, tr);
    return {
      results: [{ label: 'Result', value: r.complete ? 'complete' : 'incomplete', note: r.summary },
        ...r.reps.map((x) => ({ label: `Rep ${x.n}${x.side ? ` (${x.side === 'L' ? 'left' : 'right'})` : ''}`, value: x.pass ? 'pass' : 'fail', raw: x.pass ? 1 : 0, note: [...x.fails, ...x.notChecked].join(' · ') }))],
      issues: [...(r.complete ? [] : [`Incomplete: ${r.required}${r.perSide ? ' per side' : ''} reps required.`]), ...(r.view === 'side' && r.reps.some((x) => x.notChecked.length) ? ['Some checks need the front view: record the screen from the front as well.'] : [])],
      times: r.reps.map((x) => ({ t: x.t, label: `rep ${x.n}${x.side ? ` ${x.side}` : ''}` })),
    };
  }
  if (!fit) return { results: [], issues: ['Set the lane first: tap every cone with its distance.'], times: [] };
  if (fit.n < 5) return { results: [], issues: [`The lane has ${fit.n} cones; the rules need at least 5 per camera. Add the cones in between.`], times: [] };
  if (fit.grade === 'check') return { results: [], issues: ['A cone is off by more than 15 cm: fix the lane before results show.'], times: [] };
  switch (s.kind) {
    case 'sprint': case 'fly': return measureSprint(tr, fit, s, steps);
    case 'accelDecel': return measureAccelDecel(tr, fit, s, steps);
    case 'cod': return measure5105(tr, fit, s);
    case 'broad': return measureBroad(tr, fit, s);
    case 'contBroad': return measureContBroad(tr, fit, s);
    case 'walk': return measureWalk(tr, fit, s, steps);
    default: return null;
  }
}
export { r as round2 };

// ── several cameras, one run ─────────────────────────────────────────────────
export interface RunPart { tr: PoseTrack; fit: LaneFit; steps: Step[]; label: string }

/** Every whole-unit mark a part's hips cross, with the time (its own clock). */
function crossTable(p: RunPart, s: TestSetup): Map<number, number> {
  const h = hipMeters(p.tr, p.fit);
  const dir = runDir(h);
  const seen = h.filter((v): v is number => v != null);
  const out = new Map<number, number>();
  if (!seen.length) return out;
  // only what this camera can see: inside its calibrated cones (± a quarter unit)
  const cones = p.fit.residuals.map((r) => r.m);
  const span = [Math.min(...cones) - 0.25 * UNIT_M[s.unit], Math.max(...cones) + 0.25 * UNIT_M[s.unit]];
  const inView = (m: number) => m >= span[0] && m <= span[1];
  const lo = Math.ceil(fromMeters(s, Math.max(Math.min(...seen), span[0]))), hi = Math.floor(fromMeters(s, Math.min(Math.max(...seen), span[1])));
  for (let v = lo; v <= hi; v++) { const t = crossing(p.tr, h, toMeters(s, v), dir); if (t != null) out.set(v, t); }
  for (const m of s.marks) { if (!inView(toMeters(s, m.at))) continue; const t = crossing(p.tr, h, toMeters(s, m.at), dir); if (t != null) out.set(m.at, t); }
  return out;
}

/**
 * Join the cameras of one run (rules: "Joining cameras"). Parts are in run order. Each part's clock is
 * moved onto the first camera's by the marks both it and the camera before it see (median offset).
 */
export function joinRun(parts: RunPart[], s: TestSetup): TestResult & { offsets: number[] } {
  const out: TestResult & { offsets: number[] } = { results: [], issues: [], times: [], offsets: [0] };
  if (parts.length < 2) return { ...out, issues: ['Pick at least two cameras of the same run.'] };
  const tables = parts.map((p) => crossTable(p, s));
  const joined = new Map<number, number>(tables[0]);
  for (let i = 1; i < parts.length; i++) {
    const shared = [...tables[i].keys()].filter((v) => tables[i - 1].has(v));
    if (!shared.length) return { ...out, issues: [`${parts[i].label} shares no mark with ${parts[i - 1].label}: the cameras' sections must overlap at a mark (e.g. both see 10 yd).`] };
    const prevOff = out.offsets[i - 1];
    const off = med(shared.map((v) => tables[i - 1].get(v)! + prevOff - tables[i].get(v)!));
    out.offsets.push(off);
    for (const [v, t] of tables[i]) if (!joined.has(v)) joined.set(v, t + off);
  }
  // the clock starts at first movement, seen by the camera that sees the start
  const startMark = s.marks.find((m) => m.kind === 'start');
  let t0: number | null = null, from = '';
  if (s.kind !== 'fly' && startMark) {
    const h0 = hipMeters(parts[0].tr, parts[0].fit);
    t0 = firstMovement(parts[0].tr, h0, runDir(h0));
    from = 'first movement';
  }
  if (t0 == null && s.kind === 'fly' && joined.has(0)) { t0 = joined.get(0)!; from = 'gate 1'; }
  if (t0 == null) return { ...out, issues: ['The start is not seen by the first camera: put the camera that sees the start first.'] };
  out.times.push({ t: t0, label: from });
  // steps from every camera on the one clock; overlapping cameras see some steps twice: keep one
  const steps: Step[] = [];
  parts.forEach((p, i) => p.steps.forEach((x) => {
    const t = x.t + out.offsets[i];
    if (!steps.some((y) => y.side === x.side && Math.abs(y.t - t) < 0.06)) steps.push({ ...x, t });
  }));
  steps.sort((a, b) => a.t - b.t);
  const splits = s.marks.filter((m) => (m.kind === 'split' || m.kind === 'finish' || m.kind === 'brake' || m.kind === 'stop') && !(s.unit !== 'm' && m.label.endsWith(' m')))
    .filter((m) => joined.has(m.at)).sort((a, b) => a.at - b.at);
  let prevT = t0, prevAt = s.kind === 'fly' ? 0 : (startMark?.at ?? 0);
  for (const m of splits) {
    const t = joined.get(m.at)!;
    if (t <= prevT) continue;
    const st = steps.filter((x) => x.t >= prevT && x.t < t);
    const dist = (m.at - prevAt) * UNIT_M[s.unit];
    out.results.push({ label: `${prevAt === (startMark?.at ?? 0) && s.kind !== 'fly' ? 'Start' : prevAt} → ${m.at} ${s.unit}`, value: `${(t - prevT).toFixed(2)} s`, raw: t - prevT, note: `${(dist / (t - prevT)).toFixed(2)} m/s · ${st.length} steps` });
    out.times.push({ t, label: m.label });
    prevT = t; prevAt = m.at;
  }
  const metric = s.marks.find((m) => s.unit !== 'm' && m.label.endsWith(' m'));
  if (metric && joined.has(metric.at)) out.results.unshift({ label: `Start → ${metric.label}`, value: `${(joined.get(metric.at)! - t0).toFixed(2)} s`, raw: joined.get(metric.at)! - t0 });
  const last = splits.filter((m) => joined.get(m.at)! > t0).pop();
  if (last) out.results.unshift({ label: s.kind === 'fly' ? 'Fly time' : `Time to ${last.at} ${s.unit}`, value: `${(joined.get(last.at)! - t0).toFixed(2)} s`, raw: joined.get(last.at)! - t0, note: `${parts.length} cameras joined` });
  const contacts = steps.filter((x) => x.t >= t0! && x.contactMs != null).map((x) => x.contactMs!);
  if (contacts.length >= 2) out.results.push({ label: 'Contact time', value: `${Math.round(med(contacts))} ms`, note: `median of ${contacts.length} steps, all cameras` });
  out.results.push({ label: 'Steps', value: `${steps.filter((x) => x.t >= t0! && x.t <= prevT).length}`, note: 'all cameras, no step counted twice' });
  return out;
}
