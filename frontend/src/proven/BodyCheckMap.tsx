import { useContext, useEffect, useState } from 'react';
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
    set(id, [...b, ...find(metrics, /Balance L vs R/)], worst(Number.isFinite(hold) ? (hold >= 10 ? 'good' : hold >= 5 ? 'watch' : 'flag') : 'none', b.length ? by(num(find(metrics, /Balance L vs R/)[0]?.value), 15, 30) : 'none'));
  }
  const g = find(metrics, /Cadence|Step timing|Step length|Speed/);
  set('gait', g, worst(g.length ? 'good' : 'none', by(num(find(metrics, /Step timing/)[0]?.value), 5, 10)));
  return z;
}

const COLOR: Record<Tone, string> = { none: '#3F4A5C', good: '#22C55E', watch: '#FFB020', flag: '#EF4444' };
const WORD: Record<Tone, string> = { none: 'Not tested yet', good: 'Looks good', watch: 'Watch', flag: 'Flag for the coach' };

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

function Figure({ v, zones, sel, onSel, done, delay }: { v: View; zones: Record<string, { tone: Tone }>; sel: string | null; onSel: (id: string) => void; done: boolean; delay: number }) {
  const lvl = (a: string, b: string) => { const p = v.joints[a], q = v.joints[b]; return p && q ? <line x1={p[0] * v.w} y1={p[1] * v.h} x2={q[0] * v.w} y2={q[1] * v.h} stroke="#22D3EE" strokeWidth={3} strokeDasharray="8 6" opacity={0.8} /> : null; };
  return (
    <div className="relative flex flex-col items-center min-w-0">
      <div className="relative w-full" style={{ aspectRatio: `${v.w} / ${v.h}` }}>
        <img src={mapUrl(v.image)} alt={`${VIEW_NAME[v.view]} view`} className="absolute inset-0 w-full h-full object-contain transition-[filter] duration-[1600ms]" style={{ filter: done ? 'none' : 'grayscale(1) brightness(0.78)' }} loading="lazy" />
        <svg viewBox={`0 0 ${v.w} ${v.h}`} className="absolute inset-0 w-full h-full">
          {done && v.view === 'front' && <>{lvl('l_shoulder', 'r_shoulder')}{lvl('l_hip', 'r_hip')}</>}
          {ZONES.map((zn, i) => (SPOTS[zn.id]?.[v.view] ?? []).map((names, k) => {
            const q = at(v, names); if (!q) return null;
            const p = zn.id === 'height' ? [q[0], Math.max(0.025, q[1] - 0.115)] as const : q; // just above the head, not on the face
            const t = zones[zn.id]?.tone ?? 'none'; const c = COLOR[t]; const r = v.w * 0.035;
            return (
              <g key={zn.id + k} role="button" tabIndex={0} className="cursor-pointer" onClick={() => onSel(zn.id)}>
                <title>{zn.name} · {WORD[t]}</title>
                {t !== 'none' && <circle cx={p[0] * v.w} cy={p[1] * v.h} r={r * 2.4} fill={c} opacity={0.35} className={t === 'flag' ? 'proven-art-limiter' : 'proven-muscle-glow'} style={{ animationDelay: `${delay + i * 0.15}s` }} />}
                <circle cx={p[0] * v.w} cy={p[1] * v.h} r={sel === zn.id ? r * 1.35 : r} fill={t === 'none' ? 'rgba(20,28,42,0.55)' : c} stroke={sel === zn.id ? '#fff' : t === 'none' ? '#8A9AB5' : '#fff'} strokeWidth={sel === zn.id ? 4 : 2}
                  style={{ transition: 'fill 1.2s, r .2s', transitionDelay: `${0.3 + i * 0.12}s` }} />
              </g>
            );
          }))}
        </svg>
      </div>
      <span className="text-[9px] uppercase tracking-wider text-[#8A9AB5] mt-0.5">{VIEW_NAME[v.view]}</span>
    </div>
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
  const views = (set?.views ?? []).filter((v) => !compact || v.view === 'front' || v.view === 'right');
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
        <div className="rounded bg-white/[0.97] px-1 pt-1" style={{ background: done ? '#ffffff' : '#E7EAEF' }}>
          <div className="grid gap-1" style={{ gridTemplateColumns: views.map((v) => `${v.w}fr`).join(' ') }}>
            {views.map((v, i) => <Figure key={v.view} v={v} zones={zones} sel={sel} onSel={(id) => setSel(sel === id ? null : id)} done={done} delay={i * 0.2} />)}
          </div>
        </div>
      )}
      {!done && <span className="text-[11px] text-zinc-400">Not tested yet. The athlete turns to colour and each joint lights up green / amber / red once the Body Check video is analysed.</span>}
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
