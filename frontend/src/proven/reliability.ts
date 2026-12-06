// Measurement error for reassessment. Every station keeps 2–3 valid attempts,
// so typical error comes straight from the real tests: the within-session
// trial-to-trial SD, pooled across athletes and sessions.
//   TE    = sqrt(mean of within-session variances)
//   MDC95 = TE × 1.96 × √2   (smallest change that is real, 95%)
// Saved to proven_metric_reliability; Reassess reads it to tell real change from noise.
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
  'accelDecel.stopDistanceM': 'decel_stop',
};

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
export async function loadMdc(): Promise<Record<string, number>> {
  if (!sb) return {};
  const { data } = await sb.from('proven_metric_reliability').select('metric_id, mdc95');
  const byId = new Map((data ?? []).filter((r) => r.mdc95 != null).map((r) => [r.metric_id as string, Number(r.mdc95)]));
  const out: Record<string, number> = {};
  for (const [k, id] of Object.entries(METRIC_ID)) if (byId.has(id)) out[k] = byId.get(id)!;
  return out;
}
