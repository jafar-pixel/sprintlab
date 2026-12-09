// The guided assessment measured by PROVEN Measurement Rules v1.
// A recorded attempt is matched to the station saved for its test (same camera view), takes that
// station's calibrated lane, and is measured by the test's rules. The numbers go into the attempt's
// data under the keys the protocol's best-attempt rule reads, so the best attempt follows the rules.
import type { PoseTrack } from '../athlete/pose';
import { fitLane } from '../athlete/lanecal';
import { stepsOf, travelDirection } from '../athlete/analysis';
import type { LaneFit } from '../athlete/lanecal';
import { runWindow } from '../athlete/steps';
import { ZONE_DEFS, zoneData, zoneRange, zoneStats, zoneWindows, zonesFor, type ZoneId, type ZoneStat } from '../athlete/zones';
import { setupForDrill, type TestSetup } from '../athlete/testSetups';
import { measureTest, type TestResult } from '../athlete/testMeasure';
import { greyFrame, loadStations, shiftMarks, unpackGrey, viewMatch, type Station } from '../athlete/station';

interface KP { x: number; y: number; score: number }

/** COCO-WholeBody (PROVEN Lab pose) → the 33-point layout the rules read. */
const MAP: [number, number][] = [[0, 0], [11, 5], [12, 6], [13, 7], [14, 8], [15, 9], [16, 10], [23, 11], [24, 12], [25, 13], [26, 14], [27, 15], [28, 16], [29, 19], [30, 22], [31, 17], [32, 20]];

export function labTrack(getKeypoints: (f: number) => KP[] | null | undefined, totalFrames: number, fps: number, w: number, h: number): PoseTrack {
  const frames = Array.from({ length: totalFrames }, (_, f) => {
    const kp = getKeypoints(f);
    if (!kp || kp.length < 17) return { t: +(f / fps).toFixed(4), k: null };
    const k = new Array(99).fill(0);
    for (const [to, from] of MAP) {
      const p = kp[from];
      if (!p) continue;
      k[to * 3] = p.x / w; k[to * 3 + 1] = p.y / h; k[to * 3 + 2] = p.score ?? 0;
    }
    return { t: +(f / fps).toFixed(4), k };
  });
  return { fps, w, h, frames, model: 'proven-lab-wholebody' };
}

/** One Speed Development zone of an attempt: where it is in the clip and its numbers. */
export interface ZoneOut { id: ZoneId; name: string; color: string; range: string; window: string | null; note: string | null; stats: ZoneStat[] }
export interface RuleRun { setup: TestSetup; station: Station | null; match: number | null; result: TestResult | null; reason: string | null; data: Record<string, number>; invalid: boolean; zones: ZoneOut[] }

/** The attempt's zones (sprint tests): split at the lane's zone lines, or the run as one block without a lane. */
export function zonesOf(setup: TestSetup, track: PoseTrack, fit: LaneFit | null): { zones: ZoneOut[]; data: Record<string, number> } {
  const plan = zonesFor(setup);
  if (!plan.length || setup.kind === 'screen') return { zones: [], data: {} };
  const steps = stepsOf(track);
  const laneOk = !!fit && fit.n >= 5 && fit.grade !== 'check';
  const wins = zoneWindows({ plan, tr: track, fit: laneOk ? fit : null, setup, run: runWindow(steps), cuts: [] });
  const dir = travelDirection(track);
  const data: Record<string, number> = {};
  const zones = wins.map((z) => {
    const stats = zoneStats(track, steps, z, dir, laneOk);
    Object.assign(data, zoneData(z, stats));
    const d = ZONE_DEFS[z.id];
    const note = z.t0 == null || z.t1 == null ? (laneOk ? 'Not fully in view in this clip.' : 'Set up the station to split the run into zones.') : null;
    return { id: z.id, name: d.name, color: d.color, range: zoneRange(z), window: z.t0 != null && z.t1 != null ? `${z.t0.toFixed(2)}–${z.t1.toFixed(2)} s` : null, note, stats };
  });
  return { zones, data };
}

/** Keys the protocols' best-attempt rules read (proven_protocols.best_metric). */
function bestKeys(s: TestSetup, r: TestResult): Record<string, number> {
  const get = (re: RegExp) => r.results.find((x) => re.test(x.label))?.raw;
  const out: Record<string, number> = {};
  const put = (k: string, v: number | undefined) => { if (v != null && Number.isFinite(v)) out[k] = +v.toFixed(3); };
  if (s.kind === 'sprint') put('total', get(/^Time to /));
  if (s.kind === 'fly') put('total', get(/^Fly time/));
  if (s.kind === 'accelDecel') { put('stopDistanceM', get(/^Stopping distance/)); put('entrySpeedMs', get(/^Entry speed/)); }
  if (s.kind === 'cod') put('totalS', get(/^Total time/));
  if (s.kind === 'broad') put('distanceM', get(/^Distance/));
  if (s.kind === 'contBroad') put('totalDistanceM', get(/^Total distance/));
  if (s.kind === 'walk') { put('walk10S', get(/^10 m time/)); put('standingHeightM', get(/^Standing height/)); }
  if (s.kind === 'screen') { const reps = r.results.filter((x) => x.label.startsWith('Rep ')); put('repsTotal', reps.length); put('repsPass', reps.filter((x) => x.value === 'pass').length); }
  for (const x of r.results) if (x.raw != null && Number.isFinite(x.raw)) out[`rule_${x.label.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '')}`] = +x.raw.toFixed(3);
  return out;
}

/** Measure one recorded attempt by its test's rules, using the station whose camera view matches. */
export async function measureByRules(testId: string, track: PoseTrack, video: HTMLVideoElement | null): Promise<RuleRun | null> {
  const setup = setupForDrill(testId);
  if (!setup) return null; // vertical jumps, screens: not measured on a lane
  const base: RuleRun = { setup, station: null, match: null, result: null, reason: null, data: {}, invalid: false, zones: [] };
  const noLane = () => { const z = zonesOf(setup, track, null); return { zones: z.zones, data: z.data }; };
  if (setup.kind === 'screen') {
    // screens: rep counts from joint angles, no station or lane
    const result = measureTest(track, null, setup, []);
    return { ...base, result, data: result ? bestKeys(setup, result) : {} };
  }
  const all = await loadStations().catch(() => [] as Station[]);
  const mine = all.filter((s) => s.ref && (s.test === testId || setup.drills.includes(s.test ?? '')));
  if (!mine.length) return { ...base, ...noLane(), reason: `No station saved for ${setup.name}. Set up the station for this test: tap every cone with its distance.` };
  if (!video || video.readyState < 2) return { ...base, ...noLane(), reason: 'The video is not ready to compare with the station.' };
  const cur = greyFrame(video);
  let best: { st: Station; dx: number; dy: number; score: number } | null = null;
  for (const st of mine) {
    if (!st.ref || st.ref.w !== cur.w || st.ref.h !== cur.h) continue;
    const m = viewMatch(unpackGrey(st.ref.data), cur.g, cur.w, cur.h, null);
    if (!best || m.score > best.score) best = { st, ...m };
  }
  if (!best || best.score < 0.6) return { ...base, ...noLane(), match: best?.score ?? null, reason: 'The camera view does not match the saved station: the tripod moved or this is another setup. Recalibrate the station.' };
  const fit = fitLane(shiftMarks(best.st, best.dx, best.dy));
  const result = measureTest(track, fit, setup, stepsOf(track));
  const invalid = !!result?.issues.some((x) => /not a valid|past 15 yd|over the takeoff line|not a continuous/i.test(x));
  const z = zonesOf(setup, track, fit);
  return { ...base, station: best.st, match: best.score, result, data: { ...(result ? bestKeys(setup, result) : {}), ...z.data }, invalid, zones: z.zones };
}
