// A plan block's dose as editable fields and back: "2×6–10 reps each side · rest 90 s".
export interface DoseFields { sets: string; work: string; unit: string; rest: string }
export const UNITS = ['reps', 'reps each side', 's', 's each side', 'min', 'm', 'contacts', 'contacts each side'] as const;

export function parseDose(dose: string | undefined): DoseFields {
  const d = (dose ?? '').trim();
  const m = /^(\d+)\s*[×x]\s*([\d.]+(?:\s*[–-]\s*[\d.]+)?)\s*([^·]*?)\s*(?:·\s*rest\s*(.+))?$/i.exec(d);
  if (!m) return { sets: '', work: d, unit: '', rest: '' };
  const restRaw = (m[4] ?? '').trim();
  const r = /^([\d.]+)\s*(min|s)?/i.exec(restRaw);
  const rest = r ? String(Math.round(Number(r[1]) * (/min/i.test(r[2] ?? '') ? 60 : 1))) : '';
  return { sets: m[1], work: m[2].replace(/\s*-\s*/, '–').replace(/\s+/g, ''), unit: m[3].trim(), rest };
}

export function formatDose(f: DoseFields): string {
  const sets = f.sets.trim(), work = f.work.trim().replace('-', '–');
  if (!sets) return [work, f.unit].filter(Boolean).join(' ');
  const r = Number(f.rest);
  const rest = r > 0 ? ` · rest ${r >= 60 && r % 60 === 0 ? `${r / 60} min` : `${r} s`}` : '';
  return `${sets}×${work}${f.unit ? ` ${f.unit}` : ''}${rest}`;
}

/** Working sets in a dose (for the week's strength count). */
export const setsOf = (dose: string | undefined) => Number(/^\s*(\d+)\s*[×x]/.exec(dose ?? '')?.[1] ?? 0);
/** Minutes in a timed dose ("1×20 min" → 20). */
export function minutesOf(dose: string | undefined): number {
  const m = /^\s*(\d+)\s*[×x]\s*([\d.]+)(?:\s*[–-]\s*[\d.]+)?\s*min\b/i.exec(dose ?? '');
  return m ? Number(m[1]) * Number(m[2]) : 0;
}
