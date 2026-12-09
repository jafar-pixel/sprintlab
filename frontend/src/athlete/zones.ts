// Speed Development analysis zones (PROVEN Measurement Rules).
// Every sprint number belongs to a zone. No whole-clip numbers.
//   Zone 1 · Acceleration   0–10 m   start + acceleration
//   Zone 2 · Transition    10–30 m   rising to upright without braking
//   Zone 3 · Max velocity  30 m on / the fly zone
//   Zone 4 · Deceleration  after the brake line (accel-decel test)
import type { PoseTrack } from './pose';
import type { Step } from './analysis';
import type { LaneFit } from './lanecal';
import { type TestSetup, UNIT_M } from './testSetups';
import { crossing, firstMovement, hipMeters } from './testMeasure';

export type ZoneId = 'z1' | 'z2' | 'z3' | 'z4';
export interface ZoneDef { id: ZoneId; name: string; what: string; color: string }
export const ZONE_DEFS: Record<ZoneId, ZoneDef> = {
  z1: { id: 'z1', name: 'Zone 1 · Acceleration', color: '#00E5FF', what: 'Start and acceleration: pushing forward, step length growing and the body rising a little each step, feet landing under or behind the hips.' },
  z2: { id: 'z2', name: 'Zone 2 · Transition', color: '#FFB020', what: 'Rising to upright without braking: feet landing closer under the hips, contacts getting shorter.' },
  z3: { id: 'z3', name: 'Zone 3 · Max velocity', color: '#AA78FF', what: 'Top-speed mechanics: short contacts, feet under the hips, front-side knee drive.' },
  z4: { id: 'z4', name: 'Zone 4 · Deceleration', color: '#FF3B30', what: 'Stopping: braking steps, hips lowering, feet landing ahead of the body, trunk not falling back.' },
};

/** A zone of one test, in metres from the test's start line. */
export interface ZonePlan { id: ZoneId; fromM: number; toM: number }

/** The zones a test is analysed in. Without a test: a sprint from a standing start (0–10, 10–30 m). */
export function zonesFor(s: TestSetup | null): ZonePlan[] {
  if (!s) return [{ id: 'z1', fromM: 0, toM: 10 }, { id: 'z2', fromM: 10, toM: 30 }];
  const L = s.length * UNIT_M[s.unit];
  if (s.kind === 'sprint') {
    const out: ZonePlan[] = [{ id: 'z1', fromM: 0, toM: Math.min(10, L) }];
    if (L > 10.5) out.push({ id: 'z2', fromM: 10, toM: Math.min(30, L) });
    if (L > 30.5) out.push({ id: 'z3', fromM: 30, toM: L });
    return out;
  }
  if (s.kind === 'fly') return [{ id: 'z3', fromM: 0, toM: L }];
  if (s.kind === 'accelDecel') { const brake = 10 * UNIT_M.yd; return [{ id: 'z1', fromM: 0, toM: brake }, { id: 'z4', fromM: brake, toM: L }]; }
  return [];
}

export const zoneRange = (z: ZonePlan) => `${+z.fromM.toFixed(1)}–${+z.toM.toFixed(1)} m`;

/** Where each zone is in the clip (seconds), and how we know. */
export interface ZoneWindow extends ZonePlan { t0: number | null; t1: number | null; source: 'lane' | 'marked' | 'run' | 'none'; note?: string }

/** Coach-marked zone lines: "the hips cross 10 m here" (for clips without cones). */
export interface ZoneCut { m: number; t: number }

export function zoneWindows(opts: {
  plan: ZonePlan[]; tr: PoseTrack | null; fit: LaneFit | null; setup: TestSetup | null;
  run: [number, number] | null; cuts: ZoneCut[];
}): ZoneWindow[] {
  const { plan, tr, fit, setup, run, cuts } = opts;
  // 1) a lane: zone lines are found where the hips cross them
  if (tr && fit && fit.n >= 5 && fit.grade !== 'check') {
    const h = hipMeters(tr, fit);
    const vals = h.filter((x): x is number => x != null);
    const dir: 1 | -1 = vals.length > 1 && vals[vals.length - 1] < vals[0] ? -1 : 1;
    const o = setup?.originM ?? 0;
    const at = (m: number) => crossing(tr, h, o + m, dir); // same as the sprint timing: test metres from the lane origin
    return plan.map((z) => {
      const t0 = z.fromM === 0 ? (firstMovement(tr, h, dir) ?? at(0) ?? run?.[0] ?? null) : at(z.fromM);
      const t1 = at(z.toM) ?? (z.id === 'z4' && run ? run[1] : null);
      return { ...z, t0, t1, source: 'lane', note: t0 == null || t1 == null ? 'The hips do not cross both zone lines in this clip.' : undefined };
    });
  }
  // 2) zone lines the coach marked on the clip, run start/end for the outer edges
  const cut = (m: number) => cuts.find((c) => Math.abs(c.m - m) < 0.01)?.t ?? null;
  if (cuts.length) {
    return plan.map((z, i) => {
      const t0 = z.fromM === 0 ? run?.[0] ?? null : cut(z.fromM);
      const t1 = cut(z.toM) ?? (i === plan.length - 1 ? run?.[1] ?? null : null);
      return { ...z, t0, t1, source: 'marked', note: t0 == null || t1 == null ? `Mark where the hips cross ${z.fromM === 0 ? '' : `${+z.fromM.toFixed(1)} m and `}${+z.toM.toFixed(1)} m.` : undefined };
    });
  }
  // 3) nothing to split by: the run is one block until the coach marks the zone lines
  return plan.map((z, i) => (i === 0 && run
    ? { ...z, t0: run[0], t1: plan.length > 1 ? null : run[1], source: 'run' as const, note: plan.length > 1 ? `Mark where the hips cross ${+z.toM.toFixed(1)} m to split the zones.` : undefined }
    : { ...z, t0: null, t1: null, source: 'none' as const, note: run ? `Mark where the hips cross ${+z.fromM.toFixed(1)} m.` : 'No run found in this clip.' }));
}

// ── the numbers that matter in a zone ──────────────────────────────────────
const kp = (k: number[], i: number) => ({ x: k[i * 3], y: k[i * 3 + 1], v: k[i * 3 + 2] ?? 0 });
const deg = (r: number) => (r * 180) / Math.PI;
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN);
const r1 = (x: number) => Math.round(x * 10) / 10;

export interface ZoneStat { key: string; label: string; value: string; note?: string; raw?: number }

/**
 * Per-zone numbers from the steps and the pose at each touchdown.
 * dir: travel direction on screen (+1 right, -1 left). Angles are forward-positive.
 */
export function zoneStats(tr: PoseTrack, steps: Step[], z: ZoneWindow, dir: 1 | -1 | 0, distanceKnown: boolean): ZoneStat[] {
  if (z.t0 == null || z.t1 == null || z.t1 <= z.t0) return [];
  const st = steps.filter((s) => s.t >= z.t0! - 0.03 && s.t <= z.t1! + 0.03).sort((a, b) => a.t - b.t);
  const out: ZoneStat[] = [];
  const dur = z.t1 - z.t0;
  if (distanceKnown && z.source === 'lane') {
    const d = z.toM - z.fromM;
    out.push({ key: 'time', label: 'Zone time', value: `${dur.toFixed(2)} s`, note: `${(d / dur).toFixed(2)} m/s average`, raw: dur });
  }
  out.push({ key: 'steps', label: 'Steps', value: `${st.length}`, raw: st.length, note: `${st.filter((s) => s.side === 'L').length} L · ${st.filter((s) => s.side === 'R').length} R` });
  if (distanceKnown && z.source === 'lane' && st.length) out.push({ key: 'stepLen', label: 'Average step length', value: `${((z.toM - z.fromM) / st.length).toFixed(2)} m`, raw: (z.toM - z.fromM) / st.length });
  if (st.length >= 2) out.push({ key: 'rate', label: 'Step rate', value: `${((st.length - 1) / (st[st.length - 1].t - st[0].t)).toFixed(2)} steps/s`, raw: (st.length - 1) / (st[st.length - 1].t - st[0].t) });
  const ct = st.map((s) => s.contactMs).filter((x): x is number => x != null);
  if (ct.length) out.push({ key: 'contact', label: 'Ground contact', value: `${Math.round(mean(ct))} ms`, raw: mean(ct), note: ct.length >= 3 ? `first ${ct[0]} → last ${ct[ct.length - 1]} ms` : undefined });
  const fl: number[] = [];
  for (let i = 1; i < st.length; i++) { const p = st[i - 1]; if (p.contactMs != null) fl.push(Math.max(0, (st[i].t - p.t) * 1000 - p.contactMs)); }
  if (fl.length) out.push({ key: 'flight', label: 'Air time', value: `${Math.round(mean(fl))} ms`, raw: mean(fl), note: fl.length >= 3 ? `first ${Math.round(fl[0])} → last ${Math.round(fl[fl.length - 1])} ms` : undefined });
  // angles at each touchdown
  const at = (t: number) => { const i = Math.max(0, Math.min(tr.frames.length - 1, Math.round(t * tr.fps))); return tr.frames[i]?.k ?? null; };
  const trunk: number[] = [], shin: number[] = [];
  for (const s of st) {
    const k = at(s.t);
    if (!k) continue;
    const sh = { x: (kp(k, 11).x + kp(k, 12).x) / 2, y: (kp(k, 11).y + kp(k, 12).y) / 2 };
    const hp = { x: (kp(k, 23).x + kp(k, 24).x) / 2, y: (kp(k, 23).y + kp(k, 24).y) / 2 };
    if (dir && kp(k, 11).v > 0.4 && kp(k, 23).v > 0.4) trunk.push(deg(Math.atan2(dir * (sh.x - hp.x) * tr.w, (hp.y - sh.y) * tr.h)));
    const kn = kp(k, s.side === 'L' ? 25 : 26), an = kp(k, s.side === 'L' ? 27 : 28);
    if (dir && kn.v > 0.4 && an.v > 0.4) shin.push(deg(Math.atan2(dir * (kn.x - an.x) * tr.w, (an.y - kn.y) * tr.h)));
  }
  const trend = (xs: number[], u: string) => (xs.length >= 3 ? `first ${r1(xs[0])}${u} → last ${r1(xs[xs.length - 1])}${u}` : undefined);
  if (trunk.length) out.push({ key: 'trunk', label: 'Trunk lean at touchdown', value: `${r1(mean(trunk))}°`, raw: mean(trunk), note: trend(trunk, '°') });
  if (shin.length) out.push({ key: 'shin', label: 'Shin angle at touchdown', value: `${r1(mean(shin))}°`, raw: mean(shin), note: trend(shin, '°') });
  const fa = st.map((s) => s.footAheadPct).filter((x): x is number => x != null);
  if (fa.length) out.push({ key: 'footAhead', label: 'Foot ahead of hip at touchdown', value: `${r1(mean(fa))}% of height`, raw: mean(fa), note: 'negative = behind the hip' });
  const kn = st.map((s) => s.kneeAtStrike).filter((x): x is number => x != null);
  if (kn.length) out.push({ key: 'knee', label: 'Knee angle at touchdown', value: `${r1(mean(kn))}°`, raw: mean(kn) });
  return out;
}

/** Zone numbers as saved measurements: zone1_steps, zone1_contactMs, zone2_timeS, zone2_avgSpeed … */
const DATA_KEY: Record<string, string> = { time: 'timeS', steps: 'steps', stepLen: 'stepLengthM', rate: 'stepRate', contact: 'contactMs', flight: 'flightMs', trunk: 'trunkDeg', shin: 'shinDeg', footAhead: 'footAheadPct', knee: 'kneeDeg' };
export function zoneData(z: ZonePlan, stats: ZoneStat[]): Record<string, number> {
  const n = z.id.slice(1), out: Record<string, number> = {};
  for (const x of stats) if (x.raw != null && Number.isFinite(x.raw) && DATA_KEY[x.key]) out[`zone${n}_${DATA_KEY[x.key]}`] = +x.raw.toFixed(3);
  const time = stats.find((x) => x.key === 'time')?.raw;
  if (time) out[`zone${n}_avgSpeed`] = +((z.toM - z.fromM) / time).toFixed(3);
  return out;
}
