// Per-drill card content beyond the library: a one-line description, the key coaching cues
// (title + cue) and the progression labels. Drills without cues show their limiter cues.
export interface DrillExtra {
  desc?: string;
  cues?: [string, string][];
  /** Base · Main Drill · Advanced labels (otherwise the library's easier / harder drills). */
  base?: string;
  advanced?: string;
}
export const DRILL_EXTRAS: Record<string, DrillExtra> = {
  'block-30m-acceleration': {
    desc: 'Explosive start and linear acceleration from a static block position.',
    cues: [
      ['Setup', 'Blocks set, feet firm, hips above shoulders.'],
      ['First Step', 'Push hard into the blocks, powerful drive.'],
      ['Forward Lean', 'Maintain a strong, low angle (≈ 35–45°).'],
      ['Arm Action', 'Explosive, opposite arm to knee.'],
      ['Projection', 'Step through and rise smoothly.'],
      ['Acceleration', 'Increase stride length and frequency through 30 m.'],
    ],
    base: 'Block Start + 10 m',
    advanced: 'Timed Rep + Split Analysis',
  },
};
