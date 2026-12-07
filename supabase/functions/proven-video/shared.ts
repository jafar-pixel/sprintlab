// Shared with proven-cards (copied): muscles and faults (same as frontend athlete/muscles.ts and proven/faults.ts).
export const MUSCLES: Record<string, string> = {
  sternocleidomastoid: 'Neck', deltoids: 'Shoulders', infraspinatus: 'Rotator cuff', trapezius_upper: 'Traps', trapezius_lower: 'Lower traps',
  teres_major: 'Upper back', latissimus_dorsi: 'Lats', pectoralis_major: 'Chest', biceps_brachii: 'Biceps', triceps_brachii: 'Triceps',
  brachioradialis: 'Forearm', flexor_carpi_radialis: 'Wrist flexors', flexor_carpi_ulnaris: 'Inner forearm', rectus_abdominis: 'Abs',
  external_obliques: 'Obliques', serratus_anterior: 'Side ribs', thoracolumbar_fascia: 'Lower back', gluteus_maximus: 'Glutes',
  gluteus_medius: 'Side glute', tensor_fasciae_latae: 'Hip / IT band', sartorius: 'Inner hip flexor', adductor_longus_pectineus: 'Groin',
  rectus_femoris: 'Quad / hip flexor', vastus_lateralis: 'Outer quad', vastus_medialis: 'Inner quad', biceps_femoris: 'Outer hamstring',
  semitendinosus: 'Inner hamstring', gastrocnemius: 'Calf', soleus: 'Lower calf', extensor_digitorum_longus: 'Shin',
};
export const FAULTS: Record<string, { name: string; limiter: string; m: [string, number][] }> = {
  popping_up: { name: 'Popping up in acceleration', limiter: 'Strength & power', m: [['gluteus_maximus', 1], ['vastus_lateralis', 1], ['vastus_medialis', 1], ['gastrocnemius', 2], ['soleus', 2]] },
  long_contact: { name: 'Long ground contact, low reactivity', limiter: 'Strength & power', m: [['gastrocnemius', 1], ['soleus', 1], ['extensor_digitorum_longus', 2], ['gluteus_maximus', 3]] },
  overstride: { name: 'Overstriding, foot lands ahead of the hip', limiter: 'Coordination', m: [['biceps_femoris', 1], ['gluteus_maximus', 1], ['semitendinosus', 1], ['rectus_femoris', 2], ['rectus_abdominis', 3]] },
  trunk_control: { name: 'Trunk control, lean or collapse at speed', limiter: 'Coordination', m: [['external_obliques', 1], ['rectus_abdominis', 1], ['thoracolumbar_fascia', 1], ['gluteus_maximus', 2]] },
  low_knee_drive: { name: 'Low knee drive, slow switch', limiter: 'Coordination', m: [['rectus_femoris', 1], ['sartorius', 1], ['tensor_fasciae_latae', 1], ['adductor_longus_pectineus', 2], ['rectus_abdominis', 3]] },
  left_right: { name: 'Left–right difference', limiter: 'Asymmetry', m: [['adductor_longus_pectineus', 1], ['gluteus_medius', 1], ['tensor_fasciae_latae', 1], ['external_obliques', 2]] },
  backside_recovery: { name: 'Back-side mechanics', limiter: 'Coordination', m: [['rectus_femoris', 1], ['sartorius', 1], ['biceps_femoris', 2], ['gluteus_maximus', 2]] },
  arm_swing: { name: 'Arm swing restricted', limiter: 'Coordination', m: [['deltoids', 1], ['latissimus_dorsi', 1], ['trapezius_upper', 2], ['external_obliques', 3]] },
  rhythm_break: { name: 'Rhythm breaks', limiter: 'Rhythm', m: [['gastrocnemius', 2], ['rectus_femoris', 2], ['soleus', 2]] },
};
export const LIBRARY_RULES = `
DRILL LIBRARY RULES
- Use ONLY drills from the coach's drill list given below, with their exact names and the dose for the athlete's stage. Any other name is removed.
- Sprinting fast (with full rest) is the main speed builder; sleds, hills, plyos and strength support it, they don't replace it.
- No medical advice; pain means stop and tell the coach.`;
/** Test keys a clip can be (PROVEN protocol library), plus screens. */
export const TESTS: Record<string, string> = {
  body: 'Body Check', cmj: 'Countermovement jump', broad: 'Broad jump', hops: 'Pogo jumps', drop12: 'Drop jump',
  start10: '40-yard dash / acceleration start', fly20: '30 m fly / max-velocity run', accelDecel: 'Acceleration to deceleration', agility5105: '5-10-5',
  scr_posture: 'Screen: static posture', scr_ohs: 'Screen: overhead squat', scr_sls: 'Screen: single-leg squat', scr_ankle: 'Screen: ankle mobility',
  scr_hip: 'Screen: hip flexion and stability', scr_wall: 'Screen: sprint position wall drill',
};
