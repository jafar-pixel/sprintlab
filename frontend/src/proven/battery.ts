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
  kind: 'sprint' | 'cod' | 'jump';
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
}

// Run order on test day: jumps first (fresh), then change of direction, then speed.
export const BATTERY: BatteryTest[] = [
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
      '0–10 yd from first movement (Cam A video)',
      '10–20, 20–30, 30–40 yd from the camera gates; 40 time and top-speed segment',
      'First step length and first contact time',
      'Shin and torso angle at first touchdown (projection)',
      'Steps, contact time, step length and frequency',
    ],
    available: true,
  },
  {
    id: 'fly20',
    kind: 'sprint',
    name: 'Flying 20 · Max velocity (15–25 yd)',
    short: 'Flying 20',
    camera: 'camB',
    mode: 'flying',
    lines: [15, 25],
    measures: [
      'Time and average velocity through 15–25 yd',
      'Contact time, flight time, step length and frequency at top speed',
    ],
    available: true,
  },
];

export const testById = (id: string) => BATTERY.find((t) => t.id === id) ?? BATTERY[0];

export const yardsToMeters = (yd: number) => +(yd * YARD_M).toFixed(3);
