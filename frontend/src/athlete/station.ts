// A station = one calibrated camera setup at the track (e.g. "40 yd · start camera").
// It keeps the cones (picture position + real distance), the accuracy check, and a small
// reference picture of the view. A new clip is compared with the reference picture:
// same view → the calibration is applied by itself (shifted if the tripod was nudged);
// different view → the coach is told the camera moved and to calibrate again.
import { sb } from '../proven/cloud';
import type { Mark } from './lanecal';
import { fitLane } from './lanecal';

export interface Station {
  id: string; name: string; test: string | null; meters: number; marks: Mark[];
  w: number; h: number; fps: number | null;
  ref: { w: number; h: number; data: string } | null; // grey thumbnail, base64
  checkCm: number | null; grade: string; created_at: string; saved: 'cloud' | 'device';
}

export const REF_W = 192;
const LOCAL = 'proven.stations.v1';

export function greyFrame(v: HTMLVideoElement, w = REF_W): { w: number; h: number; g: Float32Array } {
  const h = Math.max(48, Math.round((w * (v.videoHeight || 9)) / (v.videoWidth || 16)));
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(v, 0, 0, w, h);
  const d = ctx.getImageData(0, 0, w, h).data;
  const g = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) g[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2];
  return { w, h, g };
}
export const packGrey = (g: Float32Array) => { let s = ''; for (let i = 0; i < g.length; i++) s += String.fromCharCode(Math.max(0, Math.min(255, Math.round(g[i])))); return btoa(s); };
export const unpackGrey = (b: string) => { const s = atob(b); const g = new Float32Array(s.length); for (let i = 0; i < s.length; i++) g[i] = s.charCodeAt(i); return g; };

/**
 * Is this the same view as the station's reference? Search the shift (people masked) and score
 * the match with normalised correlation (1 = identical picture, 0 = unrelated).
 */
export function viewMatch(ref: Float32Array, cur: Float32Array, w: number, h: number, mask: Uint8Array | null, range = 24): { dx: number; dy: number; score: number } {
  let best = { dx: 0, dy: 0, score: -1 };
  const step = 2;
  const score = (dx: number, dy: number) => {
    let n = 0, sa = 0, sb2 = 0, saa = 0, sbb = 0, sab = 0;
    for (let y = Math.max(0, dy); y < Math.min(h, h + dy); y += step) {
      for (let x = Math.max(0, dx); x < Math.min(w, w + dx); x += step) {
        const ib = y * w + x, ia = (y - dy) * w + (x - dx);
        if (mask && mask[ib]) continue;
        const a = ref[ia], b = cur[ib];
        sa += a; sb2 += b; saa += a * a; sbb += b * b; sab += a * b; n++;
      }
    }
    if (n < (w * h) / (step * step * 4)) return -1;
    const cov = sab / n - (sa / n) * (sb2 / n), va = saa / n - (sa / n) ** 2, vb = sbb / n - (sb2 / n) ** 2;
    return va > 1 && vb > 1 ? cov / Math.sqrt(va * vb) : -1;
  };
  for (let dy = -Math.round(range / 3); dy <= Math.round(range / 3); dy += 2) for (let dx = -range; dx <= range; dx += 2) { const s = score(dx, dy); if (s > best.score) best = { dx, dy, score: s }; }
  const c = best;
  for (let dy = c.dy - 1; dy <= c.dy + 1; dy++) for (let dx = c.dx - 1; dx <= c.dx + 1; dx++) { const s = score(dx, dy); if (s > best.score) best = { dx, dy, score: s }; }
  return { ...best, score: Math.round(best.score * 1000) / 1000 };
}

/** Marks of a station placed on a clip whose view is shifted by (dx, dy) px at reference size. */
export function shiftMarks(st: Station, dx: number, dy: number): Mark[] {
  const rw = st.ref?.w ?? REF_W, rh = st.ref?.h ?? REF_W;
  return st.marks.map((p) => ({ x: +(p.x + dx / rw).toFixed(4), y: +(p.y + dy / rh).toFixed(4), m: p.m }));
}

// ── saving ──────────────────────────────────────────────────────────────────
function readLocal(): Station[] { try { return JSON.parse(localStorage.getItem(LOCAL) ?? '[]'); } catch { return []; } }
function writeLocal(xs: Station[]) { try { localStorage.setItem(LOCAL, JSON.stringify(xs.slice(-40))); } catch { /* storage full or blocked */ } }

type Row = { id: string; category: string | null; camera_role: string | null; known_m: number | null; image_w: number | null; image_h: number | null; fps: number | null; points: Mark[] | null; extrinsics: { ref?: Station['ref'] } | null; checks: { checkCm?: number | null; grade?: string } | null; created_at: string };

export async function loadStations(): Promise<Station[]> {
  const local = readLocal();
  if (!sb) return local;
  const { data, error } = await sb.from('proven_camera_calibrations').select('id, category, camera_role, known_m, image_w, image_h, fps, points, extrinsics, checks, created_at').eq('method', 'lane_fit').order('created_at', { ascending: false }).limit(50);
  const cloud: Station[] = error || !data ? [] : (data as Row[]).map((r) => ({
    id: r.id, name: r.camera_role ?? 'Station', test: r.category, meters: Number(r.known_m ?? 0), marks: r.points ?? [],
    w: r.image_w ?? 0, h: r.image_h ?? 0, fps: r.fps, ref: r.extrinsics?.ref ?? null,
    checkCm: r.checks?.checkCm ?? null, grade: r.checks?.grade ?? 'unchecked', created_at: r.created_at, saved: 'cloud',
  }));
  const ids = new Set(cloud.map((s) => s.id));
  return [...cloud, ...local.filter((s) => !ids.has(s.id))].sort((a, b) => b.created_at.localeCompare(a.created_at));
}

/** Save a station: to the cloud when allowed, always on this device. Returns where it was kept. */
export async function saveStation(s: Omit<Station, 'id' | 'created_at' | 'saved' | 'checkCm' | 'grade'>): Promise<Station> {
  const fit = fitLane(s.marks);
  const base = { ...s, checkCm: fit?.checkCm ?? null, grade: fit?.grade ?? 'unchecked', created_at: new Date().toISOString() };
  const pxPerM = fit && s.w ? Math.abs(fit.toX(s.meters) - fit.toX(0)) * s.w / s.meters : null;
  const { data, error } = sb ? await sb.from('proven_camera_calibrations').insert({
    method: 'lane_fit', category: s.test, camera_role: s.name, device_key: navigator.userAgent.slice(0, 120),
    known_m: s.meters, px_per_m: pxPerM, image_w: s.w, image_h: s.h, fps: s.fps,
    points: s.marks, extrinsics: { ref: s.ref }, checks: { checkCm: base.checkCm, grade: base.grade, rmsCm: fit?.rmsCm ?? null },
    passed: base.grade === 'excellent' || base.grade === 'good',
  } as never).select('id').maybeSingle() : { data: null, error: true };
  const st: Station = { ...base, id: (data as { id: string } | null)?.id ?? `local-${Date.now()}`, saved: error || !data ? 'device' : 'cloud' };
  writeLocal([...readLocal(), st]);
  return st;
}
