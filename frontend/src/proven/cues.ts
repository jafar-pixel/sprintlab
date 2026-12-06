// What the coach says and checks at each step of an administered assessment.
// Kept as data, next to the protocol library, so it can move into proven_protocol_steps.

export interface StationCue {
  /** Camera and field setup, checked off before the first attempt. */
  setup: string[];
  /** Said to the athlete before the practice rep and before every attempt. */
  say: string;
  /** The start command for each recorded attempt. */
  go: string;
  /** Longest a recorded attempt can run (s); the recorder stops itself. */
  maxSecs: number;
}

export const STATION_CUES: Record<string, StationCue> = {
  cmj: {
    setup: ['Phone on a tripod, sideways, side-on to the athlete, about 3 m away', 'Level, hard surface', 'Whole body in frame, feet above the bottom edge, room above the head for the jump'],
    say: 'Feet hip-width. Same arm action every jump. On "go", dip and jump as high as you can. Land and hold still.',
    go: 'Ready… go!', maxSecs: 8,
  },
  broad: {
    setup: ['Take-off line marked, landing area clear', 'Phone sideways, side-on, the take-off line and the landing in frame', 'Tape measure or marks on the floor beside the landing'],
    say: 'Toes behind the line. Swing and jump out as far as you can. Stick the landing; no step.',
    go: 'Ready… go!', maxSecs: 8,
  },
  hops: {
    setup: ['Level, hard surface', 'Phone sideways, side-on, feet clearly visible', 'Whole body in frame'],
    say: 'Ten quick hops on the spot. Stiff ankles, short contacts, as high and as fast as you can.',
    go: 'Ready… go!', maxSecs: 12,
  },
  drop12: {
    setup: ['Box in place; write down its height', 'Phone sideways, side-on, box and landing spot in frame', 'Whole body in frame'],
    say: 'Step off the box, don’t jump off. As soon as you land, jump as high as you can, as fast as you can.',
    go: 'Step off when ready.', maxSecs: 8,
  },
  start10: {
    setup: ['Lines at 0, 10, 20, 30 and 40 yd, runoff past the 40', 'Camera A side-on at the 5-yd line, sideways, sees 0–10 yd', 'Gates on (if used) and armed'],
    say: 'Start behind the line, still. Go on your own when ready. The clock starts on your first movement. Run all the way through the 40.',
    go: 'In your own time.', maxSecs: 15,
  },
  fly20: {
    setup: ['Run-in marked; 30 m timed zone; runoff', 'Camera B side-on at the middle of the zone, sideways', 'Gates on (if used) and armed'],
    say: 'Build up through the run-in. Be at top speed when you enter the zone and hold it all the way through.',
    go: 'Go when ready.', maxSecs: 15,
  },
  accelDecel: {
    setup: ['Acceleration zone to the 20 and braking zone marked', 'Camera B side-on at the 20-yd line, sideways', 'Stop line criteria explained'],
    say: 'Sprint hard to the 20, then stop as fast as you can, inside 5 yards. Hold the stop.',
    go: 'Go when ready.', maxSecs: 10,
  },
  agility5105: {
    setup: ['Three lines 5 yd apart, start on the middle line', 'Camera wide enough to see all three lines, sideways', 'Know which direction this attempt starts'],
    say: 'Start on the middle line. Sprint 5 yards, touch the line with your hand, sprint 10 the other way, touch, finish back through the middle.',
    go: 'Go when ready.', maxSecs: 10,
  },
};

/** Screening: what to tell the athlete for each screen. */
export const SCREEN_CUES: Record<string, string> = {
  scr_posture: 'Stand tall and relaxed, arms by your sides. Face me… now turn to your right… your back to me… your left. Hold each one.',
  scr_ohs: 'Feet shoulder-width, arms straight overhead. Squat down slowly as deep as you can, and back up. Three times.',
  scr_sls: 'Stand on one leg, arms crossed. Squat down slowly and back up. Three on this leg, then the other.',
  scr_ankle: 'Foot facing the wall. Keep your heel down and drive your knee to the wall. I’ll move your foot back each time.',
  scr_hip: 'Stand tall. Lift one knee as high as you can and hold for two seconds. Three each side.',
  scr_wall: 'Hands on the wall, body leaning in a straight line. Drive one knee up and hold. Switch on my clap. Three each side.',
};

export const READINESS_SAY = 'Before we start: how did you sleep, how do your legs feel, anything sore or hurting?';
