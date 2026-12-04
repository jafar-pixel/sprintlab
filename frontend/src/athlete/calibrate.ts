// Calibration helpers shared by the Studio and PROVEN Lab:
// ✨ AI auto-calibrate (Gemini finds cones / lines of known length in a still frame),
// 🧍 stand-on-line (athlete stands at the start, then the finish),
// 🔶 virtual cones (yard marks drawn from the ruler).
// All points are normalised 0-1 over the video frame.

import { sb } from '../proven/cloud';

export type Pt = { x: number; y: number };
export const YARD = 0.9144;

export interface CalCandidate {
  kind: string;
  label: string;
  a: Pt;
  b: Pt;
  meters: number;
  confidence: number;
  atDepth: boolean;
  reason?: string;
  /** Agreement with the athlete's height, as a fraction (0.04 = 4 % apart), when known. */
  heightGap?: number | null;
}

/** One still frame from a playing/paused video as base64 JPEG (no data: prefix). */
export function grabFrame(v: HTMLVideoElement, maxW = 1280): { image: string; w: number; h: number } {
  const vw = v.videoWidth, vh = v.videoHeight;
  if (!vw || !vh) throw new Error('The video is not ready yet.');
  const s = Math.min(1, maxW / vw);
  const c = document.createElement('canvas');
  c.width = Math.round(vw * s); c.height = Math.round(vh * s);
  const ctx = c.getContext('2d')!;
  ctx.drawImage(v, 0, 0, c.width, c.height);
  let url: string;
  try { url = c.toDataURL('image/jpeg', 0.85); } catch { throw new Error('This video can’t be read by the browser (cross-site file). Draw the ruler instead.'); }
  return { image: url.slice(url.indexOf(',') + 1), w: vw, h: vh };
}

/** Real length of a line on screen, in "frame heights", the unit SprintLab calibrations use. */
export const normLen = (a: Pt, b: Pt, aspect: number) => Math.hypot((b.x - a.x) * aspect, b.y - a.y);

/** Sort: sure, at the athlete's depth, physical markers first. */
export function rank(c: CalCandidate[]): CalCandidate[] {
  const kindW: Record<string, number> = { cones: 0.15, poles: 0.15, yard_lines: 0.1, lane_lines: 0.08, court_lines: 0.08, hurdle: 0.03, box: 0, mat: 0, other: -0.1 };
  const score = (x: CalCandidate) => x.confidence + (x.atDepth ? 0.2 : 0) + (kindW[x.kind] ?? 0) - (x.heightGap != null && x.heightGap > 0.12 ? 0.6 : 0);
  return [...c].sort((p, q) => score(q) - score(p));
}

/**
 * Ask the AI for references of known length in this frame.
 * heightPerM: frame-heights per metre measured from the athlete's height (for a cross-check), if known.
 */
export async function aiCalibrate(
  frame: { image: string; w: number; h: number },
  ctx: { test?: string; lines?: string; zoneMeters?: number; heightM?: number | null; heightPerM?: number | null },
): Promise<{ candidates: CalCandidate[]; note: string | null }> {
  if (!sb) throw new Error('Sign in to PROVEN to use AI calibration.');
  const { data, error } = await sb.functions.invoke('proven-video', {
    body: { action: 'calibrate', image: frame.image, w: frame.w, h: frame.h, test: ctx.test, lines: ctx.lines, zoneMeters: ctx.zoneMeters, heightM: ctx.heightM ?? undefined },
  });
  if (error) {
    let msg = error.message;
    try { const c = (error as { context?: Response }).context; if (c) msg = (await c.json()).error ?? msg; } catch { /* keep */ }
    throw new Error(msg);
  }
  const aspect = frame.w / frame.h;
  const raw = ((data?.candidates ?? []) as Record<string, unknown>[]);
  const cands: CalCandidate[] = raw
    .map((r) => {
      const a = { x: Number(r.ax) / 1000, y: Number(r.ay) / 1000 };
      const b = { x: Number(r.bx) / 1000, y: Number(r.by) / 1000 };
      const meters = Number(r.meters);
      const c: CalCandidate = {
        kind: String(r.kind ?? 'other'), label: String(r.label ?? 'reference'), a, b, meters,
        confidence: Math.max(0, Math.min(1, Number(r.confidence) || 0)), atDepth: !!r.at_athlete_depth, reason: r.reason ? String(r.reason) : undefined,
      };
      if (ctx.heightPerM) {
        const perM = normLen(a, b, aspect) / meters;
        c.heightGap = Math.abs(perM - ctx.heightPerM) / ctx.heightPerM;
      }
      return c;
    })
    .filter((c) => [c.a.x, c.a.y, c.b.x, c.b.y].every((v) => Number.isFinite(v) && v >= 0 && v <= 1) && c.meters > 0 && normLen(c.a, c.b, aspect) > 0.02);
  return { candidates: rank(cands), note: data?.note ? String(data.note) : null };
}

/** Stand-on-line: hips at the start and at the finish → a ruler between them (on the ground line, height of the first mark). */
export function standOnLine(start: Pt, finish: Pt, meters: number): { a: Pt; b: Pt; meters: number } {
  return { a: start, b: { x: finish.x, y: start.y }, meters };
}

/** Normalised x per metre along a (near-)horizontal ruler. */
export function xPerMeter(a: Pt, b: Pt, meters: number, aspect: number): number {
  return normLen(a, b, aspect) / meters / aspect;
}

export interface Cone { x: number; y: number; yd: number; label: string }
/**
 * Virtual cones every `stepYd` yards from an origin, in the run direction, across the visible frame.
 * originYd labels the first cone (e.g. 10 for a fly zone starting at the 10).
 */
export function virtualCones(origin: Pt, perM: number, dir: 'ltr' | 'rtl', stepYd: number, originYd = 0, maxYd = 100): Cone[] {
  if (!(perM > 0) || !(stepYd > 0)) return [];
  const sign = dir === 'ltr' ? 1 : -1;
  const out: Cone[] = [];
  for (let k = -20; k <= 40; k++) {
    const yd = originYd + k * stepYd;
    if (yd < 0 || yd > maxYd) continue;
    const x = origin.x + sign * (yd - originYd) * YARD * perM;
    if (x < -0.02 || x > 1.02) continue;
    out.push({ x, y: origin.y, yd, label: `${+yd.toFixed(1)} yd` });
  }
  return out;
}

/** Orange cone with a label, drawn on a canvas in pixels. */
export function drawCone(ctx: CanvasRenderingContext2D, x: number, y: number, label: string, size: number, strong = false) {
  const h = size, w = size * 0.8;
  ctx.save();
  ctx.globalAlpha = strong ? 1 : 0.9;
  ctx.beginPath();
  ctx.moveTo(x, y - h); ctx.lineTo(x + w / 2, y); ctx.lineTo(x - w / 2, y); ctx.closePath();
  ctx.fillStyle = '#FF7A00'; ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.6)'; ctx.lineWidth = 1; ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.fillRect(x - w * 0.28, y - h * 0.55, w * 0.56, h * 0.12);
  ctx.setLineDash([4, 4]); ctx.strokeStyle = 'rgba(255,122,0,0.55)'; ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(x, y - h * 3); ctx.lineTo(x, y - h); ctx.stroke(); ctx.setLineDash([]);
  ctx.font = `bold ${Math.max(10, size * 0.45)}px system-ui, sans-serif`;
  const tw = ctx.measureText(label).width;
  ctx.fillStyle = 'rgba(0,0,0,0.75)';
  ctx.fillRect(x - tw / 2 - 4, y + 3, tw + 8, size * 0.6);
  ctx.fillStyle = '#FFB066'; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
  ctx.fillText(label, x, y + 4);
  ctx.restore();
}

/** Plain-words line for a candidate. */
export function describe(c: CalCandidate): string {
  const conf = c.confidence >= 0.75 ? 'high' : c.confidence >= 0.5 ? 'medium' : 'low';
  const gap = c.heightGap != null ? ` · height check ${c.heightGap <= 0.06 ? '✓' : '⚠'} ${(c.heightGap * 100).toFixed(0)}% apart` : '';
  return `${c.label} · ${c.meters.toFixed(2)} m · confidence ${conf}${c.atDepth ? '' : ' · not at athlete depth'}${gap}`;
}
