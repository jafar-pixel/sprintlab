// Measurement error for reassessment. Every station keeps 2–3 valid attempts,
// so typical error comes straight from the real tests: the within-session
// trial-to-trial SD, pooled across athletes and sessions.
//   TE    = sqrt(mean of within-session variances)
//   MDC95 = TE × 1.96 × √2   (smallest change that is real, 95%)
// Saved to proven_metric_reliability; Reassess reads it to tell real change from noise.
// Until a test has enough own retests, the published reference row (measurement_source
// 'published', cited in `note`) supplies the smallest real change.
import { sb } from './cloud';

/** Station measurement → proven_metrics id. */
export const METRIC_ID: Record<string, string> = {
  'start10.gate_total': 'forty_yd',
  'start10.total': 'forty_yd',
  'start10.gate_split0_10': 'ten_yd',
  'fly20.gate_total': 'fly_30m',
  'fly20.total': 'fly_30m',
  'cmj.heightCm': 'cmj_height',
  'broad.distanceM': 'broad_jump',
  'drop12.rsi': 'rsi_drop12',
  'drop12.contactMs': 'gct_drop12',
  'hops.bestRsi': 'rsi_hops',
  'agility5105.totalS': 'pro_agility',
  'accelDecel.stopDistanceM': 'decel_stop_distance',
};

/** Smallest real change for one measurement: an absolute value (own retests, or a published SEM)
 *  or a percent of the score (published CV / SDD). Own retests always win over published references. */
export interface Mdc { abs?: number; pct?: number; source: 'lab' | 'published'; note?: string }

/** Absolute MDC95 for a score of `base` (percent references scale with the athlete's own score). */
export function mdcFor(m: Mdc | undefined, base: number): number | undefined {
  if (!m) return undefined;
  if (m.abs != null) return m.abs;
  if (m.pct != null && Number.isFinite(base)) return (Math.abs(base) * m.pct) / 100;
  return undefined;
}

type RelRow = { metric_id: string; measurement_source: string | null; typical_error: number | null; mdc95: number | null; method: string | null; note: string | null };

/** Pure: pick one MDC per metric — own measurements first, then the published reference. */
export function pickMdc(rows: RelRow[]): Map<string, Mdc> {
  const out = new Map<string, Mdc>();
  for (const r of rows) {
    if (r.mdc95 == null) continue;
    const published = r.measurement_source === 'published';
    const m: Mdc = published
      ? (r.method ?? '').startsWith('published|abs') ? { abs: Number(r.mdc95), source: 'published', note: r.note ?? undefined } : { pct: Number(r.mdc95), source: 'published', note: r.note ?? undefined }
      : { abs: Number(r.mdc95), source: 'lab' };
    const cur = out.get(r.metric_id);
    if (!cur || (cur.source === 'published' && m.source === 'lab')) out.set(r.metric_id, m);
  }
  return out;
}

export interface Reliability { metric_id: string; source: string; te: number; mdc95: number; n_athletes: number; n_pairs: number; unit: string | null }

type MRow = { session_id: string; athlete_id: string; exercise_key: string; metric: string; value: number; unit: string | null; source: string; attempt: { is_valid: boolean | null } | { is_valid: boolean | null }[] | null };

/** Pure: reliability per metric from attempt-level measurements. */
export function computeReliability(rows: MRow[]): Reliability[] {
  const groups = new Map<string, { vals: number[]; athlete: string; key: string; source: string; unit: string | null }>();
  for (const r of rows) {
    const a = Array.isArray(r.attempt) ? r.attempt[0] : r.attempt;
    if (!a || a.is_valid === false) continue; // only attempts, only valid ones
    const key = `${r.exercise_key}.${r.metric}`;
    if (!METRIC_ID[key] || !Number.isFinite(Number(r.value))) continue;
    const g = `${r.session_id}|${key}`;
    const cur = groups.get(g) ?? { vals: [], athlete: r.athlete_id, key, source: r.source, unit: r.unit };
    cur.vals.push(Number(r.value));
    groups.set(g, cur);
  }
  const by = new Map<string, { vars: number[]; athletes: Set<string>; source: string; unit: string | null; df: number }>();
  for (const g of groups.values()) {
    if (g.vals.length < 2) continue;
    const m = g.vals.reduce((s, v) => s + v, 0) / g.vals.length;
    const v = g.vals.reduce((s, x) => s + (x - m) ** 2, 0) / (g.vals.length - 1);
    const id = `${METRIC_ID[g.key]}|${g.source}`;
    const cur = by.get(id) ?? { vars: [], athletes: new Set<string>(), source: g.source, unit: g.unit, df: 0 };
    cur.vars.push(v * (g.vals.length - 1)); // weight by degrees of freedom
    cur.df += g.vals.length - 1;
    cur.athletes.add(g.athlete);
    by.set(id, cur);
  }
  return [...by].map(([k, c]) => {
    const metric_id = k.split('|')[0];
    const te = Math.sqrt(c.vars.reduce((s, x) => s + x, 0) / c.df);
    return { metric_id, source: c.source, te: +te.toFixed(4), mdc95: +(te * 1.96 * Math.SQRT2).toFixed(4), n_athletes: c.athletes.size, n_pairs: c.df, unit: c.unit };
  });
}

/** Recompute from every saved attempt the coach can see, and store it. */
export async function refreshReliability(): Promise<Reliability[]> {
  if (!sb) return [];
  const { data, error } = await sb.from('proven_measurements')
    .select('session_id, athlete_id, exercise_key, metric, value, unit, source, attempt:proven_assessment_attempts!inner(is_valid)')
    .not('attempt_id', 'is', null).limit(10000);
  if (error) throw new Error(error.message);
  const out = computeReliability((data ?? []) as unknown as MRow[]);
  if (out.length) {
    const { error: e2 } = await sb.from('proven_metric_reliability').upsert(out.map((r) => ({
      metric_id: r.metric_id, measurement_source: r.source, typical_error: r.te, mdc95: r.mdc95, n_athletes: r.n_athletes,
      method: 'within-session trial-to-trial SD, pooled (PROVEN Lab attempts)', measured_on: new Date().toISOString().slice(0, 10),
      note: `${r.n_pairs} df${r.unit ? ` · unit ${r.unit}` : ''}`,
    })), { onConflict: 'metric_id,measurement_source' });
    if (e2) throw new Error(e2.message);
  }
  return out;
}

/** MDC95 per station measurement key (`test.metric`), from the stored table. */
export async function loadMdc(): Promise<Record<string, Mdc>> {
  if (!sb) return {};
  const { data } = await sb.from('proven_metric_reliability').select('metric_id, measurement_source, typical_error, mdc95, method, note');
  const byId = pickMdc((data ?? []) as RelRow[]);
  const out: Record<string, Mdc> = {};
  for (const [k, id] of Object.entries(METRIC_ID)) if (byId.has(id)) out[k] = byId.get(id)!;
  return out;
}
