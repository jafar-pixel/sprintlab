// PROVEN assessment battery: the tests the Flow can run, and how each one is
// set up on the fixed test station (markers on real yard lines, cameras never move).

export const YARD_M = 0.9144;

export type CameraId = 'camA' | 'camB' | 'camJ';

export const CAMERAS: Record<CameraId, { label: string; where: string }> = {
  camA: { label: 'Cam A', where: 'side-on at the 5-yd line (sees 0–10 yd)' },
  camB: { label: 'Cam B', where: 'side-on at the 20-yd line (sees 15–25 yd)' },
  camJ: { label: 'Cam J', where: 'jump station camera, side-on (Chronojump mat for checks)' },
};

export type JumpKind = 'cmj' | 'drop' | 'hops' | 'broad';

export interface BatteryTest {
  id: string;
  /** sprint = SprintLab timing lines; jump = PROVEN jump engine (Kinemotion). */
  /** sprint = SprintLab timing lines; cod = change of direction (raw pose); jump = jump engine. */
  kind: 'sprint' | 'cod' | 'jump' | 'body';
  jump?: JumpKind;
  name: string;
  short: string;
  camera: CameraId;
  /** SprintLab timing mode this test uses. */
  mode: 'static' | 'flying';
  /** Yard lines the camera's two poles sit on: [start/entry, finish/exit]. */
  lines: [number, number];
  /** What the report gives the coach. */
  measures: string[];
  /** false = listed in the battery but its analysis module is not built yet. */
  available: boolean;
  /** Listed, but off until the coach switches it on for an assessment. */
  optional?: boolean;
}

const TESTS: BatteryTest[] = [
  {
    id: 'body',
    kind: 'body',
    name: 'Body Check · height, squat, balance, gait',
    short: 'Body Check',
    camera: 'camJ',
    mode: 'static',
    lines: [0, 0],
    measures: [
      'Height from the video vs the profile; leg, thigh/shin, torso and arm proportions; posture',
      'Overhead squat ×3: depth, trunk lean, shin angle (ankle mobility), knees caving in, left vs right',
      'Single-leg balance each side: hold time, sway, hip drop; walk/jog: cadence, step symmetry, step length',
    ],
    available: true,
    optional: true,
  },
  {
    id: 'cmj',
    kind: 'jump',
    jump: 'cmj',
    name: 'Vertical jump (countermovement)',
    short: 'Vertical',
    camera: 'camJ',
    mode: 'static',
    lines: [0, 0],
    measures: ['Jump height from flight time', 'Countermovement and push-off times'],
    available: true,
  },
  {
    id: 'drop12',
    kind: 'jump',
    jump: 'drop',
    name: 'Drop jump · 12 in box',
    short: 'Drop jump',
    camera: 'camJ',
    mode: 'static',
    lines: [0, 0],
    measures: ['Ground contact time', 'Jump height from flight time', 'RSI (height ÷ contact time)'],
    available: true,
  },
  {
    id: 'hops',
    kind: 'jump',
    jump: 'hops',
    name: 'Repeated hops · RSI',
    short: 'Hops',
    camera: 'camJ',
    mode: 'static',
    lines: [0, 0],
    measures: ['Rep count', 'Contact time, height and RSI for every hop', 'Best and average RSI'],
    available: true,
  },
  {
    id: 'broad',
    kind: 'jump',
    jump: 'broad',
    name: 'Broad jump',
    short: 'Broad',
    camera: 'camJ',
    mode: 'static',
    lines: [0, 0],
    measures: ['Distance, toe at take-off to heel at landing', 'Flight time'],
    available: true,
  },
  {
    id: 'agility5105',
    kind: 'cod',
    name: '5-10-5 agility',
    short: '5-10-5',
    camera: 'camA',
    mode: 'static',
    lines: [0, 10],
    measures: ['Total time and each leg', 'Plant-foot contact at both turns', 'Line reach at each turn'],
    available: true,
  },
  {
    id: 'accelDecel',
    kind: 'cod',
    name: '10-yd accel to decel (stop within 5)',
    short: 'Accel–Decel',
    camera: 'camB',
    mode: 'static',
    lines: [15, 25],
    measures: ['Speed at the 20-yd line', 'Stopping distance and time to stop (within 5 yd)', 'Braking steps and peak deceleration'],
    available: true,
  },
  {
    id: 'start10',
    kind: 'sprint',
    name: '40 yd dash · splits 0–10–20–30–40',
    short: '40 yd',
    camera: 'camA',
    mode: 'static',
    lines: [0, 10],
    measures: [
      '40 time from the start gate (first movement) to the 40',
      'Every split 0–10, 10–20, 20–30, 30–40: time, speed, steps, step frequency',
      'Cam A: first step length and contact, shin and torso angle at first touchdown',
    ],
    available: true,
  },
  {
    id: 'fly20',
    kind: 'sprint',
    name: '30 m fly · splits 0–10–20–30 m',
    short: '30 m fly',
    camera: 'camB',
    mode: 'flying',
    lines: [15, 25],
    measures: [
      '30 m fly time and every 10 m split from the camera gates',
      'Steps, step frequency and contact time per split',
      'Top speed; max-velocity mechanics from Cam B',
    ],
    available: true,
  },
];

// Default station order (protocol v1.0, approved workbook): jumps fresh first, then speed, then change of direction.
// The coach can change it per athlete (age, readiness, fatigue, equipment) by switching tests off at check-in.
const ORDER = ['body', 'cmj', 'broad', 'hops', 'drop12', 'start10', 'fly20', 'accelDecel', 'agility5105'];
export const BATTERY: BatteryTest[] = ORDER.map((id) => TESTS.find((t) => t.id === id)!).concat(TESTS.filter((t) => !ORDER.includes(t.id)));

export const testById = (id: string) => BATTERY.find((t) => t.id === id) ?? BATTERY[0];

export const yardsToMeters = (yd: number) => +(yd * YARD_M).toFixed(3);

/** Test families, each with its own PROVEN colour. */
export type Family = 'body' | 'jump' | 'cod' | 'sprint';
export const FAMILY: Record<Family, { name: string; color: string; text: string; bg: string; border: string }> = {
  body: { name: 'Body Check', color: '#A3E635', text: 'text-lime-400', bg: 'bg-lime-400', border: 'border-lime-400' },
  jump: { name: 'Jumps', color: '#00E5FF', text: 'text-proven-cyan', bg: 'bg-proven-cyan', border: 'border-proven-cyan' },
  cod: { name: 'Change of direction', color: '#FF7A00', text: 'text-proven-orange', bg: 'bg-proven-orange', border: 'border-proven-orange' },
  sprint: { name: 'Speed', color: '#2D7BFF', text: 'text-proven', bg: 'bg-proven', border: 'border-proven' },
};
export const familyOf = (t: BatteryTest): Family => (t.kind === 'body' ? 'body' : t.kind === 'jump' ? 'jump' : t.kind === 'cod' ? 'cod' : 'sprint');
