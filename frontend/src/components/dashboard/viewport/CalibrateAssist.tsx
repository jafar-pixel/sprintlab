// PROVEN Lab: calibration helpers on the Calibrate step.
// ✨ AI finds something of known length · 🧍 stand-on-line (no cones) · 📏 draw the ruler · 🔶 virtual cones · Skip.
import { useState } from 'react';
import type { CalibrationData } from './CalibrationAndMeasurements/CalibrationOverlay';
import { aiCalibrate, describe, grabFrame, normLen } from '../../../athlete/calibrate';
import type { CalCandidate, Pt } from '../../../athlete/calibrate';

interface KP { x: number; y: number; score: number }

export function calFromPoints(a: Pt, b: Pt, meters: number, aspect: number): CalibrationData {
  const dx = (b.x - a.x) * aspect, dy = b.y - a.y;
  return {
    pixelsPerMeter: normLen(a, b, aspect) / meters,
    lineStart: a,
    lineEnd: b,
    realMeters: meters,
    aspectRatio: aspect,
    lineAngleDeg: (Math.atan2(Math.abs(dy), Math.abs(dx)) * 180) / Math.PI,
  };
}

interface Props {
  videoEl: HTMLVideoElement | null;
  videoW: number;
  videoH: number;
  calibration: CalibrationData | null;
  setCalibration: (c: CalibrationData) => void;
  startRuler: () => void;
  cancelRuler: () => void;
  /** The hand ruler is open. */
  ruling: boolean;
  /** Hips in the frame on screen (pose px), for stand-on-line. */
  currentFrame: number;
  getKeypoints: ((f: number) => KP[]) | null;
  poseW: number;
  poseH: number;
  poseReady: boolean;
  testName?: string;
  lines?: string;
  zoneMeters?: number;
  heightM?: number | null;
  onSkip?: (() => void) | null;
  cones: { on: boolean; stepYd: number };
  setCones: (c: { on: boolean; stepYd: number }) => void;
}

const B = 'px-2 py-1 rounded-sm border text-[10px] uppercase tracking-widest transition-colors';

export function CalibrateAssist(p: Props) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [cands, setCands] = useState<CalCandidate[] | null>(null);
  const [idx, setIdx] = useState(0);
  const [before, setBefore] = useState<CalibrationData | null>(null);
  const [stand, setStand] = useState<{ start?: Pt; finish?: Pt } | null>(null);
  const [meters, setMeters] = useState('');
  const aspect = p.videoW && p.videoH ? p.videoW / p.videoH : 16 / 9;

  const apply = (list: CalCandidate[], i: number) => {
    const c = list[i]; if (!c) return;
    setIdx(i);
    p.setCalibration(calFromPoints(c.a, c.b, c.meters, aspect));
  };

  const runAi = async () => {
    if (!p.videoEl) return;
    p.cancelRuler();
    setBusy(true); setMsg(null); setCands(null); setStand(null);
    try {
      const frame = grabFrame(p.videoEl);
      const r = await aiCalibrate(frame, { test: p.testName, lines: p.lines, zoneMeters: p.zoneMeters, heightM: p.heightM });
      if (!r.candidates.length) { setMsg(r.note ?? 'Nothing of known length found in this frame. Try another frame, stand-on-line, or draw the ruler.'); return; }
      setBefore(p.calibration);
      setCands(r.candidates);
      apply(r.candidates, 0);
    } catch (e) { setMsg((e as Error).message); } finally { setBusy(false); }
  };

  const hips = (): Pt | null => {
    if (!p.getKeypoints || !p.poseW || !p.poseH) return null;
    const k = p.getKeypoints(p.currentFrame);
    const l = k?.[11], r = k?.[12];
    if (!l || !r || l.score < 0.3 || r.score < 0.3) return null;
    return { x: (l.x + r.x) / 2 / p.poseW, y: (l.y + r.y) / 2 / p.poseH };
  };
  const mark = () => {
    const h = hips();
    if (!h) { setMsg(p.poseReady ? 'Can’t see the hips in this frame — step to a frame where the athlete stands clearly.' : 'Turn on pose first: stand-on-line uses the athlete’s hips.'); return; }
    setMsg(null);
    if (!stand?.start) { setStand({ start: h }); return; }
    setStand({ ...stand, finish: h });
    setMeters(p.zoneMeters ? String(+p.zoneMeters.toFixed(3)) : '');
  };
  const saveStand = () => {
    const m = Number(meters.replace(',', '.'));
    if (!stand?.start || !stand.finish || !(m > 0)) return;
    p.setCalibration(calFromPoints(stand.start, { x: stand.finish.x, y: stand.start.y }, m, aspect));
    setStand(null);
  };

  return (
    <div className="absolute top-2 left-2 z-30 max-w-[min(560px,92%)] max-md:top-auto max-md:bottom-1 max-md:left-1 max-md:right-1 max-md:max-w-none max-md:max-h-[45%] max-md:overflow-y-auto flex flex-col gap-1.5 px-2.5 py-2 bg-zinc-950/90 border border-amber-500/50 rounded-sm backdrop-blur-sm font-sans text-zinc-200 pointer-events-auto">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-[10px] uppercase tracking-[0.2em] text-amber-400 mr-1">Calibrate</span>
        <button className={`${B} border-cyan-500/60 text-cyan-300 hover:bg-cyan-500/10`} disabled={busy} onClick={() => void runAi()}>{busy ? '✨ Looking…' : '✨ AI find'}</button>
        <button className={`${B} border-orange-500/60 text-orange-300 hover:bg-orange-500/10`} onClick={() => { p.cancelRuler(); setCands(null); setStand({}); setMsg(null); }}>🧍 Stand-on-line</button>
        <button className={`${B} ${p.ruling ? 'border-amber-500 text-amber-300 bg-amber-500/10' : 'border-zinc-600 hover:bg-zinc-800'}`} onClick={() => { setCands(null); setStand(null); if (p.ruling) p.cancelRuler(); else p.startRuler(); }}>{p.ruling ? '📏 Drawing… (cancel)' : '📏 Draw ruler'}</button>
        {p.calibration && (
          <button className={`${B} ${p.cones.on ? 'border-orange-500 text-orange-300 bg-orange-500/10' : 'border-zinc-600'}`} onClick={() => p.setCones({ ...p.cones, on: !p.cones.on })}>🔶 Cones</button>
        )}
        {p.calibration && p.cones.on && (
          <select value={p.cones.stepYd} onChange={(e) => p.setCones({ ...p.cones, stepYd: Number(e.target.value) })} className="bg-zinc-900 border border-zinc-700 text-[10px] px-1 py-0.5">
            {[1, 2, 5, 10].map((y) => <option key={y} value={y}>every {y} yd</option>)}
          </select>
        )}
        {p.onSkip && !p.calibration && <button className={`${B} border-zinc-700 text-zinc-400 hover:text-amber-300`} onClick={p.onSkip}>Skip →</button>}
      </div>

      {cands && cands[idx] && (
        <div className="flex flex-wrap items-center gap-2 text-[11px] text-cyan-200">
          ✨ {describe(cands[idx])}
          {cands.length > 1 && <button className="underline text-zinc-300" onClick={() => apply(cands, (idx + 1) % cands.length)}>Next ({idx + 1}/{cands.length}) ›</button>}
          <button className="underline text-zinc-300" onClick={() => setCands(null)}>Keep</button>
          <button className="underline text-zinc-400" onClick={() => { if (before) p.setCalibration(before); setCands(null); p.startRuler(); }}>Wrong — draw it</button>
        </div>
      )}

      {stand && !stand.finish && (
        <div className="flex flex-wrap items-center gap-2 text-[11px] text-orange-200">
          🧍 {stand.start ? 'Step 2: go to the frame where the athlete stands on the FINISH spot' : 'Step 1: go to the frame where the athlete stands still on the START spot'}
          <button className={`${B} border-orange-500 bg-orange-500 text-black`} onClick={mark}>Mark {stand.start ? 'finish' : 'start'}</button>
          <button className="underline text-zinc-400" onClick={() => setStand(null)}>Cancel</button>
        </div>
      )}
      {stand?.finish && (
        <form className="flex flex-wrap items-center gap-2 text-[11px]" onSubmit={(e) => { e.preventDefault(); saveStand(); }}>
          Distance between the two spots
          <input autoFocus inputMode="decimal" value={meters} onChange={(e) => setMeters(e.target.value)} placeholder="9.14" className="w-20 bg-zinc-900 border border-zinc-700 px-1.5 py-0.5" />
          m
          <button type="submit" className={`${B} border-amber-500 text-amber-300`} disabled={!(Number(meters.replace(',', '.')) > 0)}>Save</button>
          <button type="button" className="underline text-zinc-400" onClick={() => setStand(null)}>Cancel</button>
          <span className="text-zinc-500">10 yd = 9.144 m</span>
        </form>
      )}

      {msg && <div className="text-[11px] text-amber-300">{msg}</div>}
      {p.ruling && <div className="text-[10px] text-amber-300">Click point A, then point B on two marks a known distance apart, then type the distance.</div>}
      {!cands && !stand && !msg && !p.ruling && (
        <div className="text-[10px] text-zinc-500">
          {p.calibration ? `Calibrated: ${p.calibration.realMeters} m ruler.` : 'No cones? Use stand-on-line, or let the AI find court/field/track lines.'}
        </div>
      )}
    </div>
  );
}
