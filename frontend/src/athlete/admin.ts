// Coach clean-up: athlete profiles (add, edit, archive, delete, merge duplicates)
// and videos (move between athletes and libraries, delete). Coaches have full access.

import { sb } from '../proven/cloud';
import type { AthleteRow, Me, Video } from './api';

const NEEDS_SQL = 'Coach full access is not switched on yet. Run supabase/2026-12-03f_proven_staff_access.sql once.';
const friendly = (m: string) =>
  /row-level|permission|proven_merge_athletes|Only coaches/i.test(m) ? NEEDS_SQL
    : /consent/i.test(m) ? 'This athlete is a minor without video consent on file, so the clip can’t go to Development Cloud.' : m;

export interface AthleteInput {
  first_name: string; last_name: string; sport?: string | null; position?: string | null; school?: string | null;
  level?: string | null; date_of_birth?: string | null; guardian_name?: string | null; guardian_contact?: string | null;
}

const clean = (a: AthleteInput) => Object.fromEntries(Object.entries(a).map(([k, v]) => [k, typeof v === 'string' ? v.trim() || null : v ?? null]));

export async function createAthlete(me: Me, a: AthleteInput, heightIn?: number | null): Promise<AthleteRow> {
  if (!sb) throw new Error('PROVEN database is not configured.');
  const { data, error } = await sb.from('athletes').insert({ ...clean(a), first_name: a.first_name.trim(), last_name: a.last_name.trim(), coach_id: me.profileId, status: 'active' })
    .select('id, first_name, last_name, coach_id, sport, position, status, profile_id, date_of_birth, school, level, guardian_name, guardian_contact').single();
  if (error) throw new Error(friendly(error.message));
  if (heightIn) await setHeight(data.id, heightIn);
  return data as AthleteRow;
}

export async function updateAthlete(id: string, a: AthleteInput, heightIn?: number | null) {
  if (!sb) return;
  const { error } = await sb.from('athletes').update({ ...clean(a), first_name: a.first_name.trim(), last_name: a.last_name.trim() }).eq('id', id);
  if (error) throw new Error(friendly(error.message));
  if (heightIn) await setHeight(id, heightIn);
}

export async function getHeightIn(id: string): Promise<number | null> {
  if (!sb) return null;
  const { data } = await sb.from('proven_athlete_body').select('height_in, height_m').eq('athlete_id', id).maybeSingle();
  return data?.height_in ?? (data?.height_m ? Math.round((data.height_m / 0.0254) * 10) / 10 : null);
}

async function setHeight(id: string, heightIn: number) {
  if (!sb) return;
  const { error } = await sb.from('proven_athlete_body').upsert({ athlete_id: id, height_in: heightIn, height_m: +(heightIn * 0.0254).toFixed(3) }, { onConflict: 'athlete_id' });
  if (error) throw new Error(`Saved the profile, but not the height: ${friendly(error.message)}`);
}

export async function setAthleteStatus(id: string, status: 'active' | 'archived') {
  if (!sb) return;
  const { error } = await sb.from('athletes').update({ status }).eq('id', id);
  if (error) throw new Error(friendly(error.message));
}

/** Permanently delete a profile AND everything linked to it (the database cascades). */
export async function deleteAthlete(id: string) {
  if (!sb) return;
  const { data: vids } = await sb.from('videos').select('storage_path').eq('athlete_id', id);
  const { error } = await sb.from('athletes').delete().eq('id', id);
  if (error) throw new Error(friendly(error.message));
  const paths = (vids ?? []).map((v) => v.storage_path as string).filter((p) => p && !/^https?:/i.test(p));
  if (paths.length) await sb.storage.from('videos').remove(paths);
}

export async function athleteCounts(id: string): Promise<{ videos: number; assessments: number; workouts: number }> {
  if (!sb) return { videos: 0, assessments: 0, workouts: 0 };
  const c = (t: string) => sb!.from(t).select('id', { count: 'exact', head: true }).eq('athlete_id', id).then((r) => r.count ?? 0);
  const [videos, assessments, workouts] = await Promise.all([c('videos'), c('proven_assessment_sessions'), c('proven_workout_logs')]);
  return { videos, assessments, workouts };
}

/** Move everything from the duplicate into the profile to keep, then remove the duplicate. */
export async function mergeAthletes(keepId: string, dupId: string): Promise<Record<string, number | string>> {
  if (!sb) return {};
  const { data, error } = await sb.rpc('proven_merge_athletes', { keep_id: keepId, dup_id: dupId });
  if (error) throw new Error(friendly(error.message));
  return (data ?? {}) as Record<string, number | string>;
}

/** Same name (case/space-insensitive) = probable duplicate. */
export function duplicateGroups(list: AthleteRow[]): AthleteRow[][] {
  const by = new Map<string, AthleteRow[]>();
  for (const a of list) {
    const k = `${a.first_name} ${a.last_name}`.toLowerCase().replace(/\s+/g, ' ').trim();
    by.set(k, [...(by.get(k) ?? []), a]);
  }
  return [...by.values()].filter((g) => g.length > 1);
}

// ── videos ─────────────────────────────────────────────────────────────────
export type VideoMove = { athlete_id?: string | null; library?: 'private' | 'public'; coach_id?: string | null; shared_with_coach_id?: string | null };

export async function moveVideos(ids: string[], patch: VideoMove) {
  if (!sb || !ids.length) return;
  const { error } = await sb.from('videos').update(patch).in('id', ids);
  if (error) throw new Error(friendly(error.message));
}

export async function deleteVideos(vs: Video[]) {
  if (!sb || !vs.length) return;
  const { error } = await sb.from('videos').delete().in('id', vs.map((v) => v.id));
  if (error) throw new Error(friendly(error.message));
  const paths = vs.map((v) => v.storage_path).filter((p) => p && !/^https?:/i.test(p));
  if (paths.length) await sb.storage.from('videos').remove(paths);
}
