// The Body Check's 6 movements, in order: one continuous clip. Used by the setup screen and by
// the camera's guided recording (voice + countdown before each, then the timed movement).
export const BODY_STEPS: { name: string; how: string; say: string; secs: number; prep: number; reps?: number }[] = [
  { name: 'Stand tall', how: 'Side-on to the camera, arms by the sides. Hold still.', say: 'Stand tall. Side on to the camera. Hold still.', secs: 10, prep: 5 },
  { name: 'Overhead squat × 3', how: 'Arms straight overhead. Three slow squats.', say: 'Overhead squat. Arms up. Three slow squats.', secs: 12, prep: 5, reps: 3 },
  { name: 'Balance · left leg', how: 'Stand on the LEFT leg. Hold.', say: 'Balance on your left leg.', secs: 10, prep: 5 },
  { name: 'Balance · right leg', how: 'Stand on the RIGHT leg. Hold.', say: 'Balance on your right leg.', secs: 10, prep: 5 },
  { name: 'Walk 10 m', how: 'Walk cone to cone at a normal pace.', say: 'Go to the start cone. Then walk to the far cone.', secs: 12, prep: 8 },
  { name: 'Easy jog 10 m', how: 'Easy jog back to the first cone.', say: 'Easy jog back to the first cone.', secs: 10, prep: 6 },
];
