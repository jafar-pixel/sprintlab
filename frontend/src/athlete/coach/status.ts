// What the coach needs to see about each athlete at a glance: rehab limits, clips sent for
// review, plan changes the athlete made this week, and the current program.
import { sb } from '../../proven/cloud';
import type { AthleteRow } from '../api';
import type { Program } from '../training';
import { isOn, NONE } from '../train/adjust';
import type { Restrictions } from '../train/adjust';
import { metaOf } from '../train/program';
import type { Change } from '../train/program';

export interface AthleteStatus { rx: Restrictions; toReview: number; changes: Change[]; program: Program | null }
export type Chip = { label: string; tone: 'red' | 'yellow' | 'blue' | 'green' | 'grey' };

const WEEK = 7 * 86_400_000;

export async function loadStatuses(athletes: AthleteRow[], coachProfileId: string): Promise<Record<string, AthleteStatus>> {
  const out: Record<string, AthleteStatus> = {};
  for (const a of athletes) out[a.id] = { rx: NONE, toReview: 0, changes: [], program: null };
  if (!sb || !athletes.length) return out;
  const ids = athletes.map((a) => a.id);
  const today = new Date().toISOString().slice(0, 10);
  const [rx, vids, progs] = await Promise.all([
    sb.from('proven_journey_events').select('athlete_id, data, created_at').in('athlete_id', ids).eq('kind', 'coach_decision').eq('data->>type', 'restriction').order('created_at', { ascending: false }).limit(500),
    sb.from('videos').select('athlete_id').in('athlete_id', ids).eq('shared_with_coach_id', coachProfileId).is('coach_feedback', null).limit(1000),
    sb.from('proven_programs').select('id, athlete_id, start_date, weeks, status, focus, plan, created_at').in('athlete_id', ids).eq('status', 'active').order('created_at', { ascending: false }).limit(500),
  ]);
  const seen = new Set<string>();
  for (const r of (rx.data ?? []) as { athlete_id: string; data: { restrictions?: Restrictions } }[]) {
    if (seen.has(r.athlete_id)) continue; seen.add(r.athlete_id);
    const x = r.data?.restrictions;
    if (x && !(x.until && x.until < today)) out[r.athlete_id].rx = { ...NONE, ...x };
  }
  for (const v of (vids.data ?? []) as { athlete_id: string }[]) if (out[v.athlete_id]) out[v.athlete_id].toReview++;
  const got = new Set<string>();
  for (const p of (progs.data ?? []) as Program[]) {
    if (got.has(p.athlete_id)) continue; got.add(p.athlete_id);
    out[p.athlete_id].program = p;
    out[p.athlete_id].changes = (metaOf(p).changes ?? []).filter((c) => c.by === 'athlete' && Date.now() - new Date(c.at).getTime() < WEEK);
  }
  return out;
}

/** The one chip a roster row shows, most urgent first. */
export function chipOf(s: AthleteStatus | undefined): Chip {
  if (!s) return { label: '', tone: 'grey' };
  if (isOn(s.rx)) return { label: 'Rehab', tone: 'red' };
  if (s.toReview) return { label: `${s.toReview} clip${s.toReview > 1 ? 's' : ''} to review`, tone: 'yellow' };
  if (s.changes.length) return { label: 'Changed plan', tone: 'blue' };
  if (s.program) return { label: metaOf(s.program).published === false ? 'Draft plan' : 'On plan', tone: metaOf(s.program).published === false ? 'grey' : 'green' };
  return { label: 'No plan', tone: 'grey' };
}
export const TONE: Record<Chip['tone'], string> = { red: '#ff4d6d', yellow: '#FFC233', blue: '#2D7BFF', green: '#3DDC97', grey: '#8ea3cf' };
