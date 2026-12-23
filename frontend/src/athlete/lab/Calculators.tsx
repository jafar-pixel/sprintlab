// Calculators: the PROVEN formulas in the database (proven_formulas → proven_* functions).
// The ones tied to the athlete's limiters come first. Body mass fills in from the profile.
import { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Plus, Trash2 } from 'lucide-react';
import { sb } from '../../proven/cloud';
import type { AthleteContext } from '../../proven/context';
import type { AthleteRow } from '../api';
import type { Limiter } from './labData';

const LBL = 'font-label text-[10px] tracking-[.08em] text-[#8ea3cf] uppercase';
const INPUT = 'h-11 w-full rounded-xl border border-[#2D7BFF]/50 bg-[#071027] px-3 text-[15px] text-white';

// Words each limiter goes by in the formulas' "limiters" lists.
const LIMITER_WORDS: Record<string, string[]> = {
  overstride: ['overstriding'], long_contact: ['long ground contact', 'reactive strength'], popping_up: ['popping up', 'acceleration', 'horizontal force'],
  rhythm_break: ['rhythm'], low_knee_drive: ['low knee drive'], left_right: [], trunk_control: [], backside_recovery: [], arm_swing: [],
};

type Field = { k: string; label: string; type?: 'number' | 'list' | 'select'; options?: [string, string][]; def?: string; hint?: string };
type Rows = { k: string; label: string; cols: { k: string; label: string }[] };
interface Calc { key: string; title: string; lim: string[]; fn: string; fields: Field[]; rows?: Rows; args: (v: Record<string, string>, rows: Record<string, string>[]) => Record<string, unknown> }

const n = (s: string | undefined) => (s == null || s.trim() === '' ? null : Number(s));
const CALCS: Calc[] = [
  { key: 'max_velocity', title: 'Maximal velocity from a flying sprint', lim: ['max velocity', 'speed maintenance'], fn: 'proven_max_velocity', fields: [{ k: 'd', label: 'Flying distance (m)', type: 'select', options: [['10', '10 m'], ['20', '20 m'], ['30', '30 m']], def: '30' }, { k: 't', label: 'Fly time (s)' }],
    args: (v) => ({ fly_distance_m: n(v.d), fly_time_s: n(v.t) }) },
  { key: 'sprint_dropoff', title: 'Sprint drop-off — stop rule for quality reps', lim: ['speed endurance', 'conditioning'], fn: 'proven_sprint_dropoff', fields: [{ k: 'd', label: 'Sprint distance (m)' }, { k: 'reps', label: 'Rep times (s), in order', type: 'list', hint: 'e.g. 4.02, 4.05, 4.11' }, { k: 'goal', label: 'Drop-off goal %', def: '3' }],
    args: (v) => ({ distance_m: n(v.d), rep_times_s: (v.reps ?? '').split(/[,\s]+/).filter(Boolean).map(Number), goal_pct: n(v.goal) ?? 3 }) },
  { key: 'drop_jump_height', title: 'Optimal drop jump height (RSI peak)', lim: ['long ground contact', 'reactive strength'], fn: 'proven_drop_jump_optimal', fields: [], rows: { k: 'trials', label: 'Drop jumps by box height', cols: [{ k: 'h', label: 'Box (cm)' }, { k: 'c', label: 'Contact (ms)' }, { k: 'f', label: 'Flight (ms)' }] },
    args: (_v, rows) => ({ trials: rows.filter((r) => n(r.h) && n(r.c) && n(r.f)).map((r) => ({ height_cm: n(r.h), contact_s: n(r.c)! / 1000, flight_s: n(r.f)! / 1000 })) }) },
  { key: 'resisted_load', title: 'Resisted sprint load (sled or T-APEX cable)', lim: ['acceleration', 'popping up', 'horizontal force'], fn: 'proven_resisted_load', fields: [
    { k: 'bm', label: 'Body mass (kg)' }, { k: 'v0', label: 'Unloaded top speed V0 (m/s)', hint: 'from Max velocity' },
    { k: 'vdec', label: 'Speed loss goal (%)', type: 'select', options: [['10', '10% · sprint mechanics and speed'], ['15', '15% · speed-strength'], ['25', '25% · acceleration development'], ['50', '50% · horizontal power'], ['65', '65% · heavy horizontal force']], def: '10' },
    { k: 'eq', label: 'Equipment', type: 'select', options: [['sled', 'Sled'], ['cable', 'Cable (T-APEX)']], def: 'sled' }, { k: 'mu', label: 'Surface friction μ (sled)', hint: 'measured for the venue' }],
    rows: { k: 'trials', label: 'Loaded trials', cols: [{ k: 'load', label: 'Load (kg)' }, { k: 'v', label: 'Speed (m/s)' }] },
    args: (v, rows) => ({ body_mass_kg: n(v.bm), v0: n(v.v0), target_vdec: n(v.vdec), equipment: v.eq || 'sled', mu_k: n(v.mu), trials: rows.filter((r) => n(r.load) != null && n(r.v)).map((r) => ({ load: n(r.load), v: n(r.v) })) }) },
  { key: 'sled_effective_load', title: 'Effective resistance of a friction sled', lim: ['acceleration', 'popping up'], fn: 'proven_sled_effective_load', fields: [{ k: 'm', label: 'Sled + plates (kg)' }, { k: 'mu', label: 'Surface friction μ' }, { k: 'bm', label: 'Body mass (kg)' }],
    args: (v) => ({ sled_mass_kg: n(v.m), mu_k: n(v.mu), body_mass_kg: n(v.bm) }) },
  { key: 'step_metrics', title: 'Step length and step frequency for a split', lim: ['overstriding', 'low knee drive', 'acceleration', 'rhythm'], fn: 'proven_step_metrics', fields: [{ k: 'd', label: 'Split distance' }, { k: 'u', label: 'Unit', type: 'select', options: [['m', 'metres'], ['yd', 'yards']], def: 'm' }, { k: 't', label: 'Split time (s)' }, { k: 's', label: 'Steps' }],
    args: (v) => ({ distance: n(v.d), time_s: n(v.t), steps: n(v.s), unit: v.u || 'm' }) },
  { key: 'sprint_speed', title: 'Average sprint speed', lim: [], fn: 'proven_sprint_speed', fields: [{ k: 'd', label: 'Distance' }, { k: 'u', label: 'Unit', type: 'select', options: [['m', 'metres'], ['yd', 'yards']], def: 'm' }, { k: 't', label: 'Time (s)' }],
    args: (v) => ({ distance: n(v.d), time_s: n(v.t), unit: v.u || 'm' }) },
  { key: 'sprint_predict', title: 'Short sprint predictor (Dick control ranges)', lim: ['acceleration', 'max velocity', 'speed endurance'], fn: 'proven_sprint_predict', fields: [{ k: 'in', label: 'Timed sprint', type: 'select', options: [['30m_blocks', '30 m blocks'], ['30m_fly', '30 m fly'], ['60m_blocks', '60 m blocks'], ['100m', '100 m'], ['200m', '200 m'], ['150m', '150 m'], ['250m', '250 m']], def: '30m_blocks' }, { k: 't', label: 'Time (s)' }, { k: 'tm', label: 'Timing', type: 'select', options: [['hand', 'Hand'], ['electronic', 'Electronic']], def: 'electronic' }],
    args: (v) => ({ input: v.in || '30m_blocks', time_s: n(v.t), timing: v.tm || 'electronic' }) },
  { key: 'bounding_targets', title: 'Jump and bounding controls for a 100 m target', lim: ['power', 'reactive strength', 'acceleration'], fn: 'proven_bounding_targets', fields: [{ k: 't', label: '100 m target (s)' }], args: (v) => ({ target_100m_s: n(v.t) }) },
  { key: 'first8_cones', title: 'First 8 steps out of the blocks — cone spacing', lim: ['popping up', 'overstriding', 'acceleration', 'rhythm'], fn: 'proven_first8_cones', fields: [{ k: 't', label: 'First 8 steps total (m)', hint: 'blank = the model default' }, { k: 'o', label: 'Tape zero offset (m)', def: '0' }],
    args: (v) => ({ target_total_m: n(v.t), origin_m: n(v.o) ?? 0 }) },
];

interface FormulaRow { key: string; name: string; outputs: unknown }
// The database row wins; the calculator's own list is the fallback.
const limitersOfFormula = (f: FormulaRow | undefined, c: Calc): string[] => {
  const o = Array.isArray(f?.outputs) ? (f!.outputs as Record<string, unknown>[]) : [];
  const fromDb = o.flatMap((x) => (Array.isArray(x.limiters) ? (x.limiters as string[]) : []));
  return fromDb.length ? fromDb : c.lim;
};

export function Calculators({ ctx, limiters }: { athlete: AthleteRow; ctx: AthleteContext | null; limiters: Limiter[] }) {
  const [rows, setRows] = useState<FormulaRow[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => { void sb?.from('proven_formulas').select('key, name, outputs').then(({ data }) => setRows((data ?? []) as FormulaRow[])); }, []);
  const byKey = useMemo(() => new Map(rows.map((r) => [r.key, r])), [rows]);
  const tagFor = (c: Calc) => {
    const words = limitersOfFormula(byKey.get(c.key), c);
    return limiters.find((l) => (LIMITER_WORDS[l.fault] ?? []).some((w) => words.includes(w)))?.name ?? null;
  };
  const mine = CALCS.filter((c) => tagFor(c)), more = CALCS.filter((c) => !tagFor(c));
  const calc = CALCS.find((c) => c.key === open);
  if (calc) return <CalcForm c={calc} title={byKey.get(calc.key)?.name ?? calc.title} bodyMass={ctx?.body?.body_mass_kg ?? null} onBack={() => setOpen(null)} />;

  const item = (c: Calc) => {
    const tag = tagFor(c), words = limitersOfFormula(byKey.get(c.key), c);
    return (
      <button key={c.key} type="button" onClick={() => setOpen(c.key)}
        className={`flex items-center gap-3 rounded-[14px] border px-3 py-3 text-left ${tag ? 'border-[#FF4D00]/70 bg-[#FF4D00]/[.06]' : 'border-[#2D7BFF]/35 bg-[#0a1534]'}`}>
        <span className="flex-1 min-w-0">
          <span className="flex items-center gap-2"><span className="font-bold text-white text-[15px]">{byKey.get(c.key)?.name ?? c.title}</span>{tag && <span className="rounded-full border border-[#FF4D00] px-2 text-[11px] font-semibold text-[#ffd0b8]">{tag}</span>}</span>
          {words.length > 0 && <span className="block text-[12px] text-[#8ea3cf]">{words.join(' · ')}</span>}
        </span>
        <ChevronRight className="w-4 h-4 text-[#4D8DFF]" />
      </button>
    );
  };
  return (
    <div className="max-w-[720px] flex flex-col gap-2">
      <div className="font-metric text-[22px] font-bold text-white">Calculators</div>
      {mine.length > 0 && <><div className={`${LBL} !text-[#FF7A1F]`}>For your limiters</div>{mine.map(item)}<div className={`${LBL} mt-2`}>More</div></>}
      {more.map(item)}
    </div>
  );
}

function CalcForm({ c, title, bodyMass, onBack }: { c: Calc; title: string; bodyMass: number | null; onBack: () => void }) {
  const init: Record<string, string> = {};
  for (const f of c.fields) init[f.k] = f.def ?? (f.k === 'bm' && bodyMass ? String(bodyMass) : '');
  const [v, setV] = useState(init);
  const [rows, setRows] = useState<Record<string, string>[]>(c.rows ? [{}, {}] : []);
  const [out, setOut] = useState<unknown>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const run = async () => {
    if (!sb) return;
    setBusy(true); setErr(null);
    const { data, error } = await sb.rpc(c.fn, c.args(v, rows));
    setBusy(false);
    if (error) { setErr(error.message); return; }
    const o = data as Record<string, unknown> | null;
    if (o && typeof o === 'object' && 'error' in o) { setErr(String(o.error)); setOut(null); return; }
    setOut(data);
  };
  return (
    <div className="max-w-[720px] flex flex-col gap-3">
      <button type="button" onClick={onBack} className="self-start flex items-center gap-1 text-[13px] text-[#4D8DFF]"><ChevronLeft className="w-4 h-4" />All calculators</button>
      <div className="font-metric text-[20px] font-bold text-white">{title}</div>
      <div className="grid grid-cols-2 gap-2 items-end">
        {c.fields.map((f) => (
          <label key={f.k} className={`flex flex-col gap-1 ${f.type === 'list' || (f.options && f.options[0][1].length > 12) ? 'col-span-2' : ''}`}>
            <span className={LBL}>{f.label}</span>
            {f.type === 'select'
              ? <select className={INPUT} value={v[f.k]} onChange={(e) => setV({ ...v, [f.k]: e.target.value })}>{f.options!.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
              : <input className={INPUT} inputMode={f.type === 'list' ? 'text' : 'decimal'} value={v[f.k]} placeholder={f.hint ?? ''} onChange={(e) => setV({ ...v, [f.k]: e.target.value })} />}
          </label>
        ))}
      </div>
      {c.rows && (
        <div className="flex flex-col gap-1.5">
          <span className={LBL}>{c.rows.label}</span>
          {rows.map((r, i) => (
            <div key={i} className="flex gap-1.5 items-center">
              {c.rows!.cols.map((col) => <input key={col.k} className={INPUT} inputMode="decimal" placeholder={col.label} aria-label={col.label} value={r[col.k] ?? ''} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, [col.k]: e.target.value } : x)))} />)}
              <button type="button" aria-label="Remove row" onClick={() => setRows(rows.filter((_, j) => j !== i))} className="shrink-0 w-10 h-11 grid place-items-center text-[#8ea3cf]"><Trash2 className="w-4 h-4" /></button>
            </div>
          ))}
          <button type="button" onClick={() => setRows([...rows, {}])} className="self-start flex items-center gap-1 text-[13px] text-[#4D8DFF]"><Plus className="w-4 h-4" />Add a row</button>
        </div>
      )}
      <button type="button" disabled={busy} onClick={() => void run()} className="h-12 rounded-[14px] bg-[#2D7BFF] font-bold text-white shadow-[0_0_18px_rgba(45,123,255,.55)] disabled:opacity-60">{busy ? 'Calculating…' : 'Calculate'}</button>
      {err && <div className="text-sm text-orange-400">{err}</div>}
      {out != null && <Result value={out} />}
    </div>
  );
}

const WORD: Record<string, string> = {
  vmax_ms: 'Top speed (m/s)', vmax_kmh: 'Top speed (km/h)', vmax_mph: 'Top speed (mph)', optimal_height_cm: 'Best box height (cm)', rsi_by_height: 'RSI by box height',
  stop_at_rep: 'Stop at rep', reps_in_zone: 'Reps in zone', total_distance_m: 'Total distance (m)', best_s: 'Best (s)', reference_s: 'Reference (s)',
  effective_load_kg: 'Effective load (kg)', friction_force_n: 'Friction force (N)', pct_body_mass: '% body mass', load_kgf: 'Load (kgf)', target_velocity_ms: 'Target speed (m/s)',
  resistance_force_n: 'Resistance force (N)', resistance_power_w: 'Resistance power (W)', relative_load_pct: 'Relative load (%)', relative_power_w_per_kg: 'Relative power (W/kg)',
  sled_plates_kg: 'Sled plates (kg)', zone: 'Zone', step_length_m: 'Step length (m)', step_frequency_hz: 'Step frequency (Hz)', stride_length_m: 'Stride length (m)',
  cadence_spm: 'Cadence (steps/min)', avg_velocity_ms: 'Average speed (m/s)', speed_ms: 'Speed (m/s)', speed_kmh: 'Speed (km/h)', speed_mph: 'Speed (mph)', warning: 'Note', source: 'Source', predicted: 'Predicted',
};
const label = (k: string) => WORD[k] ?? k.replace(/_/g, ' ');

function Result({ value }: { value: unknown }) {
  if (value == null || typeof value !== 'object') return <div className="font-metric text-[24px] font-bold text-white">{String(value)}</div>;
  const o = value as Record<string, unknown>;
  const flat = Object.entries(o).filter(([, x]) => x != null && typeof x !== 'object');
  const nested = Object.entries(o).filter(([, x]) => x != null && typeof x === 'object');
  return (
    <div className="flex flex-col gap-2">
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
        {flat.map(([k, x]) => (
          <div key={k} className={`rounded-xl border border-[#2D7BFF]/35 bg-[#0a1534] px-3 py-2 ${typeof x === 'string' && x.length > 18 ? 'col-span-2 sm:col-span-3' : ''}`}>
            <div className={LBL}>{label(k)}</div><div className={typeof x === 'number' ? 'font-metric text-[20px] font-bold text-white' : 'text-[13px] text-[#c9d6e8]'}>{String(x)}</div>
          </div>
        ))}
      </div>
      {nested.map(([k, x]) => (
        <div key={k} className="flex flex-col gap-1">
          <div className={LBL}>{label(k)}</div>
          {Array.isArray(x) && x.length && typeof x[0] === 'object' ? (
            <div className="overflow-x-auto rounded-xl border border-[#2D7BFF]/30">
              <table className="w-full text-[12.5px]">
                <thead className="bg-[#0a1534] text-[#8ea3cf]"><tr>{Object.keys(x[0] as object).map((c) => <th key={c} className="px-2 py-1.5 text-left font-medium">{label(c)}</th>)}</tr></thead>
                <tbody>{(x as Record<string, unknown>[]).map((r, i) => <tr key={i} className="border-t border-[#2D7BFF]/15">{Object.keys(x[0] as object).map((c) => <td key={c} className="px-2 py-1.5 tabular-nums">{String(r[c] ?? '–')}</td>)}</tr>)}</tbody>
              </table>
            </div>
          ) : <Result value={x} />}
        </div>
      ))}
    </div>
  );
}
