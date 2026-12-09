// Test Setups: the field rules from "PROVEN Measurement Rules v1", as data the app measures against.
// Positions are in the test's own unit, measured from the test's origin (start / takeoff / zone start).
// `originM` places that origin on the calibrated lane (metres from the lane's 0 cone).

export type SetupUnit = 'yd' | 'm' | 'ft';
export type SetupKind = 'sprint' | 'accelDecel' | 'fly' | 'cod' | 'broad' | 'contBroad' | 'vertical' | 'walk' | 'screen';
export type MarkKind = 'start' | 'split' | 'finish' | 'turn' | 'brake' | 'stop' | 'takeoff' | 'runin';

export interface SetupMark { at: number; label: string; kind: MarkKind }
export interface SetupZone { from: number; to: number; color: string; label?: string }
export interface SetupCamera { name: string; from: number; to: number; at: number }
export interface TestSetup {
  id: string; name: string; kind: SetupKind; unit: SetupUnit;
  originM: number;          // where the test's 0 sits on the calibrated lane (m)
  length: number;           // in unit
  labelEvery: number; tickEvery: number; // grid: numbered line every …, small tick every … (unit)
  marks: SetupMark[]; zones: SetupZone[]; cameras: SetupCamera[];
  attempts: string; best: string; invalid: string[];
  drills: string[];         // clip test keys this setup applies to
  screen?: 'scr_ohs' | 'scr_sls' | 'scr_hip' | 'scr_wall' | 'scr_ankle';
}

export const UNIT_M: Record<SetupUnit, number> = { yd: 0.9144, m: 1, ft: 0.3048 };
export const toMeters = (s: TestSetup, v: number) => s.originM + v * UNIT_M[s.unit];
export const fromMeters = (s: TestSetup, m: number) => (m - s.originM) / UNIT_M[s.unit];

const C = { cyan: '#00E5FF', amber: '#FFB020', purple: '#AA78FF', green: '#34C759', red: '#FF3B30', lime: '#A3E635' };
const tens = (n: number, cols = [C.cyan, C.amber, C.purple, C.green]): SetupZone[] => Array.from({ length: n }, (_, i) => ({ from: i * 10, to: i * 10 + 10, color: cols[i % cols.length] }));
const cams = (n: number, len = 10, first = 0): SetupCamera[] => Array.from({ length: n }, (_, i) => ({ name: `Camera ${i + 1}`, from: first + i * len, to: first + (i + 1) * len, at: first + i * len + len / 2 }));

export const SETUPS: TestSetup[] = [
  {
    id: 'yd40', name: '40 yd dash · 10 yd splits', kind: 'sprint', unit: 'yd', originM: 0, length: 40, labelEvery: 1, tickEvery: 0.5,
    marks: [{ at: 0, label: 'START', kind: 'start' }, { at: 10, label: '10', kind: 'split' }, { at: 10.936, label: '10 m', kind: 'split' }, { at: 20, label: '20', kind: 'split' }, { at: 30, label: '30', kind: 'split' }, { at: 40, label: 'FINISH', kind: 'finish' }],
    zones: tens(4), cameras: cams(4),
    attempts: '3 trials, 5 min rest', best: 'Lowest valid 40 yd time; its splits come from the same trial',
    invalid: ['Moving before the start (no still set)', 'Leaves the lane', 'A split mark not seen'], drills: ['start10'],
  },
  {
    id: 'accel30yd', name: 'Acceleration 0–30 yd', kind: 'sprint', unit: 'yd', originM: 0, length: 30, labelEvery: 1, tickEvery: 0.5,
    marks: [{ at: 0, label: 'START', kind: 'start' }, { at: 10, label: '10', kind: 'split' }, { at: 20, label: '20', kind: 'split' }, { at: 30, label: 'FINISH', kind: 'finish' }],
    zones: tens(3), cameras: cams(3),
    attempts: '3 trials, 3 min rest', best: 'Fastest 0–10 split; step data from that trial', invalid: ['Moving before the start', 'Leaves the lane'], drills: [],
  },
  {
    id: 'accel30m', name: 'Acceleration 0–30 m (block or standing)', kind: 'sprint', unit: 'm', originM: 0, length: 30, labelEvery: 1, tickEvery: 0.5,
    marks: [{ at: 0, label: 'START', kind: 'start' }, { at: 10, label: '10 m', kind: 'split' }, { at: 20, label: '20 m', kind: 'split' }, { at: 30, label: 'FINISH', kind: 'finish' }],
    zones: tens(3), cameras: cams(3),
    attempts: '3 trials, 3 min rest', best: 'Fastest 0–10 m split; step data from that trial', invalid: ['Moving before the start', 'Leaves the lane'], drills: [],
  },
  {
    id: 'accelDecel', name: 'Accel to decel (stop within 5)', kind: 'accelDecel', unit: 'yd', originM: 0, length: 15, labelEvery: 1, tickEvery: 0.5,
    marks: [{ at: 0, label: 'START', kind: 'start' }, { at: 10, label: 'BRAKE LINE', kind: 'brake' }, { at: 15, label: 'STOP BY', kind: 'stop' }],
    zones: [{ from: 0, to: 10, color: C.cyan, label: 'accelerate' }, { from: 10, to: 15, color: C.red, label: 'brake' }],
    cameras: [{ name: 'Camera 1', from: 0, to: 10, at: 5 }, { name: 'Camera 2', from: 5, to: 15, at: 10 }],
    attempts: '3 trials, 3 min rest', best: 'Shortest valid stopping distance among trials within 0.3 m/s of the fastest entry speed',
    invalid: ['Stop point past 15 yd', 'Braking before 10 yd', 'A step backward or a fall'], drills: ['accelDecel'],
  },
  {
    id: 'fly30', name: '30 m fly (20 m run-in)', kind: 'fly', unit: 'm', originM: 20, length: 30, labelEvery: 1, tickEvery: 0.5,
    marks: [{ at: -20, label: 'RUN-IN', kind: 'runin' }, { at: 0, label: 'GATE 1', kind: 'start' }, { at: 10, label: '10 m', kind: 'split' }, { at: 20, label: '20 m', kind: 'split' }, { at: 30, label: 'FINISH', kind: 'finish' }],
    zones: tens(3, [C.cyan, C.amber, C.purple]), cameras: cams(3),
    attempts: '3 trials, 5 min rest', best: 'Lowest valid fly time',
    invalid: ['Run-in not recorded', 'Slowing in the zone (last split over 5% slower than the fastest)'], drills: ['fly20'],
  },
  {
    id: 'cod5105', name: '5-10-5', kind: 'cod', unit: 'yd', originM: 0, length: 10, labelEvery: 1, tickEvery: 0.5,
    marks: [{ at: 0, label: 'TURN', kind: 'turn' }, { at: 5, label: 'START / FINISH', kind: 'start' }, { at: 10, label: 'TURN', kind: 'turn' }],
    zones: [{ from: 0, to: 5, color: C.amber }, { from: 5, to: 10, color: C.cyan }], cameras: [{ name: 'Camera 1', from: 0, to: 10, at: 5 }],
    attempts: '2 sets × 2 trials (right first, left first), 3 min rest', best: 'Lowest valid time in each direction',
    invalid: ['No hand touch at a turn line', 'False start', 'Leaves the lane'], drills: ['agility5105'],
  },
  {
    id: 'broad', name: 'Broad jump', kind: 'broad', unit: 'ft', originM: 3 * 0.9144, length: 12, labelEvery: 1, tickEvery: 0.25,
    marks: [{ at: 0, label: 'TAKEOFF', kind: 'takeoff' }],
    zones: [{ from: 0, to: 6, color: C.cyan }, { from: 6, to: 8, color: C.amber }, { from: 8, to: 10, color: C.green }, { from: 10, to: 12, color: C.purple }],
    cameras: [{ name: 'Camera 1', from: -9, to: 21, at: 6 }],
    attempts: '3 trials, 2 min rest', best: 'Longest valid distance',
    invalid: ['Toes over the line at takeoff', 'A step, hop or hand down after landing (hold about 1 s)'], drills: ['broad'],
  },
  {
    id: 'contBroad', name: 'Continuous broad jump (3 jumps)', kind: 'contBroad', unit: 'ft', originM: 0, length: 60, labelEvery: 5, tickEvery: 0.5,
    marks: [{ at: 0, label: 'START', kind: 'start' }],
    zones: Array.from({ length: 12 }, (_, i) => ({ from: i * 5, to: i * 5 + 5, color: i < 6 ? C.cyan : C.amber })),
    cameras: [{ name: 'Camera 1', from: 0, to: 30, at: 15 }, { name: 'Camera 2', from: 30, to: 60, at: 45 }],
    attempts: '2 trials, 3 min rest', best: 'Longest valid total distance',
    invalid: ['An extra step or hop between jumps', 'A pause over 1 s', 'Final landing not held'], drills: [],
  },
  {
    id: 'walk10', name: 'Body Check · 10 m walk / jog', kind: 'walk', unit: 'm', originM: 0, length: 10, labelEvery: 1, tickEvery: 0.5,
    marks: [{ at: 0, label: 'START', kind: 'start' }, { at: 5, label: '5 m', kind: 'split' }, { at: 10, label: 'END', kind: 'finish' }],
    zones: [{ from: 0, to: 10, color: C.lime }], cameras: [{ name: 'Camera 1', from: 0, to: 10, at: 5 }],
    attempts: '1 walk, 1 jog', best: '—', invalid: ['Not at steady pace through the 10 m (start 2 m before 0, finish 2 m past 10)'], drills: ['body'],
  },
];


const screen = (id: TestSetup['screen'] & string, name: string, attempts: string, invalid: string[]): TestSetup => ({
  id, name: `Screen · ${name}`, kind: 'screen', unit: 'm', originM: 0, length: 0, labelEvery: 1, tickEvery: 1,
  marks: [], zones: [], cameras: [{ name: 'Camera 1', from: 0, to: 0, at: 0 }], attempts, best: 'Every rep scored pass or fail', invalid, drills: [id], screen: id,
});
SETUPS.push(
  screen('scr_ohs', 'Overhead squat', '3 reps; front and side views', ['Fewer than 3 reps (incomplete)']),
  screen('scr_sls', 'Single-leg squat', '3 reps per leg; front and side views', ['Fewer than 3 reps per leg (incomplete)']),
  screen('scr_hip', 'Hip flexion knee raise', '3 per side; front and side views', ['Fewer than 3 per side (incomplete)']),
  screen('scr_wall', 'Wall drill (sprint position)', '3 per side; side view', ['Fewer than 3 per side (incomplete)']),
  screen('scr_ankle', 'Knee-to-wall ankle mobility', '3 per side; side view', ['Fewer than 3 per side (incomplete)']),
);

export const setupById = (id: string | null | undefined) => SETUPS.find((s) => s.id === id) ?? null;
export const setupForDrill = (drill: string | null | undefined) => SETUPS.find((s) => drill && s.drills.includes(drill)) ?? null;
/** Vertical jumps have no grid: they are measured from flight time. */
export const NO_GRID = new Set(['cmj', 'drop12', 'hops']);

/** The camera of the setup whose section best matches the calibrated span (metres). */
export function cameraFor(s: TestSetup, spanM: [number, number]): SetupCamera | null {
  const a = fromMeters(s, spanM[0]), b = fromMeters(s, spanM[1]);
  let best: SetupCamera | null = null, ov = 0;
  for (const c of s.cameras) {
    const o = Math.min(b, c.to) - Math.max(a, c.from);
    if (o > ov) { ov = o; best = c; }
  }
  return best;
}

export const fmtUnit = (s: TestSetup, v: number) => (s.unit === 'ft' ? `${Math.floor(v + 1e-6)}′${Math.round((v - Math.floor(v + 1e-6)) * 12)}″` : `${+v.toFixed(2)} ${s.unit}`);
