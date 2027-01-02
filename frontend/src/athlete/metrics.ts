// What the analysis numbers mean, and which way is better, for comparing two clips.

export interface MetricInfo { label: string; unit: string; better: 'higher' | 'lower' | null; order: number }

const FIXED: Record<string, MetricInfo> = {
  speed_ms: { label: 'Speed', unit: 'm/s', better: 'higher', order: 1 },
  hop_best_height_cm: { label: 'Best hop height', unit: 'cm', better: 'higher', order: 2 },
  hop_best_rsi: { label: 'Best RSI', unit: '', better: 'higher', order: 3 },
  hop_avg_contact_ms: { label: 'Avg contact', unit: 'ms', better: 'lower', order: 4 },
  hop_reps: { label: 'Hops', unit: '', better: null, order: 5 },
  cmj_height_cm: { label: 'Vertical', unit: 'cm', better: 'higher', order: 6 },
  drop_height_cm: { label: 'Drop jump height', unit: 'cm', better: 'higher', order: 7 },
  drop_contact_ms: { label: 'Drop jump contact', unit: 'ms', better: 'lower', order: 8 },
  drop_rsi: { label: 'Drop jump RSI', unit: '', better: 'higher', order: 9 },
  step_rate_hz: { label: 'Step rate', unit: '/s', better: 'higher', order: 10 },
  steps: { label: 'Steps', unit: '', better: null, order: 11 },
  max_knee_drive: { label: 'Knee drive', unit: '°', better: 'higher', order: 12 },
  trunk_lean_deg: { label: 'Trunk lean', unit: '°', better: null, order: 13 },
  knee_asym_pct: { label: 'L–R knee difference', unit: '%', better: 'lower', order: 14 },
  contact_ms: { label: 'Ground contact', unit: 'ms', better: 'lower', order: 15 },
  contact_left_ms: { label: 'Contact left', unit: 'ms', better: 'lower', order: 16 },
  contact_right_ms: { label: 'Contact right', unit: 'ms', better: 'lower', order: 17 },
  foot_ahead_pct: { label: 'Foot ahead of hip', unit: '% ht', better: 'lower', order: 18 },
  trunk_sway_deg: { label: 'Trunk sway', unit: '°', better: 'lower', order: 19 },
  rhythm_cv_pct: { label: 'Rhythm variation', unit: '%', better: 'lower', order: 20 },
  step_length_m: { label: 'Step length', unit: 'm', better: null, order: 21 },
  stride_length_m: { label: 'Stride length', unit: 'm', better: null, order: 22 },
  stride_left_m: { label: 'Stride left', unit: 'm', better: null, order: 23 },
  stride_right_m: { label: 'Stride right', unit: 'm', better: null, order: 24 },
  speed_from_steps_ms: { label: 'Speed (step × rate)', unit: 'm/s', better: 'higher', order: 25 },
  reps: { label: 'Reps (camera)', unit: '', better: null, order: 0 },
  duration_s: { label: 'Clip length', unit: 's', better: null, order: 90 },
  tracked_pct: { label: 'Athlete tracked', unit: '%', better: null, order: 91 },
};

export function metricInfo(key: string): MetricInfo | null {
  if (FIXED[key]) return FIXED[key];
  const m = /^(.*)_(min|max|range)$/.exec(key);
  if (m) {
    const joint = m[1].replace(/_/g, ' ');
    const name = joint.charAt(0).toUpperCase() + joint.slice(1);
    // Only ranges are shown: a bigger range of motion in a drill is usually the goal,
    // but it is the coach's call, so no colour.
    if (m[2] !== 'range') return null;
    return { label: `${name} range`, unit: '°', better: null, order: 50 };
  }
  return null;
}

export interface Row { key: string; label: string; unit: string; a: number | null; b: number | null; delta: number | null; tone: 'better' | 'worse' | 'same' | null }

export function compareMeasurements(a: Record<string, number> | null | undefined, b: Record<string, number> | null | undefined): Row[] {
  const keys = new Set([...Object.keys(a ?? {}), ...Object.keys(b ?? {})]);
  const rows: (Row & { order: number })[] = [];
  for (const k of keys) {
    const info = metricInfo(k);
    if (!info) continue;
    const va = typeof a?.[k] === 'number' ? a![k] : null;
    const vb = typeof b?.[k] === 'number' ? b![k] : null;
    const delta = va != null && vb != null ? +(vb - va).toFixed(2) : null;
    let tone: Row['tone'] = null;
    if (delta != null && info.better) {
      const eps = Math.max(Math.abs(va!) * 0.01, 1e-6);
      tone = Math.abs(delta) < eps ? 'same' : (info.better === 'higher') === delta > 0 ? 'better' : 'worse';
    }
    rows.push({ key: k, label: info.label, unit: info.unit, a: va, b: vb, delta, tone, order: info.order });
  }
  return rows.sort((x, y) => x.order - y.order || x.label.localeCompare(y.label)).map(({ order: _o, ...r }) => r);
}

/** Better/worse for assessment metrics (same rules as the Assessment report). */
export { betterOf } from '../proven/benchmarks';
