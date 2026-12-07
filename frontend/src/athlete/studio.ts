// Data for the Video Analysis Studio: drawings, voice-overs, notes and AI reports on a clip.

import { sb } from '../proven/cloud';
import type { AthleteRow, Me, Video } from './api';
import type { AICard } from './Cards';

export type Tool = 'none' | 'pen' | 'line' | 'arrow' | 'circle' | 'angle';
export interface Shape { type: Exclude<Tool, 'none'>; pts: [number, number][]; color: string }
export type TimelineEvent =
  | { at: number; type: 'init'; t: number; rate: number; pose: boolean }
  | { at: number; type: 'play' | 'pause' }
  | { at: number; type: 'seek'; t: number }
  | { at: number; type: 'rate'; rate: number }
  | { at: number; type: 'pose'; on: boolean }
  | { at: number; type: 'shape'; shape: Shape }
  | { at: number; type: 'clear' };

export interface VideoNote {
  id: string; video_id: string; author_profile_id: string; kind: 'drawing' | 'voiceover' | 'note';
  t_start: number | null; t_end: number | null; title: string | null; body: string | null;
  shapes: Shape[] | null; timeline: TimelineEvent[] | null; audio_path: string | null; duration_ms: number | null;
  visible_to_athlete: boolean; created_at: string;
}

export interface ReportFinding { fault_key: string; title: string; severity: 'watch' | 'fix' | 'priority'; times_s: number[]; seen: string; numbers?: string; cause?: string; cues: string[]; drills?: string[] }
export interface VideoReport {
  summary: string; movement: string; phase: string; film_quality: string; watched_video?: boolean;
  strengths: { title: string; time_s?: number; evidence: string }[];
  findings: ReportFinding[];
  cards: (Omit<AICard, 'key' | 'kind'> & { ref: string })[];
  next_film?: string;
  /** Which PROVEN test the clip is ('none' = not a test). */
  matched_test?: string;
  /** The gate's answer (reports made before the gate have none). */
  gate?: { cards_allowed: boolean; why: string; dropped?: { title: string; why: string }[]; flow?: string | null; art?: 'female' | 'male' | null; profile_gaps?: string[] };
}
export interface SavedReport { id: string; video_id: string; report: VideoReport; model: string | null; watched_video: boolean; created_at: string; author_profile_id: string }

const MISSING = 'The Video Studio tables are not in the database yet. Run supabase/2026-12-03e_proven_video_studio.sql once.';
const friendly = (m: string) => (/relation .*proven_video_(notes|reports)|does not exist|schema cache/i.test(m) ? MISSING : /row-level/i.test(m) ? "You don't have permission to do that." : m);

export async function listNotes(videoId: string): Promise<VideoNote[]> {
  if (!sb) return [];
  const { data, error } = await sb.from('proven_video_notes').select('*').eq('video_id', videoId).order('created_at');
  if (error) throw new Error(friendly(error.message));
  return (data ?? []) as VideoNote[];
}

export async function saveNote(n: Partial<VideoNote> & { video_id: string; kind: VideoNote['kind'] }) {
  if (!sb) return;
  const { error } = await sb.from('proven_video_notes').insert(n);
  if (error) throw new Error(friendly(error.message));
}

export async function deleteNote(n: VideoNote) {
  if (!sb) return;
  const { error } = await sb.from('proven_video_notes').delete().eq('id', n.id);
  if (error) throw new Error(friendly(error.message));
  if (n.audio_path) await sb.storage.from('proven-voice').remove([n.audio_path]);
}

export async function saveVoiceover(me: Me, videoId: string, audio: Blob, timeline: TimelineEvent[], durationMs: number, title: string, visible: boolean) {
  if (!sb) throw new Error('PROVEN database is not configured.');
  const ext = audio.type.includes('mp4') ? 'm4a' : audio.type.includes('ogg') ? 'ogg' : 'webm';
  const path = `${me.userId}/${videoId}/${Date.now()}.${ext}`;
  const up = await sb.storage.from('proven-voice').upload(path, audio, { contentType: audio.type || 'audio/webm' });
  if (up.error) throw new Error(/bucket/i.test(up.error.message) ? MISSING : up.error.message);
  try {
    await saveNote({ video_id: videoId, kind: 'voiceover', audio_path: path, timeline, duration_ms: Math.round(durationMs), title, visible_to_athlete: visible });
  } catch (e) {
    await sb.storage.from('proven-voice').remove([path]);
    throw e;
  }
}

export async function voiceUrl(path: string): Promise<string | null> {
  if (!sb) return null;
  const { data } = await sb.storage.from('proven-voice').createSignedUrl(path, 3600);
  return data?.signedUrl ?? null;
}

export async function listReports(videoId: string): Promise<SavedReport[]> {
  if (!sb) return [];
  const { data, error } = await sb.from('proven_video_reports').select('id, video_id, report, model, watched_video, created_at, author_profile_id').eq('video_id', videoId).order('created_at', { ascending: false }).limit(10);
  if (error) throw new Error(friendly(error.message));
  return (data ?? []) as SavedReport[];
}

export async function runReport(body: { videoId: string; measurements: Record<string, number>; findings: unknown[]; steps: unknown[]; notes?: string; focus?: string }): Promise<{ report: VideoReport; saved: { id: string } | null }> {
  if (!sb) throw new Error('PROVEN database is not configured.');
  const { data, error } = await sb.functions.invoke('proven-video', { body });
  if (error) {
    let msg = error.message;
    try { const ctx = (error as { context?: Response }).context; if (ctx) msg = (await ctx.json()).error ?? msg; } catch { /* keep */ }
    throw new Error(msg);
  }
  return data as { report: VideoReport; saved: { id: string } | null };
}

/** Cards are shown only when the gate allowed them. Reports made before the gate (no `gate`) show none. */
export const reportCards = (r: VideoReport): AICard[] =>
  (r.gate?.cards_allowed ? r.cards ?? [] : []).map((c, i) => ({ ...c, key: `${c.ref || i}`, kind: 'guide' as const, fault_key: c.fault_key === 'other' ? null : c.fault_key }));

/** Link a clip to an athlete (or unlink). Coaches only, on their own clips. */
export async function assignVideo(v: Video, athleteId: string | null) {
  if (!sb) return;
  const { error } = await sb.from('videos').update({ athlete_id: athleteId }).eq('id', v.id);
  if (error) throw new Error(friendly(error.message));
}

export async function heightFor(athleteId: string | null): Promise<number | null> {
  if (!sb || !athleteId) return null;
  const { data } = await sb.from('proven_athlete_body').select('height_m, height_in').eq('athlete_id', athleteId).maybeSingle();
  return data?.height_m ?? (data?.height_in ? data.height_in * 0.0254 : null);
}

export type { AthleteRow };

/** Coach sets the athlete's height (used to size them in every clip). */
export async function saveHeight(athleteId: string, heightM: number) {
  if (!sb) return;
  const { error } = await sb.from('proven_athlete_body').upsert({ athlete_id: athleteId, height_m: +heightM.toFixed(3), height_in: +(heightM / 0.0254).toFixed(1), updated_at: new Date().toISOString() }, { onConflict: 'athlete_id' });
  if (error) throw new Error(friendly(error.message));
}

/** Why a report shows no training card, in the coach's words (null = cards are shown). */
export function cardGateNote(r: VideoReport): string | null {
  if (!r.gate) return (r.cards?.length ?? 0) > 0 ? 'Training cards from before coach-confirmed findings are hidden. Cards appear once the assessment is reviewed.' : null;
  if (r.gate.cards_allowed && (r.cards?.length ?? 0) > 0) return null;
  const gaps = r.gate.profile_gaps?.length ? ` Profile is missing: ${r.gate.profile_gaps.map((g) => g.replace('_', ' ')).join(', ')}.` : '';
  return `${r.gate.why || 'No training card for this clip.'}${gaps}`;
}
