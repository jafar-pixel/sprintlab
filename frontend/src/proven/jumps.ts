// PROVEN jump tests: turns the backend jump engine's result (Kinemotion
// algorithms run on PROVEN's own keypoints, see backend/proven_jumps.py)
// into the same report the sprint tests produce.

import type { BatteryTest } from './battery';
import type { Flag, FlowReport, Metric } from './analysis';
import { LEG_TRUNK_FRACTION } from './analysis';

export interface HopRep {
  rep: number;
  takeoff_frame: number;
  landing_frame: number;
  flight_ms: number;
  contact_ms: number | null;
  height_cm: number;
  rsi: number | null;
}

export interface JumpAnalysis {
  source: string;
  error?: string;
  fps?: number;
  n_frames?: number;
  body_px?: number | null;
  hops?: { reps: number; list: HopRep[] };
  drop?: { contact_ms: number; flight_ms: number; height_cm: number; rsi: number; contact_start_frame: number | null; contact_end_frame: number | null; landing_frame: number | null };
  cmj?: { height_cm: number; flight_ms: number; eccentric_ms: number | null; concentric_ms: number | null; depth_px: number; takeoff_frame: number; landing_frame: number; lowest_frame: number };
  broad?: { distance_px: number; flight_ms: number; takeoff_frame: number; landing_frame: number };
  drop_error?: string;
  cmj_error?: string;
}

const IN_PER_CM = 1 / 2.54;
const fmtIn = (cm: number) => `${(cm * IN_PER_CM).toFixed(1)} in`;

/** Frame to replay from: just before the jump. */
export function jumpReplayFrame(t: BatteryTest, j: JumpAnalysis | null): number {
  if (!j) return 0;
  const f =
    t.jump === 'cmj' ? j.cmj?.lowest_frame :
    t.jump === 'drop' ? j.drop?.contact_start_frame :
    t.jump === 'hops' ? j.hops?.list[0]?.takeoff_frame :
    t.jump === 'broad' ? j.broad?.takeoff_frame : undefined;
  return Math.max(0, Math.round((f ?? 0) - 15));
}

export function buildJumpReport(
  t: BatteryTest,
  athlete: string,
  fps: number,
  j: JumpAnalysis | null,
  heightM: number | null,
): FlowReport {
  const metrics: Metric[] = [];
  const flags: Flag[] = [];
  const data: Record<string, number | null> = {};
  let reps: FlowReport['reps'];

  if (!j || j.error) {
    flags.push({ level: 'error', message: `Jump analysis failed: ${j?.error ?? 'no result from the pose server'}.` });
  } else if (t.jump === 'cmj') {
    const c = j.cmj;
    if (!c) {
      flags.push({ level: 'error', message: 'No countermovement jump found. Film from the side with the whole body in frame, standing still first.' });
    } else {
      metrics.push(
        { label: 'Jump height', value: `${c.height_cm.toFixed(1)} cm`, note: `${fmtIn(c.height_cm)} · from flight time` },
        { label: 'Flight time', value: `${c.flight_ms.toFixed(0)} ms` },
      );
      if (c.eccentric_ms != null) metrics.push({ label: 'Countermovement (down)', value: `${c.eccentric_ms.toFixed(0)} ms` });
      if (c.concentric_ms != null) metrics.push({ label: 'Push-off (up)', value: `${c.concentric_ms.toFixed(0)} ms` });
      if (j.body_px && heightM) {
        const ppm = j.body_px / (LEG_TRUNK_FRACTION * heightM);
        const depthCm = (c.depth_px / ppm) * 100;
        metrics.push({ label: 'Countermovement depth', value: `${depthCm.toFixed(0)} cm`, note: 'hip drop, scaled from height' });
        data.depthCm = +depthCm.toFixed(1);
      }
      Object.assign(data, { heightCm: c.height_cm, flightMs: c.flight_ms, eccentricMs: c.eccentric_ms, concentricMs: c.concentric_ms });
      reps = [{ n: 1, frame: Math.round(c.takeoff_frame), contactMs: null, flightMs: c.flight_ms, heightCm: c.height_cm, rsi: null }];
    }
  } else if (t.jump === 'drop') {
    const d = j.drop;
    if (!d) {
      flags.push({ level: 'error', message: 'No drop jump found. The box, landing and rebound must all be in frame, side-on.' });
    } else {
      metrics.push(
        { label: 'Ground contact time', value: `${d.contact_ms.toFixed(0)} ms` },
        { label: 'Jump height', value: `${d.height_cm.toFixed(1)} cm`, note: `${fmtIn(d.height_cm)} · from flight time` },
        { label: 'Flight time', value: `${d.flight_ms.toFixed(0)} ms` },
        { label: 'RSI', value: d.rsi.toFixed(2), note: 'height (m) ÷ contact time (s)' },
      );
      if (d.contact_ms > 250) {
        flags.push({ level: 'check', message: `Contact ${d.contact_ms.toFixed(0)} ms is over 250 ms: a slow rebound, not a reactive one.`, frame: d.contact_start_frame ?? undefined });
      }
      Object.assign(data, { contactMs: d.contact_ms, flightMs: d.flight_ms, heightCm: d.height_cm, rsi: d.rsi, boxIn: 12 });
      reps = [{ n: 1, frame: d.contact_start_frame ?? 0, contactMs: d.contact_ms, flightMs: d.flight_ms, heightCm: d.height_cm, rsi: d.rsi }];
    }
  } else if (t.jump === 'hops') {
    const h = j.hops;
    if (!h || h.reps === 0) {
      flags.push({ level: 'error', message: 'No hops found. Feet must stay in frame for every landing.' });
    } else {
      const rebounds = h.list.filter((r) => r.rsi != null);
      const rsis = rebounds.map((r) => r.rsi as number);
      const best = rsis.length ? Math.max(...rsis) : null;
      const avg = rsis.length ? rsis.reduce((s, x) => s + x, 0) / rsis.length : null;
      const avgCt = rebounds.length ? rebounds.reduce((s, r) => s + (r.contact_ms ?? 0), 0) / rebounds.length : null;
      const avgH = h.list.reduce((s, r) => s + r.height_cm, 0) / h.list.length;
      metrics.push({ label: 'Reps', value: String(h.reps) });
      if (best != null) metrics.push({ label: 'Best RSI', value: best.toFixed(2) });
      if (avg != null) metrics.push({ label: 'Average RSI', value: avg.toFixed(2) });
      if (avgCt != null) metrics.push({ label: 'Average contact', value: `${avgCt.toFixed(0)} ms` });
      metrics.push({ label: 'Average height', value: `${avgH.toFixed(1)} cm`, note: fmtIn(avgH) });
      for (const r of rebounds) {
        if ((r.contact_ms ?? 0) > 250) {
          flags.push({ level: 'check', message: `Hop ${r.rep}: contact ${r.contact_ms?.toFixed(0)} ms (over 250 ms).`, frame: r.takeoff_frame });
        }
      }
      if (rsis.length >= 3) {
        const drop = (rsis[0] - rsis[rsis.length - 1]) / rsis[0];
        if (drop > 0.15) flags.push({ level: 'check', message: `RSI fell ${(drop * 100).toFixed(0)}% from first to last rebound (fatigue or pacing).` });
      }
      Object.assign(data, { reps: h.reps, bestRsi: best, avgRsi: avg, avgContactMs: avgCt, avgHeightCm: +avgH.toFixed(1) });
      reps = h.list.map((r) => ({ n: r.rep, frame: r.takeoff_frame, contactMs: r.contact_ms, flightMs: r.flight_ms, heightCm: r.height_cm, rsi: r.rsi }));
    }
  } else if (t.jump === 'broad') {
    const b = j.broad;
    if (!b) {
      flags.push({ level: 'error', message: 'No broad jump found. Take-off and landing must both be in frame.' });
    } else if (!j.body_px || !heightM) {
      flags.push({ level: 'error', message: 'Enter the athlete\'s height to turn the jump into a distance.' });
    } else {
      const ppm = j.body_px / (LEG_TRUNK_FRACTION * heightM);
      const m = b.distance_px / ppm;
      const ft = Math.floor(m / 0.3048);
      const inch = (m / 0.0254 - ft * 12).toFixed(1);
      metrics.push(
        { label: 'Distance', value: `${m.toFixed(2)} m`, note: `${ft}′ ${inch}″ · toe at take-off to heel at landing` },
        { label: 'Flight time', value: `${b.flight_ms.toFixed(0)} ms` },
      );
      flags.push({ level: 'check', message: `Distance scaled from the athlete's height. Expect a few percent error; check against the tape.`, frame: b.landing_frame });
      Object.assign(data, { distanceM: +m.toFixed(3), flightMs: b.flight_ms });
    }
  }

  return {
    testId: t.id,
    testName: t.name,
    athlete,
    recordedAt: new Date().toISOString(),
    fps,
    direction: 'ltr',
    metrics,
    flags,
    limiters: [],
    steps: [],
    stepSource: 'PROVEN jump engine (Kinemotion)',
    reps,
    data,
  };
}
