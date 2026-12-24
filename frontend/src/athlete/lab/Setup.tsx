// Setup strip for course-based drills (flying sprints, wickets, deceleration and turns):
// the zones in order, their distances and where the gates, wickets and chalk marks go.
// Distances come from the card's own steps and the athlete's dose; a zone with no stated
// distance shows none.
import { useEffect, useState } from 'react';

type Kind = 'accel' | 'hold' | 'decel' | 'chalk' | 'wickets' | 'fly' | 'turn' | 'out' | 'brake';
export type Zone = { kind: Kind; label: string; dist?: string; sub?: string; marks?: number; timed?: boolean; back?: boolean };
type Setup = { options?: { label: string; zones: Zone[] }[]; zones?: Zone[]; note?: string };

const C: Record<Kind, string> = {
  accel: '#4D8DFF', hold: '#FF4D5E', decel: '#FFC233', chalk: '#4D8DFF', wickets: '#E0A84A',
  fly: '#00E5FF', turn: '#FF7A1F', out: '#3DDC97', brake: '#FFC233',
};
const DOSE = '{dose}';

const fly = (hold: string): Zone[] => [
  { kind: 'accel', label: 'Accelerate', dist: '10 m' },
  { kind: 'hold', label: 'Hold speed', dist: hold, timed: true },
  { kind: 'decel', label: 'Decelerate', dist: '10 m' },
];

export const SETUPS: Record<string, Setup> = {
  'ced79401-4f67-4c0b-9964-5013d76fc641': { zones: fly('10 m') },
  '296cd761-0514-4f94-8a30-a6b35af5dac5': { zones: fly('10 m'), note: 'Record every rep and rank the group.' },
  'a1984624-4211-4918-a31a-b726d7977006': { options: [{ label: '20 m', zones: fly('20 m') }, { label: '30 m', zones: fly('30 m') }] },
  'ab9a4fa6-c692-42a0-83d3-8ef6f1db9108': {
    zones: [
      { kind: 'chalk', label: '7 chalk steps', dist: '29′-9″', sub: '3′-6″ → 5′-0″', marks: 7 },
      { kind: 'wickets', label: '8 wickets', marks: 8 },
      { kind: 'fly', label: 'Fly', dist: '10 m' },
    ],
    note: 'Chalk steps: 3′-6″, 3′-9″, 4′-0″, 4′-3″, 4′-6″, 4′-9″, 5′-0″.',
  },
  'c027d439-a179-425c-9d2b-9ccdb47edc76': {
    zones: [
      { kind: 'accel', label: 'Build in' },
      { kind: 'wickets', label: 'Wickets', sub: 'even spacing', marks: 8 },
      { kind: 'decel', label: 'Run through' },
    ],
  },
  'bcb9d67c-2d0f-436c-8b06-fe096c347126': {
    zones: [
      { kind: 'accel', label: 'Sprint approach', dist: DOSE },
      { kind: 'brake', label: 'Braking zone', sub: 'two contacts · hold' },
    ],
  },
  'ab5fd005-bbbf-4648-90a3-bb6d66ca9552': {
    zones: [
      { kind: 'accel', label: 'Sprint in', dist: DOSE },
      { kind: 'brake', label: 'Brake', sub: 'a few steps' },
      { kind: 'turn', label: 'Turn' },
      { kind: 'out', label: 'Re-sprint', back: true },
    ],
  },
  '15a2cc30-25a8-44d4-a373-c3109e1a97ea': {
    zones: [
      { kind: 'accel', label: 'Build in' },
      { kind: 'turn', label: 'Turn line', sub: '180°' },
      { kind: 'out', label: 'Re-accelerate', dist: '5 m', back: true },
    ],
    note: 'Turn on both legs.',
  },
  '87e29825-f0cd-4f74-830f-67b32df886e0': {
    zones: [
      { kind: 'accel', label: 'Sprint in', dist: '10 yd' },
      { kind: 'turn', label: 'Turn', sub: '180°' },
      { kind: 'out', label: 'Sprint out', dist: '5 yd', back: true },
    ],
  },
  'ad9acff8-11ac-4ca4-a113-f8762089204e': {
    zones: [
      { kind: 'accel', label: 'Stem', dist: DOSE },
      { kind: 'brake', label: 'Sink & break' },
      { kind: 'out', label: 'Accelerate out' },
    ],
  },
};

/** The distance in a dose, e.g. "5 reps from 15 m" → "15 m", "6 reps, 20–30 m entry" → "20–30 m". */
export function doseDistance(dose: string | null | undefined): string | null {
  const m = dose?.match(/(\d+(?:\s*[–-]\s*\d+)?)\s*(m|yd)\b/);
  return m ? `${m[1].replace(/\s/g, '')} ${m[2]}` : null;
}

export function hasSetup(id: string) { return id in SETUPS; }

/** Width share of a zone: its stated length when every zone has one in the same unit, else equal. */
function shares(zones: Zone[]): number[] {
  const n = zones.map((z) => { const m = z.dist?.match(/^(\d+)(?:[–-](\d+))?\s*(m|yd)$/); return m ? Number(m[2] ?? m[1]) : NaN; });
  if (n.every((x) => !Number.isNaN(x))) return n.map((x) => Math.max(x, 6));
  return zones.map((z) => (z.kind === 'turn' || z.kind === 'brake' ? 0.8 : 1));
}

export function SetupStrip({ id, dose }: { id: string; dose: string | null }) {
  const s = SETUPS[id];
  const [opt, setOpt] = useState(0);
  useEffect(() => setOpt(0), [id]);
  if (!s) return null;
  const doseDist = doseDistance(dose);
  const zones = (s.options?.[opt]?.zones ?? s.zones ?? []).map((z) => (z.dist === DOSE ? { ...z, dist: doseDist ?? undefined } : z));
  const w = shares(zones), total = w.reduce((a, b) => a + b, 0);
  const W = 340, X0 = 8, T = 26, H = 30;
  let x = X0;
  const segs = zones.map((z, i) => { const sw = ((W - X0 * 2) * w[i]) / total; const seg = { z, x, sw }; x += sw; return seg; });

  return (
    <div className="rounded-[14px] border border-[#2D7BFF]/35 bg-[#040c22] px-3 pt-2.5 pb-2">
      <div className="flex items-center justify-between gap-2">
        <div className="font-label text-[10px] tracking-[.08em] text-[#cfe0ff] uppercase">Setup</div>
        {s.options && (
          <div className="flex gap-1" role="tablist" aria-label="Zone length">
            {s.options.map((o, k) => (
              <button key={o.label} type="button" role="tab" aria-selected={k === opt} onClick={() => setOpt(k)}
                className={`rounded-full px-2.5 py-0.5 text-[12px] font-bold border ${k === opt ? 'border-[#FF4D5E] bg-[#FF4D5E]/20 text-white' : 'border-white/30 text-[#c9d6e8]'}`}>{o.label}</button>
            ))}
          </div>
        )}
      </div>
      <svg role="img" aria-label={`Setup: ${zones.map((z) => `${z.label}${z.dist ? ` ${z.dist}` : ''}`).join(', then ')}`} viewBox={`0 0 ${W} 112`} className="w-full mt-1.5">
        <rect x={X0} y={T} width={W - X0 * 2} height={H} rx="6" fill="#0a1534" />
        {segs.map(({ z, x: sx, sw }, i) => {
          const col = C[z.kind];
          return (
            <g key={i}>
              <rect x={sx + 1} y={T + 2} width={sw - 2} height={H - 4} rx="4" fill={col} fillOpacity={z.kind === 'hold' || z.kind === 'fly' ? 0.32 : 0.2} />
              <rect x={sx + 1} y={T - 4} width={sw - 2} height="3" rx="1.5" fill={col} />
              {z.marks && Array.from({ length: z.marks }, (_, k) => {
                const mx = sx + (sw * (k + 0.5)) / z.marks!;
                return z.kind === 'chalk'
                  ? <circle key={k} cx={mx} cy={T + H / 2} r="2.6" fill="#e6efff" />
                  : <path key={k} d={`M${mx} ${T + 4} V${T + H - 4}`} stroke={col} strokeWidth="2.5" strokeLinecap="round" />;
              })}
              {z.kind === 'turn' && <path d={`M${sx + sw * 0.3} ${T + H / 2 + 6} a6 6 0 1 1 ${sw * 0.4} 0`} fill="none" stroke={col} strokeWidth="2.5" />}
              {z.back && <path d={`M${sx + sw - 6} ${T + H / 2} H${sx + 8} m6 -5 l-6 5 l6 5`} fill="none" stroke={col} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />}
              {z.timed && [sx, sx + sw].map((gx) => (
                <g key={gx}><path d={`M${gx} ${T - 10} V${T + H + 4}`} stroke={col} strokeWidth="2.5" /><circle cx={gx} cy={T - 12} r="3.5" fill={col} /></g>
              ))}
              <text x={sx + sw / 2} y={T + H + 20} textAnchor="middle" fill="#fff" fontSize="13" fontWeight="800" fontFamily="Inter, sans-serif">{z.dist ?? ''}</text>
              <text x={sx + sw / 2} y={T + H + (z.dist ? 35 : 22)} textAnchor="middle" fill={col} fontSize="11" fontWeight="700" fontFamily="Inter, sans-serif">{z.label}</text>
              {z.sub && <text x={sx + sw / 2} y={T + H + (z.dist ? 48 : 35)} textAnchor="middle" fill="#9db0d8" fontSize="10" fontFamily="Inter, sans-serif">{z.sub}</text>}
              {z.timed && <text x={sx + sw / 2} y={T - 8} textAnchor="middle" fill={col} fontSize="9.5" fontWeight="800" fontFamily="Inter, sans-serif">TIMED</text>}
            </g>
          );
        })}
      </svg>
      {s.note && <div className="text-[12px] text-[#9db0d8] -mt-1">{s.note}</div>}
    </div>
  );
}
