// The sprinter muscle map (same artwork as the PROVEN Bio-Diagnostic page),
// everyday names, and which faults load which muscles.

export const COMMON: Record<string, string> = {
  sternocleidomastoid: 'Neck', deltoids: 'Shoulders', infraspinatus: 'Rotator cuff', trapezius_upper: 'Traps', trapezius_lower: 'Lower traps',
  teres_major: 'Upper back', latissimus_dorsi: 'Lats', pectoralis_major: 'Chest', biceps_brachii: 'Biceps', triceps_brachii: 'Triceps',
  brachioradialis: 'Forearm', flexor_carpi_radialis: 'Wrist flexors', flexor_carpi_ulnaris: 'Inner forearm', rectus_abdominis: 'Abs',
  external_obliques: 'Obliques', serratus_anterior: 'Side ribs', thoracolumbar_fascia: 'Lower back', gluteus_maximus: 'Glutes',
  gluteus_medius: 'Side glute', tensor_fasciae_latae: 'Hip / IT band', sartorius: 'Inner hip flexor', adductor_longus_pectineus: 'Groin',
  rectus_femoris: 'Quad / hip flexor', vastus_lateralis: 'Outer quad', vastus_medialis: 'Inner quad', biceps_femoris: 'Outer hamstring',
  semitendinosus: 'Inner hamstring', gastrocnemius: 'Calf', soleus: 'Lower calf', extensor_digitorum_longus: 'Shin',
};
export const MUSCLE_KEYS = Object.keys(COMMON);
export const muscleName = (k: string) => COMMON[k] ?? k.replace(/_/g, ' ');

/** Fault → muscles it loads (1 primary, 2 secondary, 3 stabilizer). From proven_fault_muscles. */
export const FAULT_MUSCLES: Record<string, { name: string; limiter: string; m: [string, 1 | 2 | 3][] }> = {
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

/** Which muscles each view of the sprinter artwork shows. */
export const VIEWS: Record<'front' | 'back' | 'left' | 'right', string[]> = {
  back: ['biceps_femoris', 'brachioradialis', 'deltoids', 'external_obliques', 'flexor_carpi_ulnaris', 'gastrocnemius', 'gluteus_maximus', 'infraspinatus', 'latissimus_dorsi', 'semitendinosus', 'soleus', 'tensor_fasciae_latae', 'teres_major', 'thoracolumbar_fascia', 'trapezius_lower', 'trapezius_upper', 'triceps_brachii'],
  front: ['adductor_longus_pectineus', 'biceps_brachii', 'brachioradialis', 'deltoids', 'extensor_digitorum_longus', 'external_obliques', 'pectoralis_major', 'rectus_abdominis', 'rectus_femoris', 'sartorius', 'soleus', 'sternocleidomastoid', 'tensor_fasciae_latae', 'trapezius_upper', 'triceps_brachii', 'vastus_lateralis', 'vastus_medialis'],
  left: ['biceps_brachii', 'biceps_femoris', 'brachioradialis', 'deltoids', 'extensor_digitorum_longus', 'external_obliques', 'flexor_carpi_radialis', 'gastrocnemius', 'gluteus_maximus', 'gluteus_medius', 'latissimus_dorsi', 'rectus_femoris', 'sartorius', 'semitendinosus', 'serratus_anterior', 'soleus', 'tensor_fasciae_latae', 'trapezius_upper', 'triceps_brachii', 'vastus_lateralis'],
  right: ['biceps_brachii', 'biceps_femoris', 'brachioradialis', 'deltoids', 'external_obliques', 'gastrocnemius', 'gluteus_maximus', 'gluteus_medius', 'latissimus_dorsi', 'pectoralis_major', 'rectus_femoris', 'sartorius', 'semitendinosus', 'serratus_anterior', 'soleus', 'sternocleidomastoid', 'thoracolumbar_fascia', 'trapezius_upper', 'triceps_brachii', 'vastus_lateralis'],
};
export type View = keyof typeof VIEWS;

/** The two views that show the most of the highlighted muscles (front/back or the side views). */
export function bestViews(muscles: string[]): View[] {
  const score = (v: View) => muscles.filter((m) => VIEWS[v].includes(m)).length;
  const pairs: [View, View][] = [['front', 'back'], ['left', 'right']];
  const [a, b] = pairs.map((p) => score(p[0]) + score(p[1]));
  const pair = b > a ? pairs[1] : pairs[0];
  return pair.filter((v) => score(v) > 0).length ? pair.filter((v) => score(v) > 0) : ['front', 'back'];
}
