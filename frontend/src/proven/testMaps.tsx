import { bestOnly } from './cloud';
// Muscle maps for each assessment test — Coach Jafar's artwork (frontend/public/maps),
// listed in the database (proven_test_maps). The built-in list below is the same data,
// used until/unless the database table is there.

import { createContext, useContext, useEffect, useState } from 'react';
import { sb } from './cloud';
import { FAULTS as FAULT_MUSCLES } from './faults';
import { computeStatus, groupKeyOf, useMuscleStatus, type GroupStatus, type GroupKey } from './muscleStatus';

export interface TestMap {
  test_id: string; map_key: string; title: string; image_path: string;
  phases: string[]; focus_phases: string[];
  primary_groups: string[]; secondary_groups: string[]; stabilizer_groups: string[];
  phase_focus: { label: string; value: number }[];
}

const SPRINT_PHASES = ['Start', 'Acceleration', 'Max velocity', 'Braking', 'Deceleration'];
const SPRINT_FOCUS = [{ label: 'Acceleration', value: 0.75 }, { label: 'Max velocity', value: 0.52 }, { label: 'Braking', value: 0.67 }, { label: 'Deceleration', value: 0.8 }];
const SPRINT_GROUPS = { primary_groups: ['Glutes', 'Quadriceps', 'Hamstrings', 'Calves', 'Core'], secondary_groups: ['Hip flexors / adductors'], stabilizer_groups: ['Upper body (arm drive / alignment)'] };
const SPRINT40_PHASES = ['Setup (start stance)', 'Acceleration (0–10 yd)', 'Transition (10–20 yd)', 'Max velocity (20–30 yd)', 'Speed maintenance (30–40 yd)'];
const SPRINT40_FOCUS = [{ label: 'Acceleration (0–10 yd)', value: 0.95 }, { label: 'Transition (10–20 yd)', value: 0.75 }, { label: 'Max velocity (20–30 yd)', value: 1 }, { label: 'Speed maintenance (30–40 yd)', value: 0.75 }];
const DROP_PHASES = ['Setup', 'Drop (descent)', 'Landing (eccentric)', 'Transition (amortization)', 'Takeoff (concentric)'];
const DROP_FOCUS = [{ label: 'Eccentric (landing)', value: 0.73 }, { label: 'Amortization', value: 0.73 }, { label: 'Concentric (takeoff)', value: 1 }];

export const BUILT_IN_MAPS: Record<string, TestMap> = {
  cmj: {
    test_id: 'cmj', map_key: 'countermovement-jump', title: 'Countermovement vertical jump', image_path: 'maps/countermovement-jump.webp',
    phases: ['Setup', 'Countermovement (eccentric)', 'Transition (amortization)', 'Takeoff (concentric)', 'Peak (vertical height)', 'Landing (deceleration)'],
    focus_phases: ['Countermovement (eccentric)', 'Transition (amortization)', 'Takeoff (concentric)'],
    primary_groups: ['Glutes', 'Quadriceps', 'Hamstrings', 'Calves (gastrocnemius / soleus)'], secondary_groups: ['Core (bracing / control)'], stabilizer_groups: ['Upper body (control / alignment)'],
    phase_focus: [{ label: 'Power production', value: 0.85 }, { label: 'Vertical force', value: 0.77 }, { label: 'Stretch-shortening cycle', value: 1 }],
  },
  drop12: {
    test_id: 'drop12', map_key: 'drop-jump', title: 'Drop jump (RSI)', image_path: 'maps/drop-jump.webp', phases: DROP_PHASES,
    focus_phases: DROP_PHASES.slice(2), primary_groups: ['Glutes', 'Quadriceps', 'Hamstrings', 'Calves'], secondary_groups: ['Core'], stabilizer_groups: ['Upper body (stability / alignment)'], phase_focus: DROP_FOCUS,
  },
  hops: {
    test_id: 'hops', map_key: 'drop-jump', title: 'Repeated hops (RSI)', image_path: 'maps/drop-jump.webp', phases: DROP_PHASES,
    focus_phases: DROP_PHASES.slice(2), primary_groups: ['Calves', 'Glutes', 'Quadriceps', 'Hamstrings'], secondary_groups: ['Core'], stabilizer_groups: ['Upper body (stability / alignment)'], phase_focus: DROP_FOCUS,
  },
  broad: {
    test_id: 'broad', map_key: 'broad-jump', title: 'Broad jump', image_path: 'maps/broad-jump.webp', phases: ['Setup', 'Takeoff', 'Flight', 'Landing', 'Recovery'],
    focus_phases: ['Takeoff', 'Flight', 'Landing'], primary_groups: ['Glutes', 'Quadriceps', 'Hamstrings'], secondary_groups: ['Core'], stabilizer_groups: ['Upper body (arm swing / alignment)'], phase_focus: [],
  },
  start10: {
    test_id: 'start10', map_key: 'sprint-40yd', title: '40-yard sprint', image_path: 'maps/sprint-40yd.webp', phases: SPRINT40_PHASES,
    focus_phases: SPRINT40_PHASES.slice(1), primary_groups: ['Glutes', 'Quadriceps', 'Hamstrings', 'Adductors', 'Calves'], secondary_groups: ['Core'], stabilizer_groups: [],
    phase_focus: SPRINT40_FOCUS,
  },
  fly20: {
    test_id: 'fly20', map_key: 'sprint-40yd', title: '30 m fly (max velocity)', image_path: 'maps/sprint-40yd.webp', phases: SPRINT40_PHASES,
    focus_phases: ['Max velocity (20–30 yd)', 'Speed maintenance (30–40 yd)'], primary_groups: ['Hamstrings', 'Glutes', 'Calves', 'Adductors', 'Quadriceps'], secondary_groups: ['Core'], stabilizer_groups: [],
    phase_focus: SPRINT40_FOCUS,
  },
  accelDecel: { test_id: 'accelDecel', map_key: 'sprint-accel-decel', title: '10 yd accel to decel', image_path: 'maps/sprint-accel-decel.webp', phases: SPRINT_PHASES, focus_phases: ['Start', 'Acceleration', 'Braking', 'Deceleration'], ...SPRINT_GROUPS, phase_focus: SPRINT_FOCUS },
  agility5105: { test_id: 'agility5105', map_key: 'sprint-accel-decel', title: '5-10-5 agility', image_path: 'maps/sprint-accel-decel.webp', phases: SPRINT_PHASES, focus_phases: ['Start', 'Acceleration', 'Braking', 'Deceleration'], ...SPRINT_GROUPS, phase_focus: SPRINT_FOCUS },
};

let cache: Record<string, TestMap> | null = null;
let loading: Promise<Record<string, TestMap>> | null = null;
function loadMaps(): Promise<Record<string, TestMap>> {
  if (cache) return Promise.resolve(cache);
  loading ??= (async () => {
    const out = { ...BUILT_IN_MAPS };
    if (sb) {
      const { data } = await sb.from('proven_test_maps').select('*');
      for (const m of (data ?? []) as TestMap[]) out[m.test_id] = m;
    }
    cache = out;
    return out;
  })().catch(() => (cache = { ...BUILT_IN_MAPS }));
  return loading;
}

export function useTestMap(testId: string | null | undefined): TestMap | null {
  const [maps, setMaps] = useState<Record<string, TestMap> | null>(cache);
  useEffect(() => { if (!maps) void loadMaps().then(setMaps); }, [maps]);
  if (!testId) return null;
  return (maps ?? BUILT_IN_MAPS)[testId] ?? null;
}

/** Image address from any page of the app (any page: /, /assessment/, /athlete/). */
export const mapUrl = (path: string) => new URL(`/${path.replace(/^\/+/, '')}`, window.location.origin).href;

/** Muscle-group tile cropped from the artwork (falls back to the 40-yard map, which has all six). */
const TILES: Record<string, string[]> = {
  'sprint-40yd': ['glutes', 'quadriceps', 'hamstrings', 'adductors', 'calves', 'core'],
  'drop-jump': ['glutes', 'quadriceps', 'hamstrings', 'calves', 'core'],
  'countermovement-jump': ['glutes', 'quadriceps', 'hamstrings', 'calves', 'core'],
  'sprint-accel-decel': ['glutes', 'quadriceps', 'hamstrings', 'calves', 'core'],
};
const slugOf = (g: string) => g.toLowerCase().split(/[\s(/]/)[0];
export function tileFor(mapKey: string, group: string): string | null {
  const slug = slugOf(group);
  const own = TILES[mapKey]?.includes(slug) ? mapKey : TILES['sprint-40yd'].includes(slug) ? 'sprint-40yd' : null;
  return own ? `maps/groups/${own}-${slug}` : null;
}
const glowOf = (path: string) => path.replace(/\.webp$/, '-glow.webp');

/** Artwork with the worked (orange) muscles glowing and pulsing on top. */
/** Artwork with glowing, pulsing muscles. pending = no result yet: muscles stay grey until the test is done, then the colour fills in. */
export function Glowing({ src, alt, className = '', delay = 0, pending = false }: { src: string; alt: string; className?: string; delay?: number; pending?: boolean }) {
  return (
    <span className={`relative block ${className}`}>
      <img src={mapUrl(src)} alt={alt} className="block w-full h-auto transition-[filter] duration-[1600ms] ease-out" style={{ filter: pending ? 'grayscale(1) brightness(0.62) contrast(1.05)' : 'none' }} loading="lazy" />
      <img src={mapUrl(glowOf(src))} alt="" aria-hidden className={`absolute inset-0 w-full h-full pointer-events-none transition-opacity duration-[1600ms] ${pending ? 'opacity-0' : 'proven-muscle-glow'}`} style={{ animationDelay: `${delay}s` }} loading="lazy" />
    </span>
  );
}


// ── live: the athlete's own numbers drive the bars and the muscle tiles ──
export interface LiveBar { label: string; value: number; detail: string }
const sc = (v: number | null | undefined, worst: number, best: number) => (v == null || !Number.isFinite(v) ? null : Math.max(0.03, Math.min(1, (v - worst) / (best - worst))));
const fx = (v: number, d = 2) => v.toFixed(d);

/** Movement-focus bars from what the athlete actually did in this test (coaching norms; 1 = elite). */
export function liveFocus(testId: string, d: Record<string, number | null | undefined>): LiveBar[] {
  const g = (k: string) => (d[k] ?? d[`gate_${k}`]) as number | null | undefined;
  const out: LiveBar[] = [];
  const push = (label: string, v: number | null, detail: string) => { if (v != null) out.push({ label, value: v, detail }); };
  if (testId === 'cmj') {
    push('Power production', sc(d.heightCm, 20, 70), d.heightCm != null ? `${fx(d.heightCm, 1)} cm jump` : '');
    push('Vertical force', sc(d.concentricMs, 450, 180), d.concentricMs != null ? `${Math.round(d.concentricMs)} ms push-off` : '');
    push('Stretch-shortening cycle', sc(d.eccentricMs, 900, 350), d.eccentricMs != null ? `${Math.round(d.eccentricMs)} ms down${d.depthCm != null ? ` · ${fx(d.depthCm, 0)} cm deep` : ''}` : '');
  } else if (testId === 'drop12' || testId === 'hops') {
    const ct = d.contactMs ?? d.avgContactMs, rsi = d.rsi ?? d.bestRsi, h = d.heightCm ?? d.avgHeightCm;
    push('Eccentric (landing)', sc(rsi, 0.8, 2.8), rsi != null ? `RSI ${fx(rsi)}` : '');
    push('Amortization', sc(ct, 350, 140), ct != null ? `${Math.round(ct)} ms on the ground` : '');
    push('Concentric (takeoff)', sc(h, 15, 55), h != null ? `${fx(h, 1)} cm rebound` : '');
  } else if (testId === 'broad') {
    push('Takeoff power', sc(d.distanceM, 1.5, 3.3), d.distanceM != null ? `${fx(d.distanceM)} m` : '');
    push('Flight', sc(d.flightMs, 300, 650), d.flightMs != null ? `${Math.round(d.flightMs)} ms in the air` : '');
  } else if (testId === 'start10' || testId === 'fly20') {
    const s1 = g('split0_10'), s2 = g('split10_20'), s3 = g('split20_30'), s4 = g('split30_40');
    push('Acceleration (0–10 yd)', sc(s1, 2.2, 1.5), s1 != null ? `${fx(s1)} s` : '');
    push('Transition (10–20 yd)', sc(s2, 1.5, 0.98), s2 != null ? `${fx(s2)} s` : '');
    const top = g('topSpeed');
    push('Max velocity (20–30 yd)', top != null ? sc(top, 6, 11) : sc(s3, 1.4, 0.88), top != null ? `${fx(top)} m/s top speed` : s3 != null ? `${fx(s3)} s` : '');
    push('Speed maintenance (30–40 yd)', s3 != null && s4 != null ? sc(s4 / s3, 1.15, 0.98) : null, s3 != null && s4 != null ? `${s4 <= s3 ? 'held' : 'lost'} ${fx(Math.abs(s4 - s3))} s` : '');
  } else if (testId === 'agility5105' || testId === 'accelDecel') {
    const t = d.totalS ?? d.time;
    push(testId === 'agility5105' ? 'Change of direction' : 'Acceleration', sc(t, testId === 'agility5105' ? 6.0 : 2.4, testId === 'agility5105' ? 4.2 : 1.6), t != null ? `${fx(t)} s` : '');
    push('Braking', sc(d.stopDistance ?? d.stopDistanceM, 5, 1.5), d.stopDistance != null || d.stopDistanceM != null ? `stopped in ${fx((d.stopDistance ?? d.stopDistanceM)!, 1)} m` : '');
  }
  return out;
}

/** Muscle groups behind the limiters this athlete hit (fault keys). */
export function limiterGroups(faults: string[]): Set<string> {
  const s = new Set<string>();
  for (const f of faults) for (const [m, r] of FAULT_MUSCLES[f]?.muscles ?? []) if (r <= 2) { const g = groupsFor([m])[0]?.name; if (g) s.add(g); }
  return s;
}

/** The test's muscle map: artwork with glowing muscles, the muscle groups it works, phases and demands. */
export function TestMapView({ testId, compact = false, data, faults }: { testId: string; compact?: boolean; data?: Record<string, number | null | undefined> | null; faults?: string[] }) {
  const m = useTestMap(testId);
  const [big, setBig] = useState(false);
  const athlete = useMuscleStatus(useContext(MapAthlete));
  if (!m) return null;
  const live = data ? liveFocus(testId, data) : [];
  // this test's own result when there is one, otherwise the athlete's latest assessment
  const status: Partial<Record<GroupKey, GroupStatus>> = data ? computeStatus((faults ?? []).map((f) => ({ fault_key: f })), { [testId]: data }) : athlete?.groups ?? {};
  const stOf = (g: string) => { const k = groupKeyOf(g); return k ? status[k]?.status ?? null : null; };
  const weak = new Set([...limiterGroups(faults ?? [])].concat([...m.primary_groups, ...m.secondary_groups].filter((g) => stOf(g) === 'limiter').map((g) => g.split(' (')[0])));
  const strong = new Set([...m.primary_groups, ...m.secondary_groups].filter((g) => stOf(g) === 'strength').map((g) => g.split(' (')[0]));
  const shown = !!data || !!athlete;
  const groups = [
    ...m.primary_groups.map((g) => ({ g, role: 'primary' as const })),
    ...m.secondary_groups.map((g) => ({ g, role: 'secondary' as const })),
  ].map((x) => ({ ...x, tile: tileFor(m.map_key, x.g) }));
  return (
    <div className="flex flex-col gap-2">
      <button type="button" onClick={() => setBig(true)} className="block rounded-md overflow-hidden border border-[#00E5FF]/30 hover:border-[#00E5FF]/70 text-left" title="Open the muscle map">
        <LiveArt mapKey={m.map_key} src={m.image_path} alt={`${m.title} muscle map`} byTest={data ? { [testId]: data } : {}} pending={!data} />
      </button>
      {groups.some((x) => x.tile) && (
        <div className="grid gap-1.5 grid-cols-6">
          {groups.filter((x) => x.tile).map(({ g, role, tile }, i) => (
            <div key={g} className={`relative rounded-md overflow-hidden border transition-colors duration-700 ${!shown ? 'border-zinc-700' : weak.has(g.split(' (')[0]) ? 'border-red-500 proven-pulse-limiter' : strong.has(g.split(' (')[0]) ? 'border-[#2BFF88] proven-pulse-strength' : role === 'primary' ? 'border-[#FF7A00]/70 proven-pulse-primary' : 'border-[#00E5FF]/60 proven-pulse-secondary'}`} style={{ animationDelay: `${i * 0.25}s` }}>
              <Glowing src={`${tile}.webp`} alt={g} delay={i * 0.25} pending={!data} />
              {shown && weak.has(g.split(' (')[0]) && <span className="absolute top-0.5 left-0.5 right-0.5 text-center text-[8px] font-extrabold tracking-wider bg-red-600/90 text-white rounded-sm">LIMITER</span>}
              {shown && !weak.has(g.split(' (')[0]) && strong.has(g.split(' (')[0]) && <span className="absolute top-0.5 left-0.5 right-0.5 text-center text-[8px] font-extrabold tracking-wider bg-[#2BFF88] text-black rounded-sm">STRENGTH</span>}
              <div className={`px-1 py-0.5 text-[9px] font-bold uppercase tracking-wide text-center truncate ${!shown ? 'text-zinc-500' : weak.has(g.split(' (')[0]) ? 'text-red-300' : strong.has(g.split(' (')[0]) ? 'text-[#2BFF88]' : role === 'primary' ? 'text-[#FFB066]' : 'text-[#7FF3FF]'}`}>{g.split(' (')[0]}</div>
            </div>
          ))}
        </div>
      )}
      <div className="flex flex-wrap gap-1">
        {m.phases.map((p) => (
          <span key={p} className={`text-[10px] px-1.5 py-0.5 rounded-sm border ${data && m.focus_phases.includes(p) ? 'border-[#FF7A00]/70 text-[#FFB066] bg-[#FF7A00]/10' : 'border-zinc-800 text-zinc-500'}`}>{p}</span>
        ))}
      </div>
      {live.length > 0 && (
        <div className="flex flex-col gap-1 rounded-md border border-[#00E5FF]/30 bg-black/40 p-2">
          <div className="flex items-center gap-1.5 text-[9px] uppercase tracking-[0.16em] text-[#7FF3FF] font-bold"><span className="w-1.5 h-1.5 rounded-full bg-[#00E5FF] animate-pulse" /> Movement focus · this athlete</div>
          {live.map((f) => (
            <div key={f.label} className="flex items-center gap-2 text-[10px]">
              <span className="w-36 shrink-0 text-zinc-200 truncate">{f.label}</span>
              <span className="flex-1 h-2.5 rounded-full bg-zinc-800 overflow-hidden">
                <span className={`block h-full rounded-full proven-bar ${f.value >= 0.75 ? 'bg-emerald-400' : f.value >= 0.45 ? 'bg-[#FF7A00]' : 'bg-red-500'}`} style={{ width: `${Math.round(f.value * 100)}%` }} />
              </span>
              <span className="w-28 shrink-0 text-right text-zinc-400 truncate">{f.detail}</span>
            </div>
          ))}
          <div className="text-[9px] text-zinc-500">Green = strong · orange = developing · red = limiter. From this test’s measurements against PROVEN coaching standards.</div>
        </div>
      )}
      {!compact && !live.length && m.phase_focus.length > 0 && (
        <div className="flex flex-col gap-1">
          {m.phase_focus.map((f) => (
            <div key={f.label} className="flex items-center gap-2 text-[10px]">
              <span className="w-40 shrink-0 text-zinc-500 truncate">{f.label}</span>
              <span className="flex-1 h-2 rounded-full bg-zinc-800 overflow-hidden" title="No result yet" />
              <span className="w-24 shrink-0 text-right text-zinc-600">no result yet</span>
            </div>
          ))}
        </div>
      )}
      {big && (
        <div className="fixed inset-0 z-[100] bg-black/90 grid place-items-center p-4" onClick={() => setBig(false)}>
          <div className="w-full max-w-6xl"><LiveArt mapKey={m.map_key} src={m.image_path} alt={`${m.title} muscle map`} byTest={data ? { [testId]: data } : {}} pending={!data} className="rounded-lg overflow-hidden" /></div>
        </div>
      )}
    </div>
  );
}

// ── muscle groups for athlete cards (from the PROVEN muscle keys) ─────────
const GROUP_OF: Record<string, string> = {
  gluteus_maximus: 'Glutes', gluteus_medius: 'Glutes', tensor_fasciae_latae: 'Glutes',
  vastus_lateralis: 'Quadriceps', vastus_medialis: 'Quadriceps', rectus_femoris: 'Quadriceps',
  biceps_femoris: 'Hamstrings', semitendinosus: 'Hamstrings',
  adductor_longus_pectineus: 'Adductors', sartorius: 'Adductors',
  gastrocnemius: 'Calves', soleus: 'Calves', extensor_digitorum_longus: 'Calves',
  rectus_abdominis: 'Core', external_obliques: 'Core', thoracolumbar_fascia: 'Core', serratus_anterior: 'Core',
};
export function groupsFor(target: string[] = [], support: string[] = []): { name: string; role: 'primary' | 'secondary' }[] {
  const out: { name: string; role: 'primary' | 'secondary' }[] = [];
  for (const [list, role] of [[target, 'primary'], [support, 'secondary']] as const) {
    for (const m of list) {
      const g = GROUP_OF[m];
      if (g && !out.some((x) => x.name === g)) out.push({ name: g, role });
    }
  }
  return out;
}

/** Glowing muscle-group tiles from Coach Jafar's artwork. */
export function GroupTiles({ groups, mapKey = 'sprint-40yd' }: { groups: { name: string; role: 'primary' | 'secondary' }[]; mapKey?: string }) {
  const athlete = useMuscleStatus(useContext(MapAthlete));
  const items = groups.map((x) => ({ ...x, tile: tileFor(mapKey, x.name) })).filter((x) => x.tile);
  const stOf = (n: string) => { const k = groupKeyOf(n); return k ? athlete?.groups[k]?.status ?? null : null; };
  if (!items.length) return null;
  return (
    <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${Math.min(6, Math.max(3, items.length))}, minmax(0, 1fr))` }}>
      {items.map(({ name, role, tile }, i) => (
        <div key={name} className={`relative rounded-md overflow-hidden border ${stOf(name) === 'limiter' ? 'border-red-500 proven-pulse-limiter' : stOf(name) === 'strength' ? 'border-[#2BFF88] proven-pulse-strength' : role === 'primary' ? 'border-[#FF7A00]/70 proven-pulse-primary' : 'border-[#00E5FF]/60 proven-pulse-secondary'}`} style={{ animationDelay: `${i * 0.25}s` }}>
          <Glowing src={`${tile}.webp`} alt={name} delay={i * 0.25} />
          {stOf(name) && <span className={`absolute top-0.5 left-0.5 right-0.5 text-center text-[8px] font-extrabold tracking-wider rounded-sm ${stOf(name) === 'limiter' ? 'bg-red-600/90 text-white' : 'bg-[#2BFF88] text-black'}`}>{stOf(name) === 'limiter' ? 'LIMITER' : 'STRENGTH'}</span>}
          <div className={`px-1 py-0.5 text-[9px] font-bold uppercase tracking-wide text-center truncate ${stOf(name) === 'limiter' ? 'text-red-300' : stOf(name) === 'strength' ? 'text-[#2BFF88]' : role === 'primary' ? 'text-[#FFB066]' : 'text-[#7FF3FF]'}`}>{name}</div>
        </div>
      ))}
    </div>
  );
}

/** Phases of each artwork (from the built-in list). */
export const MAP_PHASES: Record<string, string[]> = Object.values(BUILT_IN_MAPS).reduce((acc, m) => { acc[m.map_key] ??= m.phases; return acc; }, {} as Record<string, string[]>);
export const MAP_TITLES: Record<string, string> = { 'sprint-40yd': '40-yard sprint', 'sprint-accel-decel': 'Acceleration → deceleration', 'drop-jump': 'Drop jump (RSI)', 'countermovement-jump': 'Countermovement jump', 'broad-jump': 'Broad jump' };

/** A drill on Coach Jafar's map: the artwork glowing, with the phase this drill trains lit. */
export function DrillMap({ mapKey, phase }: { mapKey: string; phase?: string | null }) {
  const phases = MAP_PHASES[mapKey];
  const [big, setBig] = useState(false);
  const results = useAthleteResults(useContext(MapAthlete));
  if (!phases) return null;
  const hit = phase ? phases.find((p) => p.toLowerCase() === phase.toLowerCase()) ?? phases.find((p) => p.toLowerCase().startsWith(phase.toLowerCase().split(' (')[0])) : null;
  return (
    <div className="flex flex-col gap-1.5">
      <button type="button" onClick={() => setBig(true)} className="block rounded-md overflow-hidden border border-[#00E5FF]/30 text-left">
        <LiveArt mapKey={mapKey} src={`maps/${mapKey}.webp`} alt={`${MAP_TITLES[mapKey] ?? mapKey} muscle map`} byTest={results} />
      </button>
      <div className="flex flex-wrap items-center gap-1">
        <span className="text-[9px] uppercase tracking-wider text-zinc-500 mr-1">Trains</span>
        {phases.map((p) => (
          <span key={p} className={`text-[10px] px-1.5 py-0.5 rounded-sm border ${p === hit ? 'border-[#FF7A00] text-white bg-[#FF7A00]/30 proven-pulse-primary' : 'border-zinc-800 text-zinc-500'}`}>{p}</span>
        ))}
      </div>
      {big && (
        <div className="fixed inset-0 z-[100] bg-black/90 grid place-items-center p-4" onClick={() => setBig(false)}>
          <div className="w-full max-w-6xl"><LiveArt mapKey={mapKey} src={`maps/${mapKey}.webp`} alt="" byTest={results} className="rounded-lg overflow-hidden" /></div>
        </div>
      )}
    </div>
  );
}

/** Which artwork a library drill sits on, from the faults it fixes (no AI needed for the library list). */
export function mapForFaults(faults: string[] = [], category = ''): { mapKey: string; phase: string } | null {
  const c = category.toLowerCase();
  if (/plyo|reactive|jump/.test(c) || faults.includes('long_contact')) return { mapKey: 'drop-jump', phase: 'Transition (amortization)' };
  if (faults.includes('popping_up') || /accel|start|sled|first_step/.test(c)) return { mapKey: 'sprint-40yd', phase: 'Acceleration (0–10 yd)' };
  if (faults.some((f) => ['overstride', 'low_knee_drive', 'backside_recovery', 'rhythm_break', 'arm_swing'].includes(f)) || /max|velocity|mechanics/.test(c)) return { mapKey: 'sprint-40yd', phase: 'Max velocity (20–30 yd)' };
  if (/decel|cod|agility/.test(c)) return { mapKey: 'sprint-accel-decel', phase: 'Braking' };
  if (/strength/.test(c)) return { mapKey: 'countermovement-jump', phase: 'Takeoff (concentric)' };
  return null; // no match: no map, never a default
}


// ── the artwork's own bars, driven by the athlete's results ─────────────────
// Each map has a "Movement demands / Phase focus" box with bars baked into the picture.
// These are their exact places (share of the image); the live bar is drawn on top of them.
type ArtBars = { x0: number; x1: number; rows: [number, number][] };
const ART_BARS: Record<string, ArtBars> = {
  'sprint-40yd': { x0: 1190 / 1755, x1: 1386 / 1755, rows: [[665, 686], [709, 730], [754, 775], [799, 820]].map(([a, b]) => [a / 896, b / 896] as [number, number]) },
  'sprint-accel-decel': { x0: 1149 / 1754, x1: 1342 / 1754, rows: [[663, 682], [708, 727], [752, 770], [794, 813]].map(([a, b]) => [a / 897, b / 897] as [number, number]) },
  'drop-jump': { x0: 1180 / 1754, x1: 1389 / 1754, rows: [[671, 692], [726, 747], [781, 802]].map(([a, b]) => [a / 896, b / 896] as [number, number]) },
  'countermovement-jump': { x0: 1152 / 1755, x1: 1380 / 1755, rows: [[670, 693], [727, 749], [784, 806]].map(([a, b]) => [a / 896, b / 896] as [number, number]) },
};
/** Which saved tests feed each artwork (first one with data wins, the rest fill gaps). */
const ART_TESTS: Record<string, string[]> = {
  'sprint-40yd': ['start10', 'fly20'], 'sprint-accel-decel': ['accelDecel', 'agility5105'], 'drop-jump': ['drop12', 'hops'], 'countermovement-jump': ['cmj'], 'broad-jump': ['broad'],
};
type Data = Record<string, number | null | undefined>;
/** Bar values in the artwork's order (null = no result yet for that bar). */
export function artBars(mapKey: string, byTest: Record<string, Data>): ({ value: number; detail: string } | null)[] {
  const pick = (ids: string[]) => Object.assign({}, ...[...ids].reverse().map((i) => byTest[i] ?? {})) as Data;
  const d = pick(ART_TESTS[mapKey] ?? []);
  const find = (label: string, test: string) => liveFocus(test, d).find((b) => b.label === label) ?? null;
  if (mapKey === 'sprint-40yd') return ['Acceleration (0–10 yd)', 'Transition (10–20 yd)', 'Max velocity (20–30 yd)', 'Speed maintenance (30–40 yd)'].map((l) => find(l, 'start10'));
  if (mapKey === 'drop-jump') return ['Eccentric (landing)', 'Amortization', 'Concentric (takeoff)'].map((l) => find(l, 'drop12'));
  if (mapKey === 'countermovement-jump') return ['Power production', 'Vertical force', 'Stretch-shortening cycle'].map((l) => find(l, 'cmj'));
  if (mapKey === 'sprint-accel-decel') {
    const sc2 = (v: number | null | undefined, worst: number, best: number) => (v == null || !Number.isFinite(v) ? null : Math.max(0.03, Math.min(1, (v - worst) / (best - worst))));
    const acc = sc2(d.leg1S, 1.9, 1.1) ?? sc2(d.entrySpeedMs, 4, 8.5);
    const top = sc2(d.entrySpeedMs, 4.5, 9.5);
    const brake = sc2(d.stopDistanceM, 5, 1.5) ?? sc2(d.plant1Ms, 450, 180);
    const decel = sc2(d.peakDecelMs2, 2, 9) ?? sc2(d.plant2Ms, 450, 180);
    return [
      acc == null ? null : { value: acc, detail: d.leg1S != null ? `first 5 yd ${d.leg1S.toFixed(2)} s` : `${d.entrySpeedMs!.toFixed(2)} m/s at the 20` },
      top == null ? null : { value: top, detail: `${d.entrySpeedMs!.toFixed(2)} m/s` },
      brake == null ? null : { value: brake, detail: d.stopDistanceM != null ? `stopped in ${d.stopDistanceM.toFixed(1)} m` : `plant ${Math.round(d.plant1Ms!)} ms` },
      decel == null ? null : { value: decel, detail: d.peakDecelMs2 != null ? `${d.peakDecelMs2.toFixed(1)} m/s² peak` : `plant ${Math.round(d.plant2Ms!)} ms` },
    ];
  }
  return [];
}

/** The athlete whose results drive the maps on the cards below (set by the screen showing them). */
export const MapAthlete = createContext<string | null>(null);
const resultsCache = new Map<string, Promise<Record<string, Data>>>();
/** Latest saved value of every measurement, per test, for one athlete. */
export function athleteResults(athleteId: string): Promise<Record<string, Data>> {
  if (!resultsCache.has(athleteId)) {
    resultsCache.set(athleteId, (async () => {
      if (!sb) return {};
      const { data } = await sb.from('proven_measurements').select('exercise_key, metric, value, measured_at, attempt:proven_assessment_attempts(is_best)').eq('athlete_id', athleteId).order('measured_at', { ascending: false }).limit(2000);
      const out: Record<string, Data> = {};
      for (const r of bestOnly(data)) { const t = (out[r.exercise_key] ??= {}); if (t[r.metric] === undefined) t[r.metric] = Number(r.value); }
      return out;
    })());
    setTimeout(() => resultsCache.delete(athleteId), 60_000);
  }
  return resultsCache.get(athleteId)!;
}
export function useAthleteResults(athleteId: string | null): Record<string, Data> | null {
  const [r, setR] = useState<Record<string, Data> | null>(null);
  useEffect(() => { if (!athleteId) { setR(null); return; } let live = true; void athleteResults(athleteId).then((x) => live && setR(x)); return () => { live = false; }; }, [athleteId]);
  return r;
}

/** Artwork with glowing muscles and its demand bars filled from the athlete's own results.
 *  No result yet (byTest given but empty) = grey muscles and empty bars; they fill in once the test is done.
 *  Tap a bar to see the number behind it. */
export function LiveArt({ mapKey, src, alt, byTest, className = '', pending: forced }: { mapKey: string; src: string; alt: string; byTest: Record<string, Data> | null; className?: string; pending?: boolean }) {
  const box = ART_BARS[mapKey];
  const bars = box && byTest ? artBars(mapKey, byTest) : [];
  const hasData = byTest ? (ART_TESTS[mapKey] ?? []).some((t) => byTest[t] && Object.keys(byTest[t]).length) : false;
  const pending = forced ?? (byTest !== null && !hasData);
  const [info, setInfo] = useState<string | null>(null);
  const labels = { 'sprint-40yd': ['Acceleration (0–10 yd)', 'Transition (10–20 yd)', 'Max velocity (20–30 yd)', 'Speed maintenance (30–40 yd)'], 'drop-jump': ['Eccentric (landing)', 'Amortization', 'Concentric (takeoff)'], 'countermovement-jump': ['Power production', 'Vertical force', 'Stretch-shortening cycle'], 'sprint-accel-decel': ['Acceleration', 'Max velocity', 'Braking', 'Deceleration'] }[mapKey] ?? [];
  return (
    <span className={`relative block ${className}`}>
      <Glowing src={src} alt={alt} pending={pending} />
      {box && (pending || bars.some(Boolean)) && box.rows.map(([y0, y1], i) => {
        const b = pending ? null : bars[i];
        const tone = !b ? '' : b.value >= 0.75 ? 'from-[#4ADE80] to-[#16A34A]' : b.value >= 0.45 ? 'from-[#FFB020] to-[#FF7A00]' : 'from-[#F87171] to-[#DC2626]';
        return (
          <span key={i} role="button" tabIndex={0} title={b ? `${labels[i] ?? ''}: ${b.detail}` : 'No result yet'}
            onClick={(e) => { e.stopPropagation(); setInfo(b ? `${labels[i] ?? 'Bar'} — ${b.detail} (${Math.round(b.value * 100)}% of the PROVEN elite standard)` : `${labels[i] ?? 'Bar'} — no result yet: fills in when the test is done`); }}
            className="absolute rounded-full overflow-hidden bg-[#3E3C3D] cursor-pointer hover:ring-1 hover:ring-white/60"
            style={{ left: `${box.x0 * 100}%`, width: `${(box.x1 - box.x0) * 100}%`, top: `${y0 * 100}%`, height: `${(y1 - y0) * 100}%` }}>
            {b && (
              <span className={`absolute inset-y-0 left-0 rounded-full bg-gradient-to-r ${tone} proven-bar ${b.value < 0.45 ? 'proven-art-limiter' : ''}`} style={{ width: `${Math.round(b.value * 100)}%`, animationDelay: `${0.6 + i * 0.18}s` }}>
                <span className="absolute inset-y-0 w-1/3 bg-gradient-to-r from-transparent via-white/45 to-transparent proven-art-sweep" style={{ animationDelay: `${1.6 + i * 0.4}s` }} />
              </span>
            )}
          </span>
        );
      })}
      {pending && <span className="absolute left-2 top-2 px-2 py-0.5 rounded bg-black/75 border border-white/15 text-[9px] sm:text-[11px] font-bold text-zinc-200">Not tested yet · colours fill in when the test is done</span>}
      {info && <span onClick={(e) => { e.stopPropagation(); setInfo(null); }} className="absolute left-2 right-2 bottom-2 px-2 py-1 rounded bg-black/85 border border-[#00E5FF]/50 text-[10px] sm:text-[12px] text-white">{info} <span className="text-zinc-400">✕</span></span>}
    </span>
  );
}
