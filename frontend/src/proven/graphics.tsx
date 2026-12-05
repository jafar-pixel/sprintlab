// PROVEN report graphics: family chips, stat tiles, split speed curve,
// rep bars. Plain SVG/CSS so they print and export with the page.
import { ArrowUpFromLine, Shuffle, Zap, PersonStanding } from 'lucide-react';
import type { FlowReport, Metric } from './analysis';
import { FAMILY } from './battery';
import type { Family } from './battery';

export function FamilyIcon({ family, className = 'w-3.5 h-3.5' }: { family: Family; className?: string }) {
  const I = family === 'body' ? PersonStanding : family === 'jump' ? ArrowUpFromLine : family === 'cod' ? Shuffle : Zap;
  return <I className={className} style={{ color: FAMILY[family].color }} />;
}

export function FamilyChip({ family }: { family: Family }) {
  const f = FAMILY[family];
  return (
    <span
      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-sm font-label text-[8px] uppercase tracking-[0.16em]"
      style={{ color: f.color, background: `${f.color}1f`, boxShadow: `inset 0 0 0 1px ${f.color}55` }}
    >
      <FamilyIcon family={family} className="w-3 h-3" /> {f.name}
    </span>
  );
}

/** The headline numbers, big. */
export function StatTiles({ metrics, family, max = 3 }: { metrics: Metric[]; family: Family; max?: number }) {
  const top = metrics.slice(0, max);
  if (!top.length) return null;
  const c = FAMILY[family].color;
  return (
    <div className={`grid gap-1.5 ${top.length === 1 ? 'grid-cols-1' : top.length === 2 ? 'grid-cols-2' : 'grid-cols-3'}`}>
      {top.map((m) => (
        <div
          key={m.label}
          className="relative overflow-hidden rounded-sm border px-2 py-1.5"
          style={{ borderColor: `${c}55`, background: `linear-gradient(160deg, ${c}26, transparent 70%)` }}
        >
          <div className="font-label text-[7.5px] uppercase tracking-[0.14em] text-zinc-400 leading-tight min-h-[18px]">{m.label}</div>
          <div className="font-metric text-[15px] leading-tight mt-0.5 tabular-nums" style={{ color: c }}>{m.value}</div>
          <div className="absolute right-0 top-0 h-full w-0.5" style={{ background: c }} />
        </div>
      ))}
    </div>
  );
}

type SplitRow = NonNullable<FlowReport['splits']>[number];

/** Speed per split as a curve, with times under each segment. */
export function SplitsChart({ splits }: { splits: SplitRow[] }) {
  if (!splits.length) return null;
  const W = 340;
  const H = 96;
  const padX = 18;
  const top = 14;
  const bottom = 26;
  const vMax = Math.max(...splits.map((s) => s.speed)) * 1.08;
  const vMin = Math.min(...splits.map((s) => s.speed)) * 0.8;
  const segW = (W - padX * 2) / splits.length;
  const y = (v: number) => top + (1 - (v - vMin) / (vMax - vMin || 1)) * (H - top - bottom);
  const pts = splits.map((s, i) => [padX + segW * (i + 0.5), y(s.speed)] as const);
  const path = pts.map(([x, yy], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${yy.toFixed(1)}`).join(' ');
  const area = `${path} L${pts[pts.length - 1][0]},${H - bottom} L${pts[0][0]},${H - bottom} Z`;
  const best = splits.reduce((b, s) => (s.speed > b.speed ? s : b), splits[0]);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Speed per split">
      <defs>
        <linearGradient id="pv-area" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#00E5FF" stopOpacity="0.35" />
          <stop offset="1" stopColor="#2D7BFF" stopOpacity="0" />
        </linearGradient>
        <linearGradient id="pv-line" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#2D7BFF" />
          <stop offset="1" stopColor="#00E5FF" />
        </linearGradient>
      </defs>
      {splits.map((s, i) => (
        <g key={s.from}>
          <rect x={padX + segW * i + 1} y={top - 6} width={segW - 2} height={H - top - bottom + 6} fill={i % 2 ? '#ffffff05' : '#ffffff0a'} />
          <text x={padX + segW * (i + 0.5)} y={H - 14} textAnchor="middle" fontSize="8.5" fill="#a1a1aa" fontFamily="Michroma">
            {s.from}–{s.to}
          </text>
          <text x={padX + segW * (i + 0.5)} y={H - 3} textAnchor="middle" fontSize="9" fill="#00E5FF" fontFamily="'Orbitron Variable'">
            {s.s.toFixed(2)}s
          </text>
        </g>
      ))}
      <path d={area} fill="url(#pv-area)" />
      <path d={path} fill="none" stroke="url(#pv-line)" strokeWidth="2.5" strokeLinejoin="round" />
      {pts.map(([x, yy], i) => (
        <g key={i}>
          <circle cx={x} cy={yy} r={splits[i] === best ? 4 : 2.8} fill={splits[i] === best ? '#FF7A00' : '#00E5FF'} stroke="#000" strokeWidth="1" />
          <text x={x} y={yy - 7} textAnchor="middle" fontSize="8.5" fill={splits[i] === best ? '#FF7A00' : '#e4e4e7'} fontFamily="'Orbitron Variable'">
            {splits[i].speed.toFixed(1)}
          </text>
        </g>
      ))}
      <text x={W - 2} y={9} textAnchor="end" fontSize="7.5" fill="#71717a" fontFamily="Michroma">M/S</text>
    </svg>
  );
}

export function SplitsTable({ splits }: { splits: SplitRow[] }) {
  return (
    <table className="w-full text-[11px]">
      <thead>
        <tr className="text-zinc-600 text-left">
          <th className="font-normal">Split</th>
          <th className="font-normal text-right">Time</th><th className="font-normal text-right">m/s</th>
          <th className="font-normal text-right">Steps</th><th className="font-normal text-right">Hz</th><th className="font-normal text-right">Contact</th>
        </tr>
      </thead>
      <tbody className="font-metric text-[10px] tabular-nums text-zinc-300">
        {splits.map((s) => (
          <tr key={s.from} className="border-t border-zinc-900">
            <td className="py-0.5 font-sans text-zinc-400">{s.from}–{s.to} {s.unit}</td>
            <td className="text-right text-proven-cyan">{s.s.toFixed(2)}</td>
            <td className="text-right">{s.speed.toFixed(2)}</td>
            <td className="text-right">{s.steps ?? '—'}</td>
            <td className="text-right">{s.freq != null ? s.freq.toFixed(2) : '—'}</td>
            <td className="text-right">{s.contactMs != null ? `${s.contactMs.toFixed(0)}` : '—'}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Jump reps as bars: height = jump height, colour = RSI. */
export function RepBars({ reps }: { reps: NonNullable<FlowReport['reps']> }) {
  if (reps.length < 2) return null;
  const hMax = Math.max(...reps.map((r) => r.heightCm), 1);
  const rsiMax = Math.max(...reps.map((r) => r.rsi ?? 0), 0.01);
  return (
    <div className="flex items-end gap-1 h-16 px-0.5">
      {reps.map((r) => {
        const k = r.rsi != null ? r.rsi / rsiMax : 0.35;
        return (
          <div key={r.n} className="flex-1 flex flex-col items-center gap-0.5 h-full justify-end" title={`Rep ${r.n}: ${r.heightCm.toFixed(1)} cm${r.rsi != null ? `, RSI ${r.rsi.toFixed(2)}` : ''}`}>
            <span className="font-metric text-[7.5px] text-zinc-400">{r.rsi != null ? r.rsi.toFixed(1) : ''}</span>
            <div
              className="w-full rounded-t-sm"
              style={{
                height: `${(r.heightCm / hMax) * 70}%`,
                background: `linear-gradient(to top, #2D7BFF, ${k > 0.85 ? '#FF7A00' : '#00E5FF'})`,
                opacity: 0.55 + 0.45 * k,
              }}
            />
            <span className="font-metric text-[7.5px] text-zinc-600">{r.n}</span>
          </div>
        );
      })}
    </div>
  );
}

/** Where a result sits in a benchmark band (p10 … p90), better side on the right. */
export function BenchBar({ what, value, unit, band, beats }: { what: string; value: number; unit: string; band: { p10: number; p25: number; p50: number; p75: number; p90: number; lowerIsBetter: boolean; label: string; source: string; n: number | null }; beats: number }) {
  // Lay the band out so "better" is always to the right.
  const lo = Math.min(band.p10, band.p90);
  const hi = Math.max(band.p10, band.p90);
  const span = hi - lo || 1;
  const pad = span * 0.35;
  const x = (v: number) => {
    const t = (v - (lo - pad)) / (span + 2 * pad);
    const c = Math.max(0, Math.min(1, t));
    return (band.lowerIsBetter ? 1 - c : c) * 100;
  };
  const tone = beats >= 75 ? '#2D7BFF' : beats >= 50 ? '#00E5FF' : beats >= 25 ? '#FFB066' : '#FF7A00';
  const fmt = (v: number) => (unit === 's' ? v.toFixed(2) : v.toFixed(1));
  const unvalidated = /not_validated|estimate/.test(band.source);
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-baseline gap-1.5 text-[11px]">
        <span className="text-zinc-300">{what}</span>
        <span className="text-zinc-600 truncate">vs {band.label}{band.n ? ` · n ${band.n}` : ''}{unvalidated ? ' · starter estimate' : ''}</span>
        <span className="ml-auto font-metric text-[11px]" style={{ color: tone }}>{beats < 10 ? '<10' : beats > 90 ? '>90' : Math.round(beats)}%</span>
      </div>
      <div className="relative h-4">
        <div className="absolute inset-x-0 top-1.5 h-1 rounded-full bg-zinc-900" />
        <div className="absolute top-1.5 h-1 rounded-full bg-gradient-to-r from-zinc-700 via-proven/60 to-proven" style={{ left: `${Math.min(x(band.p10), x(band.p90))}%`, width: `${Math.abs(x(band.p90) - x(band.p10))}%` }} />
        <div className="absolute top-0.5 h-3 w-px bg-zinc-400" style={{ left: `${x(band.p50)}%` }} title={`median ${fmt(band.p50)} ${unit}`} />
        <div className="absolute top-0 h-4 w-4 -ml-2 rounded-full border-2 border-black" style={{ left: `${x(value)}%`, background: tone, boxShadow: `0 0 8px ${tone}` }} title={`${fmt(value)} ${unit}`} />
      </div>
      <div className="flex justify-between text-[9.5px] text-zinc-600 font-metric">
        <span>{fmt(band.lowerIsBetter ? band.p90 : band.p10)}</span>
        <span>median {fmt(band.p50)}</span>
        <span>{fmt(band.lowerIsBetter ? band.p10 : band.p90)} {unit}</span>
      </div>
    </div>
  );
}
