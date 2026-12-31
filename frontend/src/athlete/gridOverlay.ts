import { uiBase } from './drawScale';
// The test grid drawn on the video, in the style of the PROVEN field grids: shaded sections,
// a numbered line every unit, small ticks between, metres under each number, coloured marks.
// Everything is placed with the clip's own lane fit, so it sits on the real cones.
import type { LaneFit } from './lanecal';
import type { TestSetup } from './testSetups';
import { UNIT_M, cameraFor, fromMeters, toMeters } from './testSetups';

const MARK_COL: Record<string, string> = { start: '#34C759', finish: '#FF3B30', stop: '#FF3B30', turn: '#FF3B30', brake: '#FFB020', split: '#FF7A00', takeoff: '#34C759', runin: '#8A9AB5' };

export interface GridSpan { from: number; to: number } // in the setup's unit

/** Where the grid is drawn: the stretch the calibrated cones cover (±half a unit), inside the test. */
export function gridSpan(s: TestSetup, fit: LaneFit, coneMeters: number[]): GridSpan | null {
  if (!coneMeters.length) return null;
  const lo = fromMeters(s, Math.min(...coneMeters)) - 0.5 * (s.unit === 'ft' ? 3 : 1);
  const hi = fromMeters(s, Math.max(...coneMeters)) + 0.5 * (s.unit === 'ft' ? 3 : 1);
  const testLo = Math.min(0, ...s.marks.map((m) => m.at)), testHi = s.length;
  const from = Math.max(lo, testLo), to = Math.min(hi, testHi);
  return to > from && Number.isFinite(fit.toX(toMeters(s, from))) ? { from, to } : null;
}

function pill(ctx: CanvasRenderingContext2D, x: number, y: number, text: string, color: string, fs: number, bg = 'rgba(5,8,14,0.88)') {
  ctx.font = `800 ${fs}px Inter, system-ui, sans-serif`;
  const w = ctx.measureText(text).width + fs * 0.6, h = fs * 1.3;
  ctx.fillStyle = bg; ctx.fillRect(x - w / 2, y, w, h);
  ctx.fillStyle = color; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
  ctx.fillText(text, x, y + fs * 0.15);
  ctx.textAlign = 'start'; ctx.textBaseline = 'alphabetic';
}

/** Draw the test grid. Coordinates: ground (the caller applies the camera shift). */
export function drawTestGrid(ctx: CanvasRenderingContext2D, W: number, H: number, s: TestSetup, fit: LaneFit, coneMeters: number[]) {
  const span = gridSpan(s, fit, coneMeters);
  if (!span) return;
  const fs = Math.max(11, uiBase(W, H) / 62);
  const half = H * 0.022;
  const X = (v: number) => fit.toX(toMeters(s, v)) * W;
  const Y = (v: number) => fit.yAt(fit.toX(toMeters(s, v))) * H;
  ctx.save();
  // shaded sections, alternating strength per labelled unit
  for (const z of s.zones) {
    const a = Math.max(z.from, span.from), b = Math.min(z.to, span.to);
    if (b <= a) continue;
    for (let v = a, i = 0; v < b - 1e-6; v += s.labelEvery, i++) {
      const w = Math.min(b, v + s.labelEvery);
      ctx.globalAlpha = (Math.floor(v / s.labelEvery) % 2 === 0) ? 0.32 : 0.14;
      ctx.fillStyle = z.color;
      ctx.beginPath(); ctx.moveTo(X(v), Y(v) - half); ctx.lineTo(X(w), Y(w) - half); ctx.lineTo(X(w), Y(w) + half); ctx.lineTo(X(v), Y(v) + half); ctx.closePath(); ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
  // labels thin out when the lines are close together (a 12 ft broad jump seen from the 10 yd camera)
  const midV = (span.from + span.to) / 2;
  const gapPx = Math.abs(X(midV + s.labelEvery) - X(midV));
  const every = gapPx < fs * 1.9 ? 2 : 1;           // number every other line
  const showM = gapPx * every >= fs * 3.6;           // metres under the numbers only when they fit
  // ticks and numbered lines
  const start = Math.ceil(span.from / s.tickEvery - 1e-6) * s.tickEvery;
  for (let v = start; v <= span.to + 1e-6; v += s.tickEvery) {
    const vv = +v.toFixed(4);
    const labelled = Math.abs(vv / s.labelEvery - Math.round(vv / s.labelEvery)) < 1e-6;
    const mid = !labelled && Math.abs((vv * 2) / s.labelEvery - Math.round((vv * 2) / s.labelEvery)) < 1e-6;
    const L = labelled ? half : mid ? half * 0.6 : half * 0.35;
    ctx.strokeStyle = 'rgba(255,255,255,0.92)'; ctx.lineWidth = labelled ? 3 : mid ? 1.8 : 1;
    ctx.beginPath(); ctx.moveTo(X(vv), Y(vv) - L); ctx.lineTo(X(vv), Y(vv) + L); ctx.stroke();
    const nth = Math.round(vv / s.labelEvery);
    if (labelled && nth % every === 0 && !s.marks.some((m) => Math.abs(m.at - vv) < 1e-6)) {
      pill(ctx, X(vv), Y(vv) + half + fs * 0.3, s.unit === 'ft' ? `${vv}′` : `${vv}`, '#FFFFFF', fs);
      if (s.unit !== 'm' && showM) pill(ctx, X(vv), Y(vv) + half + fs * 1.75, `${(vv * UNIT_M[s.unit]).toFixed(2)} m`, '#AFC0D5', fs * 0.72);
    }
  }
  // the test's marks: tall coloured lines with their name above and value below
  for (const m of s.marks) {
    if (m.at < span.from - 1e-6 || m.at > span.to + 1e-6) continue;
    const col = MARK_COL[m.kind] ?? '#FFFFFF';
    ctx.strokeStyle = col; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(X(m.at), Y(m.at) - half * 1.8); ctx.lineTo(X(m.at), Y(m.at) + half * 1.8); ctx.stroke();
    pill(ctx, X(m.at), Y(m.at) - half * 1.8 - fs * 1.5, m.label, col, fs * 0.9);
    const val = s.unit === 'ft' ? `${m.at}′` : `${+m.at.toFixed(2)} ${s.unit}`;
    pill(ctx, X(m.at), Y(m.at) + half * 1.8 + fs * 0.3, val, col, fs);
  }
  // which camera of the test this clip is
  const cam = cameraFor(s, [toMeters(s, span.from), toMeters(s, span.to)]);
  const title = `${s.name}${cam && s.cameras.length > 1 ? ` · ${cam.name}: ${cam.from}–${cam.to} ${s.unit}` : ''}`;
  ctx.restore();
  return title;
}
