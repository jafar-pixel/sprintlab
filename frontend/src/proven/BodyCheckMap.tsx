import { useContext, useEffect, useRef, useState } from 'react';
import { sb, useCloud } from './cloud';
import { useSession } from './session';
import { MapAthlete, mapUrl } from './testMaps';


type Metric = { label: string; value: string; note?: string };
type Tone = 'none' | 'good' | 'watch' | 'flag';
type Zone = { id: string; name: string };

const ZONES: Zone[] = [
  { id: 'height', name: 'Height' }, { id: 'shoulders', name: 'Shoulders' }, { id: 'trunk', name: 'Trunk / posture' }, { id: 'hips', name: 'Hips' },
  { id: 'knees', name: 'Knees' }, { id: 'ankles', name: 'Ankles' }, { id: 'balL', name: 'Balance · left leg' }, { id: 'balR', name: 'Balance · right leg' }, { id: 'gait', name: 'Gait / walk' },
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
    const judged = Number.isFinite(hold) && hold >= 3; // under 3 s on video = cut short (edit / next movement), not judged
    set(id, [...b, ...find(metrics, /Balance L vs R/)], judged ? worst(hold >= 10 ? 'good' : hold >= 5 ? 'watch' : 'flag', by(num(find(metrics, /Balance L vs R/)[0]?.value), 15, 30)) : 'none');
  }
  const g = find(metrics, /Cadence|Step timing|Step length|Speed/);
  set('gait', g, worst(g.length ? 'good' : 'none', by(num(find(metrics, /Step timing/)[0]?.value), 5, 10)));
  return z;
}

const COLOR: Record<Tone, string> = { none: '#3F4A5C', good: '#22C55E', watch: '#FFB020', flag: '#EF4444' };
const WORD: Record<Tone, string> = { none: 'Not tested yet', good: 'Strength', watch: 'Watch', flag: 'Limiter' };

// ── Coach Jafar's athlete artwork (table proven_body_maps; images in public/bodymaps) ──
type J = [number, number, number];
type View = { view: 'front' | 'back' | 'right' | 'left'; image: string; w: number; h: number; joints: Record<string, J> };
type BodySet = { map_key: string; title: string; sex: 'male' | 'female'; style: string; done_key: string | null; is_default: boolean; views: View[] };
let cache: Promise<BodySet[]> | null = null;
/** From the database (so the coach can change them); the same sets ship with the app as a fallback. */
const loadSets = () => (cache ??= (async () => {
  try { if (sb) { const { data } = await sb.from('proven_body_maps').select('map_key,title,sex,style,done_key,is_default,views'); if (data?.length) return data as BodySet[]; } } catch { /* offline */ }
  try { return (await (await fetch(mapUrl('bodymaps/index.json'))).json()) as BodySet[]; } catch { return []; }
})());

/** Where each check sits on each view (joint names, averaged). */
const SPOTS: Record<string, Partial<Record<View['view'], string[][]>>> = {
  height: { front: [['nose']] },
  shoulders: { front: [['l_shoulder'], ['r_shoulder']], back: [['l_shoulder'], ['r_shoulder']] },
  trunk: { right: [['r_shoulder', 'r_hip']], left: [['l_shoulder', 'l_hip']] },
  hips: { front: [['l_hip'], ['r_hip']], back: [['l_hip'], ['r_hip']] },
  knees: { front: [['l_knee'], ['r_knee']], back: [['l_knee'], ['r_knee']] },
  ankles: { right: [['r_ankle']], left: [['l_ankle']] },
  balL: { front: [['l_ankle']], back: [['l_ankle']] },
  balR: { front: [['r_ankle']], back: [['r_ankle']] },
  gait: { right: [['r_heel', 'r_bigtoe']], left: [['l_heel', 'l_bigtoe']] },
};
const at = (v: View, names: string[]) => { const p = names.map((n) => v.joints[n]).filter(Boolean); return p.length ? [p.reduce((a, b) => a + b[0], 0) / p.length, p.reduce((a, b) => a + b[1], 0) / p.length] as const : null; };
const VIEW_NAME = { front: 'Front', back: 'Back', right: 'Side R', left: 'Side L' };

/** Short reading for a tag: the first number of the zone's first metric. */
const shortVal = (lines: Metric[]) => { const v = lines[0]?.value ?? ''; return v.length > 14 ? v.slice(0, 14) + '…' : v; };

/** One view of the athlete, with a tag per check: dot on the joint → leader line → label in the margin.
 *  Before the Bio Scan the tags name what is checked; after it they read Strength / Watch / Limiter + the number. */
function Figure({ v, zones, sel, onSel, done, delay }: { v: View; zones: Record<string, { tone: Tone; lines: Metric[] }>; sel: string | null; onSel: (id: string) => void; done: boolean; delay: number }) {
  const W = v.w, H = v.h, gut = W * 0.78, fs = W * 0.068, pad = fs * 0.5;
  const lvl = (a: string, b: string) => { const p = v.joints[a], q = v.joints[b]; return p && q ? <line x1={p[0] * W} y1={p[1] * H} x2={q[0] * W} y2={q[1] * H} stroke="#22D3EE" strokeWidth={3} strokeDasharray="8 6" opacity={0.8} /> : null; };
  // spots on this view
  type Spot = { id: string; name: string; pts: (readonly [number, number])[]; tone: Tone; lines: Metric[] };
  const spots: Spot[] = [];
  for (const zn of ZONES) {
    const pts = (SPOTS[zn.id]?.[v.view] ?? []).map((names) => at(v, names)).filter(Boolean) as (readonly [number, number])[];
    if (!pts.length) continue;
    const z = zones[zn.id] ?? { tone: 'none' as Tone, lines: [] };
    spots.push({ id: zn.id, name: zn.name, pts: zn.id === 'height' ? [[pts[0][0], Math.max(0.025, pts[0][1] - 0.115)]] : pts, tone: z.tone, lines: z.lines });
  }
  // labels: left margin for points on the left half, right margin otherwise; spread so they never overlap
  const rowH = fs * (done ? 2.55 : 1.7) + pad;
  let alt = 0;
  const sided = spots.map((sp) => {
    const cx = sp.pts.reduce((m, q) => m + q[0], 0) / sp.pts.length;
    const side: 'L' | 'R' = sp.pts.length > 1 ? (alt++ % 2 === 0 ? 'L' : 'R') : cx < 0.47 ? 'L' : cx > 0.53 ? 'R' : (alt++ % 2 === 0 ? 'L' : 'R');
    const p = side === 'L' ? sp.pts.reduce((m, q) => (q[0] < m[0] ? q : m)) : sp.pts.reduce((m, q) => (q[0] > m[0] ? q : m));
    return { sp, p, y: p[1] * H, side };
  });
  const place = (side: 'L' | 'R') => {
    const list = sided.filter((x) => x.side === side).sort((a, b) => a.y - b.y);
    let last = -Infinity;
    for (const x of list) { x.y = Math.max(x.y, last + rowH, fs * 1.1); last = x.y; }
    const over = last + rowH * 0.6 - H; if (over > 0) for (const x of list) x.y -= over;
    return list;
  };
  const labels = [...place('L'), ...place('R')];
  return (
    <svg viewBox={`${-gut} 0 ${W + gut * 2} ${H}`} className="w-full h-full block" role="img" aria-label={`${VIEW_NAME[v.view]} view`}>
      <image href={mapUrl(v.image)} x={0} y={0} width={W} height={H} preserveAspectRatio="xMidYMid meet"
        style={{ filter: done ? 'none' : 'grayscale(1) brightness(0.82)', transition: 'filter 1.6s' }} />
      {done && v.view === 'front' && <>{lvl('l_shoulder', 'r_shoulder')}{lvl('l_hip', 'r_hip')}</>}
      {labels.map(({ sp, p, y, side }, i) => {
        const c = COLOR[sp.tone]; const on = sel === sp.id;
        const lx = side === 'L' ? -gut * 0.08 : W + gut * 0.08;
        const anchor = side === 'L' ? 'end' : 'start';
        const word = done ? WORD[sp.tone] : 'Checks';
        return (
          <g key={sp.id + side} role="button" tabIndex={0} className="cursor-pointer" onClick={() => onSel(sp.id)} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && onSel(sp.id)}>
            <title>{sp.name} · {WORD[sp.tone]}</title>
            <polyline points={`${p[0] * W},${p[1] * H} ${side === 'L' ? -gut * 0.02 : W + gut * 0.02},${y} ${lx},${y}`} fill="none" stroke={sp.tone === 'none' ? '#5B6678' : c} strokeWidth={on ? 4 : 2.4} opacity={on ? 1 : 0.85} />
            <text x={lx} y={y - (done ? fs * 0.35 : -fs * 0.35)} textAnchor={anchor} fontSize={fs} fontWeight={800} fill={on ? '#000' : '#0B1220'} fontFamily="Inter, system-ui, sans-serif">{sp.name}</text>
            {done && (
              <text x={lx} y={y + fs * 0.95} textAnchor={anchor} fontSize={fs * 0.86} fontWeight={800} fill={sp.tone === 'none' ? '#5B6678' : sp.tone === 'watch' ? '#C27C00' : c} fontFamily="Inter, system-ui, sans-serif">
                {word}{sp.lines.length ? ` · ${shortVal(sp.lines)}` : ''}
              </text>
            )}
            {sp.pts.map((q, k) => {
              const r = W * 0.032;
              return (
                <g key={k}>
                  {sp.tone !== 'none' && <circle cx={q[0] * W} cy={q[1] * H} r={r * 2.3} fill={c} opacity={0.33} className={sp.tone === 'flag' ? 'proven-art-limiter' : 'proven-muscle-glow'} style={{ animationDelay: `${delay + i * 0.12}s` }} />}
                  <circle cx={q[0] * W} cy={q[1] * H} r={on ? r * 1.35 : r} fill={sp.tone === 'none' ? 'rgba(20,28,42,0.6)' : c} stroke="#fff" strokeWidth={on ? 4 : 2} />
                </g>
              );
            })}
          </g>
        );
      })}
    </svg>
  );
}

/** Bio Check-in body map on Coach Jafar's athlete artwork: grey figure before the Body Check,
 *  the colour figure with each joint lit green / amber / red once it is done. Tap a joint for the numbers. */
export function BodyCheckMap({ metrics, compact = false }: { metrics: Metric[] | null; compact?: boolean }) {
  const athlete = useContext(MapAthlete);
  const zones = bodyZones(metrics ?? []);
  const done = !!metrics && Object.values(zones).some((x) => x.tone !== 'none');
  const [sel, setSel] = useState<string | null>(null);
  const [sets, setSets] = useState<BodySet[]>([]);
  const skey = `proven.bodymap.sex.${athlete ?? 'any'}`;
  const [sexPick, setSexState] = useState<'male' | 'female'>(() => { try { return (localStorage.getItem(skey) as 'male' | 'female') || 'male'; } catch { return 'male'; } });
  const setSex = (x: 'male' | 'female') => { setSexState(x); try { localStorage.setItem(skey, x); } catch { /* private mode */ } };
  // The athlete's profile decides the figure (Coaches App: the opened athlete; Assessment: the checked-in one).
  const cloud = useCloud(); const sess = useSession();
  const profileSex = cloud.athletes.find((a) => a.id === (athlete ?? sess.athleteId))?.sex ?? null;
  const sex = profileSex ?? sexPick;
  useEffect(() => { let on = true; loadSets().then((x) => on && setSets(x)); return () => { on = false; }; }, []);
  const gray = sets.find((x) => x.sex === sex && x.style === 'gray' && x.is_default) ?? sets.find((x) => x.sex === sex && x.style === 'gray');
  const color = gray?.done_key ? sets.find((x) => x.map_key === gray.done_key) : sets.find((x) => x.sex === sex && x.style === 'color');
  const set = done ? color ?? gray : gray;
  const ORDER = ['front', 'right', 'back', 'left'] as const;
  const views = [...(set?.views ?? [])].sort((a, b) => ORDER.indexOf(a.view) - ORDER.indexOf(b.view));
  // One big view at a time: swipe, the arrows, the tabs or the ← → keys.
  const track = useRef<HTMLDivElement>(null);
  const [vi, setVi] = useState(0);
  const go = (i: number) => { const n = views.length; if (!n) return; const k = (i + n) % n; setVi(k); track.current?.children[k]?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' }); };
  const onScroll = () => { const el = track.current; if (!el) return; const k = Math.round(el.scrollLeft / Math.max(1, el.clientWidth)); if (k !== vi) setVi(k); };
  const cur = sel ? ZONES.find((x) => x.id === sel) : null;
  const zs = sel ? zones[sel] : null;
  return (
    <div className="rounded-md border border-[#1C2A42] bg-[#070E1A] p-2 flex flex-col gap-2">
      <div className="flex items-center gap-2">
        <span className="text-[10px] uppercase tracking-wider text-[#8A9AB5] font-bold">Bio Check-in · body map</span>
        {profileSex ? (
          <span className="ml-auto text-[10px] text-[#8A9AB5]">{profileSex === 'female' ? 'Female' : 'Male'} · from profile</span>
        ) : (
          <span className="ml-auto flex rounded border border-[#1C2A42] overflow-hidden text-[10px]" title="Set the athlete's sex in their profile to choose this automatically">
            {(['male', 'female'] as const).map((x) => <button key={x} type="button" onClick={() => setSex(x)} className={`px-2 py-0.5 ${sex === x ? 'bg-[#FF7A1A] text-black font-bold' : 'text-[#8A9AB5]'}`}>{x === 'male' ? 'Male' : 'Female'}</button>)}
          </span>
        )}
      </div>
      {!set ? <span className="text-[11px] text-zinc-500">Loading the body map…</span> : (
        <div className="flex flex-col gap-1.5" onKeyDown={(e) => { if (e.key === 'ArrowLeft') go(vi - 1); if (e.key === 'ArrowRight') go(vi + 1); }}>
          <div className="flex items-center gap-1">
            {views.map((v, i) => (
              <button key={v.view} type="button" onClick={() => go(i)}
                className={`flex-1 h-8 rounded-md text-[12px] font-semibold transition-colors ${i === vi ? 'bg-[#FF7A1A] text-black' : 'bg-[#0D1728] text-[#8A9AB5] hover:text-white'}`}>
                {VIEW_NAME[v.view]}
              </button>
            ))}
          </div>
          <div className="relative rounded-md overflow-hidden" style={{ background: done ? '#F4F6F9' : '#E3E7ED' }}>
            <div ref={track} onScroll={onScroll} tabIndex={0} aria-label="Body views: swipe or use the arrow keys"
              className="flex overflow-x-auto snap-x snap-mandatory no-scrollbars outline-none" style={{ scrollBehavior: 'smooth' }}>
              {views.map((v, i) => (
                <div key={v.view} className="min-w-full snap-center flex justify-center" style={{ height: compact ? 300 : 420 }}>
                  <Figure v={v} zones={zones} sel={sel} onSel={(id) => setSel(sel === id ? null : id)} done={done} delay={i * 0.2} />
                </div>
              ))}
            </div>
            <button type="button" onClick={() => go(vi - 1)} aria-label="Previous view"
              className="absolute left-1.5 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-black/55 text-white text-lg leading-none hover:bg-black/75">‹</button>
            <button type="button" onClick={() => go(vi + 1)} aria-label="Next view"
              className="absolute right-1.5 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-black/55 text-white text-lg leading-none hover:bg-black/75">›</button>
          </div>
          <div className="flex items-center justify-center gap-3 text-[11px]">
            {(['good', 'watch', 'flag'] as const).map((t) => (
              <span key={t} className="flex items-center gap-1.5 text-zinc-300"><span className="w-2.5 h-2.5 rounded-full" style={{ background: COLOR[t] }} />{WORD[t]}</span>
            ))}
          </div>
        </div>
      )}
      {!done && <span className="text-[12px] text-zinc-400">Not tested yet. Each tag shows what the Bio Scan checks. After the Body Check, the athlete turns to colour and every tag reads Strength, Watch or Limiter with its number. Tap a tag for detail.</span>}
      {cur && zs ? (
        <div className="rounded border border-[#22D3EE]/40 bg-black/40 px-2 py-1.5 flex flex-col gap-0.5">
          <span className="text-[12px] font-bold text-white flex items-center gap-1.5"><span className="w-2 h-2 rounded-full" style={{ background: COLOR[zs.tone] }} />{cur.name} · <span style={{ color: zs.tone === 'none' ? '#8A9AB5' : COLOR[zs.tone] }}>{WORD[zs.tone]}</span></span>
          {zs.lines.length ? zs.lines.map((m) => <span key={m.label} className="text-[11px] text-zinc-300">{m.label}: <b className="text-white">{m.value}</b>{m.note && <span className="text-zinc-500"> · {m.note}</span>}</span>) : <span className="text-[11px] text-zinc-500">{done ? 'No reading for this joint in this clip (check the camera view).' : 'Fills in when the Body Check is done.'}</span>}
        </div>
      ) : done && (
        <div className="flex flex-wrap gap-x-3 gap-y-0.5">
          {ZONES.filter((zn) => zones[zn.id]?.tone !== 'none').map((zn) => (
            <button key={zn.id} type="button" onClick={() => setSel(zn.id)} className="text-left text-[11px] text-zinc-300 hover:text-white flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full" style={{ background: COLOR[zones[zn.id].tone] }} />{zn.name} · <span className="text-zinc-500">{WORD[zones[zn.id].tone]}</span>
            </button>
          ))}
          <span className="text-[10px] text-zinc-600 w-full">Tap a joint for the numbers.</span>
        </div>
      )}
    </div>
  );
}
