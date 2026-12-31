import { uiBase } from './drawScale';
// Everyone in a training clip: numbered #1, #2 … (left to right), named by face or by the coach,
// each with their own tracked pose so the coach can review any of them instantly.
import { sb } from '../proven/cloud';
import { everyone } from './pose';
import type { PeopleFrame, PoseTrack } from './pose';

export const PERSON_COLORS = ['#22D3EE', '#F97316', '#A3E635', '#F472B6', '#FACC15', '#818CF8', '#34D399', '#FB7185'];

export interface ClipPerson {
  no: number;
  athleteId: string | null;
  namedBy: 'face' | 'coach' | null;
  faceScore: number | null;
  review: boolean;
  hidden: boolean;
  color: string;
  firstT: number;
  lastT: number;
  coverage: number;
  engine: 'phone' | 'server' | 'lock';
  /** lock: waiting for the server, or it could not find them */
  lockState?: 'pending' | 'done' | 'failed';
  lockError?: string;
  track: PoseTrack;
}

export const isLock = (p: ClipPerson) => p.engine === 'lock';

const hipX = (k: number[]) => (k[69] + k[72]) / 2;
const round = (k: number[]) => k.map((v) => Math.round(v * 1000) / 1000);

/** From the first pose pass (everyone in memory) to numbered people, left to right. */
export function numberPeople(all: PeopleFrame[], fps: number, w: number, h: number, model: string): ClipPerson[] {
  const tracks = everyone(all, fps);
  const withX = tracks.map((ks) => {
    const xs = ks.flatMap((k) => (k ? [hipX(k)] : []));
    return { ks, x: xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length) };
  }).sort((a, b) => a.x - b.x);
  return withX.map(({ ks }, i) => {
    const idx = ks.map((k, j) => (k ? j : -1)).filter((j) => j >= 0);
    return {
      no: i + 1, athleteId: null, namedBy: null, faceScore: null, review: true, hidden: false,
      color: PERSON_COLORS[i % PERSON_COLORS.length],
      firstT: all[idx[0]]?.t ?? 0, lastT: all[idx[idx.length - 1]]?.t ?? 0,
      coverage: +(idx.length / Math.max(1, all.length)).toFixed(3),
      engine: 'phone',
      track: { fps, w, h, model, frames: all.map((f, j) => ({ t: f.t, k: ks[j] ? round(ks[j]!) : null })) },
    };
  });
}

/** Which person is under a tap at time t (0-1 coordinates)? */
export function personAt(people: ClipPerson[], t: number, x: number, y: number): ClipPerson | null {
  let best: ClipPerson | null = null, bd = Infinity;
  for (const p of people) {
    const i = Math.round(t * p.track.fps);
    for (const j of [i, i - 1, i + 1, i - 3, i + 3]) {
      const k = p.track.frames[j]?.k; if (!k) continue;
      let x0 = 1, x1 = 0, y0 = 1, y1 = 0;
      for (let q = 0; q < 33; q++) { if ((k[q * 3 + 2] ?? 0) < 0.2) continue; x0 = Math.min(x0, k[q * 3]); x1 = Math.max(x1, k[q * 3]); y0 = Math.min(y0, k[q * 3 + 1]); y1 = Math.max(y1, k[q * 3 + 1]); }
      const inside = x >= x0 - 0.02 && x <= x1 + 0.02 && y >= y0 - 0.04 && y <= y1 + 0.04;
      const d = Math.hypot(hipX(k) - x, (k[70] + k[73]) / 2 - y) + (inside ? 0 : 0.5);
      if (d < bd) { bd = d; best = p; }
      break;
    }
  }
  return bd < 0.6 ? best : null;
}

const BONES = [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24], [23, 25], [25, 27], [24, 26], [26, 28], [27, 31], [28, 32]];
/** Plain skeleton for people who aren't being analysed. */
export function drawBones(ctx: CanvasRenderingContext2D, k: number[], W: number, H: number, color: string) {
  const lw = Math.max(2, uiBase(W, H) / 260);
  ctx.save(); ctx.strokeStyle = color; ctx.lineWidth = lw; ctx.lineCap = 'round';
  for (const [a, b] of BONES) {
    if ((k[a * 3 + 2] ?? 0) < 0.3 || (k[b * 3 + 2] ?? 0) < 0.3) continue;
    ctx.beginPath(); ctx.moveTo(k[a * 3] * W, k[a * 3 + 1] * H); ctx.lineTo(k[b * 3] * W, k[b * 3 + 1] * H); ctx.stroke();
  }
  ctx.restore();
}

/** Number tag above a person's head. */
export function drawTag(ctx: CanvasRenderingContext2D, k: number[], W: number, H: number, label: string, color: string, focus: boolean) {
  let top = 1, cx = 0, n = 0;
  for (const q of [0, 2, 5, 7, 8, 11, 12]) { if ((k[q * 3 + 2] ?? 0) < 0.2) continue; top = Math.min(top, k[q * 3 + 1]); cx += k[q * 3]; n++; }
  if (!n) return;
  const x = (cx / n) * W, y = Math.max(14, top * H - 18);
  const fs = Math.max(11, uiBase(W, H) / 60);
  ctx.save();
  ctx.font = `800 ${fs}px system-ui, sans-serif`;
  const tw = ctx.measureText(label).width;
  ctx.fillStyle = focus ? color : 'rgba(0,0,0,0.75)';
  ctx.strokeStyle = color; ctx.lineWidth = 2;
  const r = fs * 0.7, bx = x - tw / 2 - 7, by = y - fs * 0.75, bw = tw + 14, bh = fs * 1.5;
  ctx.beginPath(); ctx.roundRect(bx, by, bw, bh, r); ctx.fill(); ctx.stroke();
  ctx.fillStyle = focus ? '#000' : color; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(label, x, y);
  ctx.restore();
}

// ── database ───────────────────────────────────────────────────────────────
type Row = Record<string, unknown>;
const fromRow = (r: Row): ClipPerson => ({
  no: Number(r.person_no), athleteId: (r.athlete_id as string) ?? null, namedBy: (r.named_by as 'face' | 'coach') ?? null,
  faceScore: r.face_score == null ? null : Number(r.face_score), review: !!r.review, hidden: !!r.hidden,
  color: String(r.color ?? PERSON_COLORS[(Number(r.person_no) - 1) % PERSON_COLORS.length]),
  firstT: Number(r.first_t ?? 0), lastT: Number(r.last_t ?? 0), coverage: Number(r.coverage ?? 0),
  engine: String(r.engine ?? 'phone').startsWith('server') ? 'server' : String(r.engine ?? '').startsWith('lock') ? 'lock' : 'phone',
  lockState: r.engine === 'lock-pending' ? 'pending' : r.engine === 'lock-failed' ? 'failed' : r.engine === 'lock' ? 'done' : undefined,
  lockError: ((r.track as { error?: string } | null)?.error) ?? undefined,
  track: (r.track as PoseTrack) ?? { fps: 30, w: 0, h: 0, model: 'lock', frames: [] },
});

/** The coach tapped an athlete on a paused frame: the server locks on to them (a second tap on the same athlete re-anchors). */
export async function addLock(videoId: string, athleteId: string, seed: { t: number; x: number; y: number }, people: ClipPerson[]): Promise<void> {
  if (!sb) throw new Error('PROVEN database is not configured.');
  const mine = people.find((p) => isLock(p) && p.athleteId === athleteId);
  if (mine) {
    const seeds = [...((mine.track as PoseTrack & { seeds?: unknown[] }).seeds ?? []), seed];
    const { error } = await sb.from('proven_clip_people').update({ engine: 'lock-pending', track: { ...mine.track, seeds, error: null }, updated_at: new Date().toISOString() })
      .eq('video_id', videoId).eq('person_no', mine.no);
    if (error) throw new Error(error.message);
    return;
  }
  const used = new Set(people.map((p) => p.no));
  let no = 101; while (used.has(no)) no++;
  const { error } = await sb.from('proven_clip_people').insert({
    video_id: videoId, person_no: no, athlete_id: athleteId, named_by: 'coach', review: true, hidden: false,
    color: PERSON_COLORS[(no - 101) % PERSON_COLORS.length], coverage: 0, first_t: seed.t, last_t: seed.t,
    engine: 'lock-pending', track: { fps: 30, w: 0, h: 0, model: 'lock', frames: [], seeds: [seed] },
  });
  if (error) throw new Error(error.message);
}

export async function removeLock(videoId: string, no: number): Promise<void> {
  if (!sb) return;
  const { error } = await sb.from('proven_clip_people').delete().eq('video_id', videoId).eq('person_no', no).like('engine', 'lock%');
  if (error) throw new Error(error.message);
}

export async function loadPeople(videoId: string): Promise<ClipPerson[]> {
  if (!sb) return [];
  const { data, error } = await sb.from('proven_clip_people').select('*').eq('video_id', videoId).order('person_no');
  if (error) return [];
  return (data ?? []).map(fromRow);
}

/** Replace everyone saved for this clip (after a new pose pass). */
export async function savePeople(videoId: string, people: ClipPerson[]): Promise<void> {
  if (!sb) return;
  // never the athletes the coach locked on to
  const del = await sb.from('proven_clip_people').delete().eq('video_id', videoId).or('engine.is.null,engine.not.like.lock*');
  if (del.error) throw new Error(del.error.message);
  people = people.filter((p) => !isLock(p));
  if (!people.length) return;
  const { error } = await sb.from('proven_clip_people').insert(people.map((p) => ({
    video_id: videoId, person_no: p.no, athlete_id: p.athleteId, named_by: p.namedBy, face_score: p.faceScore,
    review: p.review, hidden: p.hidden, color: p.color, first_t: p.firstT, last_t: p.lastT, coverage: p.coverage,
    engine: p.engine, track: p.track,
  })));
  if (error) throw new Error(error.message);
}

export async function updatePerson(videoId: string, no: number, patch: Partial<Pick<ClipPerson, 'athleteId' | 'review' | 'hidden'>>): Promise<void> {
  if (!sb) return;
  const row: Row = { updated_at: new Date().toISOString() };
  if ('athleteId' in patch) { row.athlete_id = patch.athleteId; row.named_by = patch.athleteId ? 'coach' : null; row.face_score = null; }
  if ('review' in patch) row.review = patch.review;
  if ('hidden' in patch) row.hidden = patch.hidden;
  const { error } = await sb.from('proven_clip_people').update(row).eq('video_id', videoId).eq('person_no', no);
  if (error) throw new Error(error.message);
}

// ── Face ID consent (parents' signed media release + biometric line) ────────
export async function getFaceConsent(athleteId: string): Promise<{ consent: boolean; faces: number }> {
  if (!sb) return { consent: false, faces: 0 };
  const [c, f] = await Promise.all([
    sb.from('proven_face_consent').select('consent').eq('athlete_id', athleteId).maybeSingle(),
    sb.from('proven_face_refs').select('id', { count: 'exact', head: true }).eq('athlete_id', athleteId),
  ]);
  return { consent: !!c.data?.consent, faces: f.count ?? 0 };
}
/** Turning consent off deletes the athlete's face data (database trigger). */
export async function setFaceConsent(athleteId: string, consent: boolean): Promise<void> {
  if (!sb) return;
  const { error } = await sb.from('proven_face_consent').upsert({ athlete_id: athleteId, consent, source: consent ? 'Youth Sports Media Release (signed)' : null, recorded_at: new Date().toISOString() }, { onConflict: 'athlete_id' });
  if (error) throw new Error(error.message);
}
