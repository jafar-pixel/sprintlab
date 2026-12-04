// Muscle maps for each assessment test — Coach Jafar's artwork (frontend/public/maps),
// listed in the database (proven_test_maps). The built-in list below is the same data,
// used until/unless the database table is there.

import { useEffect, useState } from 'react';
import { sb } from './cloud';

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

/** Image address from any page of the app (Assessment at /, athlete app at /athlete/). */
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
export function Glowing({ src, alt, className = '', delay = 0 }: { src: string; alt: string; className?: string; delay?: number }) {
  return (
    <span className={`relative block ${className}`}>
      <img src={mapUrl(src)} alt={alt} className="block w-full h-auto" loading="lazy" />
      <img src={mapUrl(glowOf(src))} alt="" aria-hidden className="proven-muscle-glow absolute inset-0 w-full h-full pointer-events-none" style={{ animationDelay: `${delay}s` }} loading="lazy" />
    </span>
  );
}

/** The test's muscle map: artwork with glowing muscles, the muscle groups it works, phases and demands. */
export function TestMapView({ testId, compact = false }: { testId: string; compact?: boolean }) {
  const m = useTestMap(testId);
  const [big, setBig] = useState(false);
  if (!m) return null;
  const groups = [
    ...m.primary_groups.map((g) => ({ g, role: 'primary' as const })),
    ...m.secondary_groups.map((g) => ({ g, role: 'secondary' as const })),
  ].map((x) => ({ ...x, tile: tileFor(m.map_key, x.g) }));
  return (
    <div className="flex flex-col gap-2">
      <button type="button" onClick={() => setBig(true)} className="block rounded-md overflow-hidden border border-[#00E5FF]/30 hover:border-[#00E5FF]/70 text-left" title="Open the muscle map">
        <Glowing src={m.image_path} alt={`${m.title} muscle map`} />
      </button>
      {groups.some((x) => x.tile) && (
        <div className="grid gap-1.5 grid-cols-6">
          {groups.filter((x) => x.tile).map(({ g, role, tile }, i) => (
            <div key={g} className={`rounded-md overflow-hidden border ${role === 'primary' ? 'border-[#FF7A00]/70 proven-pulse-primary' : 'border-[#00E5FF]/60 proven-pulse-secondary'}`} style={{ animationDelay: `${i * 0.25}s` }}>
              <Glowing src={`${tile}.webp`} alt={g} delay={i * 0.25} />
              <div className={`px-1 py-0.5 text-[9px] font-bold uppercase tracking-wide text-center truncate ${role === 'primary' ? 'text-[#FFB066]' : 'text-[#7FF3FF]'}`}>{g.split(' (')[0]}</div>
            </div>
          ))}
        </div>
      )}
      <div className="flex flex-wrap gap-1">
        {m.phases.map((p) => (
          <span key={p} className={`text-[10px] px-1.5 py-0.5 rounded-sm border ${m.focus_phases.includes(p) ? 'border-[#FF7A00]/70 text-[#FFB066] bg-[#FF7A00]/10' : 'border-zinc-800 text-zinc-500'}`}>{p}</span>
        ))}
      </div>
      {!compact && m.phase_focus.length > 0 && (
        <div className="flex flex-col gap-1">
          {m.phase_focus.map((f) => (
            <div key={f.label} className="flex items-center gap-2 text-[10px]">
              <span className="w-40 shrink-0 text-zinc-300 truncate">{f.label}</span>
              <span className="flex-1 h-2 rounded-full bg-zinc-800 overflow-hidden"><span className="block h-full rounded-full bg-[#FF7A00] proven-bar" style={{ width: `${Math.round(f.value * 100)}%` }} /></span>
            </div>
          ))}
        </div>
      )}
      {big && (
        <div className="fixed inset-0 z-[100] bg-black/90 grid place-items-center p-4" onClick={() => setBig(false)}>
          <div className="w-full max-w-6xl"><Glowing src={m.image_path} alt={`${m.title} muscle map`} className="rounded-lg overflow-hidden" /></div>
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
  const items = groups.map((x) => ({ ...x, tile: tileFor(mapKey, x.name) })).filter((x) => x.tile);
  if (!items.length) return null;
  return (
    <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${Math.min(6, Math.max(3, items.length))}, minmax(0, 1fr))` }}>
      {items.map(({ name, role, tile }, i) => (
        <div key={name} className={`rounded-md overflow-hidden border ${role === 'primary' ? 'border-[#FF7A00]/70 proven-pulse-primary' : 'border-[#00E5FF]/60 proven-pulse-secondary'}`} style={{ animationDelay: `${i * 0.25}s` }}>
          <Glowing src={`${tile}.webp`} alt={name} delay={i * 0.25} />
          <div className={`px-1 py-0.5 text-[9px] font-bold uppercase tracking-wide text-center truncate ${role === 'primary' ? 'text-[#FFB066]' : 'text-[#7FF3FF]'}`}>{name}</div>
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
  if (!phases) return null;
  const hit = phase ? phases.find((p) => p.toLowerCase() === phase.toLowerCase()) ?? phases.find((p) => p.toLowerCase().startsWith(phase.toLowerCase().split(' (')[0])) : null;
  return (
    <div className="flex flex-col gap-1.5">
      <button type="button" onClick={() => setBig(true)} className="block rounded-md overflow-hidden border border-[#00E5FF]/30 text-left">
        <Glowing src={`maps/${mapKey}.webp`} alt={`${MAP_TITLES[mapKey] ?? mapKey} muscle map`} />
      </button>
      <div className="flex flex-wrap items-center gap-1">
        <span className="text-[9px] uppercase tracking-wider text-zinc-500 mr-1">Trains</span>
        {phases.map((p) => (
          <span key={p} className={`text-[10px] px-1.5 py-0.5 rounded-sm border ${p === hit ? 'border-[#FF7A00] text-white bg-[#FF7A00]/30 proven-pulse-primary' : 'border-zinc-800 text-zinc-500'}`}>{p}</span>
        ))}
      </div>
      {big && (
        <div className="fixed inset-0 z-[100] bg-black/90 grid place-items-center p-4" onClick={() => setBig(false)}>
          <div className="w-full max-w-6xl"><Glowing src={`maps/${mapKey}.webp`} alt="" className="rounded-lg overflow-hidden" /></div>
        </div>
      )}
    </div>
  );
}

/** Which artwork a library drill sits on, from the faults it fixes (no AI needed for the library list). */
export function mapForFaults(faults: string[] = [], category = ''): { mapKey: string; phase: string } {
  const c = category.toLowerCase();
  if (/plyo|reactive|jump/.test(c) || faults.includes('long_contact')) return { mapKey: 'drop-jump', phase: 'Transition (amortization)' };
  if (faults.includes('popping_up') || /accel|start|sled|first_step/.test(c)) return { mapKey: 'sprint-40yd', phase: 'Acceleration (0–10 yd)' };
  if (faults.some((f) => ['overstride', 'low_knee_drive', 'backside_recovery', 'rhythm_break', 'arm_swing'].includes(f)) || /max|velocity|mechanics/.test(c)) return { mapKey: 'sprint-40yd', phase: 'Max velocity (20–30 yd)' };
  if (/decel|cod|agility/.test(c)) return { mapKey: 'sprint-accel-decel', phase: 'Braking' };
  if (/strength/.test(c)) return { mapKey: 'countermovement-jump', phase: 'Takeoff (concentric)' };
  return { mapKey: 'sprint-40yd', phase: 'Acceleration (0–10 yd)' };
}
