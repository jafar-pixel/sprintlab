import { useState } from 'react';

/** Bio Check-in body map: its own figure (not a muscle map). Grey until the Body Check is done,
 *  then each joint lights up green / amber / red from the athlete's own numbers. Tap a joint for the detail. */

type Metric = { label: string; value: string; note?: string };
type Tone = 'none' | 'good' | 'watch' | 'flag';
type Zone = { id: string; name: string; x: number; y: number; r?: number; side?: boolean };

const ZONES: Zone[] = [
  { id: 'height', name: 'Height', x: 100, y: 28, r: 15 },
  { id: 'shoulders', name: 'Shoulders', x: 100, y: 66 },
  { id: 'trunk', name: 'Trunk / posture', x: 100, y: 104 },
  { id: 'hips', name: 'Hips', x: 100, y: 142 },
  { id: 'knees', name: 'Knees', x: 100, y: 206 },
  { id: 'ankles', name: 'Ankles', x: 100, y: 266 },
  { id: 'balL', name: 'Balance · left leg', x: 82, y: 288, side: true },
  { id: 'balR', name: 'Balance · right leg', x: 118, y: 288, side: true },
  { id: 'gait', name: 'Gait / walk', x: 100, y: 304 },
];

const num = (s?: string) => { const m = s?.match(/-?\d+(\.\d+)?/); return m ? Math.abs(parseFloat(m[0])) : NaN; };
const find = (ms: Metric[], re: RegExp) => ms.filter((m) => re.test(m.label));
const worst = (...t: Tone[]): Tone => (t.includes('flag') ? 'flag' : t.includes('watch') ? 'watch' : t.includes('good') ? 'good' : 'none');
const by = (v: number, ok: number, bad: number): Tone => (!Number.isFinite(v) ? 'none' : v <= ok ? 'good' : v <= bad ? 'watch' : 'flag');

/** Turn the Body Check metrics into one status per joint. */
export function bodyZones(metrics: Metric[]): Record<string, { tone: Tone; lines: Metric[] }> {
  const z: Record<string, { tone: Tone; lines: Metric[] }> = {};
  const set = (id: string, lines: Metric[], tone: Tone) => { z[id] = { tone: lines.length ? tone : 'none', lines }; };
  const h = find(metrics, /^Height|vs profile height|Leg length|Thigh|Torso|Arm length|Body match/);
  set('height', h, worst(by(num(find(metrics, /vs profile height/)[0]?.value), 2, 5), /⚠/.test(find(metrics, /Body match/)[0]?.value ?? '') ? 'flag' : 'good'));
  const sh = find(metrics, /Shoulder level/);
  set('shoulders', sh, by(num(sh[0]?.value), 1.5, 3));
  const tr = find(metrics, /trunk lean|Trunk lean/i);
  set('trunk', tr, worst(by(num(find(metrics, /Standing trunk/)[0]?.value), 5, 10), by(num(find(metrics, /Trunk lean at the bottom/)[0]?.value), 45, 60)));
  const hp = find(metrics, /Hip level|Leg length L vs R|Squat depth|Squat reps/);
  set('hips', hp, worst(by(num(find(metrics, /Hip level/)[0]?.value), 1.5, 3), by(num(find(metrics, /Leg length L vs R/)[0]?.value), 2, 4)));
  const kn = find(metrics, /Knees vs feet|Knee angle L vs R/);
  const cave = num(find(metrics, /Knees vs feet/)[0]?.value);
  set('knees', kn, worst(Number.isFinite(cave) ? (cave >= 80 ? 'good' : cave >= 70 ? 'watch' : 'flag') : 'none', by(num(find(metrics, /Knee angle L vs R/)[0]?.value), 8, 15)));
  const an = find(metrics, /Shin angle/);
  const shin = num(an[0]?.value);
  set('ankles', an, Number.isFinite(shin) ? (shin >= 30 ? 'good' : shin >= 22 ? 'watch' : 'flag') : 'none');
  for (const [id, side] of [['balL', 'left'], ['balR', 'right']] as const) {
    const b = find(metrics, new RegExp(`Balance · ${side}`));
    const hold = num(b[0]?.value);
    set(id, [...b, ...find(metrics, /Balance L vs R/)], worst(Number.isFinite(hold) ? (hold >= 10 ? 'good' : hold >= 5 ? 'watch' : 'flag') : 'none', b.length ? by(num(find(metrics, /Balance L vs R/)[0]?.value), 15, 30) : 'none'));
  }
  const g = find(metrics, /Cadence|Step timing|Step length|Speed/);
  set('gait', g, worst(g.length ? 'good' : 'none', by(num(find(metrics, /Step timing/)[0]?.value), 5, 10)));
  return z;
}

const COLOR: Record<Tone, string> = { none: '#3F4A5C', good: '#22C55E', watch: '#FFB020', flag: '#EF4444' };
const WORD: Record<Tone, string> = { none: 'Not tested yet', good: 'Looks good', watch: 'Watch', flag: 'Flag for the coach' };

export function BodyCheckMap({ metrics, compact = false }: { metrics: Metric[] | null; compact?: boolean }) {
  const zones = bodyZones(metrics ?? []);
  const done = !!metrics && Object.values(zones).some((x) => x.tone !== 'none');
  const [sel, setSel] = useState<string | null>(null);
  const cur = sel ? ZONES.find((x) => x.id === sel) : null;
  const zs = sel ? zones[sel] : null;
  const bone = done ? '#5B6B85' : '#2A3446';
  return (
    <div className="rounded-md border border-[#1C2A42] bg-[#070E1A] p-2 flex gap-3 items-start">
      <svg viewBox="0 0 200 320" className={compact ? 'w-28 shrink-0' : 'w-40 shrink-0'} role="img" aria-label="Body Check map">
        <defs>
          <radialGradient id="bcGlow"><stop offset="0%" stopColor="#fff" stopOpacity="0.55" /><stop offset="100%" stopColor="#fff" stopOpacity="0" /></radialGradient>
        </defs>
        {/* original simple figure: capsules for limbs */}
        <g stroke={bone} strokeWidth="11" strokeLinecap="round" fill="none" style={{ transition: 'stroke 1.2s' }}>
          <line x1="100" y1="46" x2="100" y2="142" />
          <line x1="68" y1="66" x2="132" y2="66" />
          <line x1="68" y1="66" x2="58" y2="112" /><line x1="58" y1="112" x2="54" y2="152" />
          <line x1="132" y1="66" x2="142" y2="112" /><line x1="142" y1="112" x2="146" y2="152" />
          <line x1="84" y1="142" x2="116" y2="142" />
          <line x1="88" y1="142" x2="86" y2="206" /><line x1="86" y1="206" x2="84" y2="266" />
          <line x1="112" y1="142" x2="114" y2="206" /><line x1="114" y1="206" x2="116" y2="266" />
          <line x1="84" y1="266" x2="74" y2="276" /><line x1="116" y1="266" x2="126" y2="276" />
        </g>
        <circle cx="100" cy="28" r="15" fill={bone} style={{ transition: 'fill 1.2s' }} />
        {/* level lines for shoulders and hips */}
        <line x1="40" y1="66" x2="160" y2="66" stroke="#22D3EE" strokeOpacity={done ? 0.35 : 0.1} strokeDasharray="3 3" />
        <line x1="40" y1="142" x2="160" y2="142" stroke="#22D3EE" strokeOpacity={done ? 0.35 : 0.1} strokeDasharray="3 3" />
        {ZONES.map((zn, i) => {
          const t = zones[zn.id]?.tone ?? 'none';
          const c = COLOR[t];
          const xs = zn.id === 'knees' ? [86, 114] : zn.id === 'ankles' ? [84, 116] : zn.id === 'hips' ? [88, 112] : zn.id === 'shoulders' ? [68, 132] : [zn.x];
          return (
            <g key={zn.id} role="button" tabIndex={0} className="cursor-pointer" onClick={() => setSel(sel === zn.id ? null : zn.id)}>
              {xs.map((x) => (
                <g key={x}>
                  {t !== 'none' && <circle cx={x} cy={zn.y} r={(zn.r ?? 7) + 7} fill={c} opacity="0.25" className={t === 'flag' ? 'proven-art-limiter' : 'proven-muscle-glow'} style={{ animationDelay: `${i * 0.2}s` }} />}
                  <circle cx={x} cy={zn.y} r={zn.id === 'height' ? 15 : zn.side ? 5 : 6.5} fill={zn.id === 'height' && t === 'none' ? 'transparent' : c} stroke={sel === zn.id ? '#fff' : t === 'none' ? '#4B5568' : c} strokeWidth={sel === zn.id ? 2 : 1.2}
                    style={{ transition: 'fill 1.2s, stroke 1.2s', transitionDelay: `${0.3 + i * 0.15}s` }} />
                </g>
              ))}
            </g>
          );
        })}
      </svg>
      <div className="flex-1 min-w-0 flex flex-col gap-1">
        <span className="text-[10px] uppercase tracking-wider text-[#8A9AB5] font-bold">Bio Check-in · body map</span>
        {!done && <span className="text-[11px] text-zinc-400">Not tested yet. Joints light up green / amber / red once the Body Check video is analysed.</span>}
        {cur && zs ? (
          <div className="rounded border border-[#22D3EE]/40 bg-black/40 px-2 py-1.5 flex flex-col gap-0.5">
            <span className="text-[12px] font-bold text-white flex items-center gap-1.5"><span className="w-2 h-2 rounded-full" style={{ background: COLOR[zs.tone] }} />{cur.name} · <span style={{ color: COLOR[zs.tone] === '#3F4A5C' ? '#8A9AB5' : COLOR[zs.tone] }}>{WORD[zs.tone]}</span></span>
            {zs.lines.length ? zs.lines.map((m) => <span key={m.label} className="text-[11px] text-zinc-300">{m.label}: <b className="text-white">{m.value}</b>{m.note && <span className="text-zinc-500"> · {m.note}</span>}</span>) : <span className="text-[11px] text-zinc-500">No reading for this joint in this clip (check the camera view).</span>}
          </div>
        ) : done && (
          <div className="flex flex-col gap-0.5">
            {ZONES.filter((zn) => zones[zn.id]?.tone !== 'none').map((zn) => (
              <button key={zn.id} type="button" onClick={() => setSel(zn.id)} className="text-left text-[11px] text-zinc-300 hover:text-white flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full" style={{ background: COLOR[zones[zn.id].tone] }} />{zn.name} · <span className="text-zinc-500">{WORD[zones[zn.id].tone]}</span>
              </button>
            ))}
            <span className="text-[10px] text-zinc-600 mt-0.5">Tap a joint for the numbers.</span>
          </div>
        )}
      </div>
    </div>
  );
}
