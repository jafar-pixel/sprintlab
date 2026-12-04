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
  start10: { test_id: 'start10', map_key: 'sprint-accel-decel', title: '40 yd dash (start & acceleration)', image_path: 'maps/sprint-accel-decel.webp', phases: SPRINT_PHASES, focus_phases: ['Start', 'Acceleration', 'Max velocity'], ...SPRINT_GROUPS, phase_focus: SPRINT_FOCUS },
  fly20: { test_id: 'fly20', map_key: 'sprint-accel-decel', title: '30 m fly (max velocity)', image_path: 'maps/sprint-accel-decel.webp', phases: SPRINT_PHASES, focus_phases: ['Max velocity'], ...SPRINT_GROUPS, phase_focus: SPRINT_FOCUS },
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

const CHIP = { primary: 'bg-[#FF7A00]/15 text-[#FFB066] border-[#FF7A00]/50', secondary: 'bg-[#00E5FF]/10 text-[#7FF3FF] border-[#00E5FF]/40', stabilizer: 'bg-[#2D7BFF]/15 text-[#8DB6FF] border-[#2D7BFF]/50' };

/** The test's muscle map: the artwork, the phase strip (this test's phases lit), and its muscle groups. */
export function TestMapView({ testId, compact = false }: { testId: string; compact?: boolean }) {
  const m = useTestMap(testId);
  const [big, setBig] = useState(false);
  if (!m) return null;
  return (
    <div className="flex flex-col gap-1.5">
      <button type="button" onClick={() => setBig(true)} className="block rounded-md overflow-hidden border border-[#00E5FF]/30 hover:border-[#00E5FF]/70" title="Open the muscle map">
        <img src={mapUrl(m.image_path)} alt={`${m.title} muscle map`} className="w-full h-auto block" loading="lazy" />
      </button>
      <div className="flex flex-wrap gap-1">
        {m.phases.map((p) => (
          <span key={p} className={`text-[10px] px-1.5 py-0.5 rounded-sm border ${m.focus_phases.includes(p) ? 'border-[#FF7A00]/70 text-[#FFB066] bg-[#FF7A00]/10' : 'border-zinc-800 text-zinc-500'}`}>{p}</span>
        ))}
      </div>
      {!compact && (
        <div className="flex flex-wrap gap-1">
          {m.primary_groups.map((g) => <span key={g} className={`text-[10px] px-1.5 py-0.5 rounded-sm border ${CHIP.primary}`}>{g}</span>)}
          {m.secondary_groups.map((g) => <span key={g} className={`text-[10px] px-1.5 py-0.5 rounded-sm border ${CHIP.secondary}`}>{g}</span>)}
          {m.stabilizer_groups.map((g) => <span key={g} className={`text-[10px] px-1.5 py-0.5 rounded-sm border ${CHIP.stabilizer}`}>{g}</span>)}
        </div>
      )}
      {big && (
        <div className="fixed inset-0 z-[100] bg-black/90 grid place-items-center p-4" onClick={() => setBig(false)}>
          <img src={mapUrl(m.image_path)} alt={`${m.title} muscle map`} className="max-w-full max-h-full rounded-lg" />
        </div>
      )}
    </div>
  );
}
