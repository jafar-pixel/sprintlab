// PROVEN assessment battery: the tests the Flow can run, and how each one is
// set up on the fixed test station (markers on real yard lines, cameras never move).

export const YARD_M = 0.9144;

export type CameraId = 'camA' | 'camB' | 'camJ';

export const CAMERAS: Record<CameraId, { label: string; where: string }> = {
  camA: { label: 'Cam A', where: 'side-on at the 5-yd line (sees 0–10 yd)' },
  camB: { label: 'Cam B', where: 'side-on at the 20-yd line (sees 15–25 yd)' },
  camJ: { label: 'Cam J', where: 'jump station camera' },
};

export interface BatteryTest {
  id: string;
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

export const BATTERY: BatteryTest[] = [
  {
    id: 'start10',
    name: '40 yd · Start (0–10 yd)',
    short: 'Start 0–10',
    camera: 'camA',
    mode: 'static',
    lines: [0, 10],
    measures: [
      '0–10 yd time from first movement',
      'First step length and first contact time',
      'Shin and torso angle at first touchdown (projection)',
      'Steps, contact time, step length and frequency',
    ],
    available: true,
  },
  {
    id: 'fly20',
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
  {
    id: 'accelDecel',
    name: '10-yd accel to decel (stop within 5)',
    short: 'Accel–Decel',
    camera: 'camB',
    mode: 'static',
    lines: [15, 25],
    measures: ['Stopping distance, time to stop, braking steps'],
    available: false,
  },
  {
    id: 'agility5105',
    name: '5-10-5 agility',
    short: '5-10-5',
    camera: 'camA',
    mode: 'static',
    lines: [0, 10],
    measures: ['Total time, leg times, plant contact times'],
    available: false,
  },
  {
    id: 'jumps',
    name: 'Jumps: vertical, drop jump (12 in), hops, broad',
    short: 'Jumps',
    camera: 'camJ',
    mode: 'static',
    lines: [0, 0],
    measures: ['Jump height, contact time, RSI, rep count'],
    available: false,
  },
];

export const testById = (id: string) => BATTERY.find((t) => t.id === id) ?? BATTERY[0];

export const yardsToMeters = (yd: number) => +(yd * YARD_M).toFixed(3);
