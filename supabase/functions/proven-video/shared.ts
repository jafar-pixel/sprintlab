// Shared with proven-cards (copied): stage, PROVEN drill library + approved knowledge, muscles, faults.
import { createClient } from 'jsr:@supabase/supabase-js@2';
type Row = Record<string, unknown>;

export function stageOf(age: number | null): 'S1' | 'S2' | 'S3' | 'S4' {
  if (!age) return 'S2';
  return age < 13 ? 'S1' : age < 16 ? 'S2' : 'S3'; // S4 (advanced) is set by the coach, not by age
}
export async function library(db: ReturnType<typeof createClient>, faults: string[], stage: string) {
  let q = db.from('proven_drill_guides').select('fault_keys, methods, doses, mistakes, progression, regression, safety, evidence, status, exercise_library(name, category, cue)').neq('status', 'retired').limit(25);
  if (faults.length) q = q.overlaps('fault_keys', faults);
  const { data: g } = await q;
  let k = db.from('proven_knowledge').select('title, url, takeaway, evidence_level, fault_keys, kind').eq('status', 'approved').order('created_at', { ascending: false }).limit(12);
  if (faults.length) k = k.overlaps('fault_keys', faults);
  const { data: kn } = await k;
  const drills = (g ?? []).filter((x: Row) => x.exercise_library).map((x: Row) => {
    const ex = x.exercise_library as Row;
    const ev = (x.evidence as Row[] | null) ?? [];
    return { name: ex.name, category: ex.category, cue: ex.cue, for_faults: x.fault_keys, methods: x.methods, dose: (x.doses as Row | null)?.[stage] ?? null,
      mistakes: x.mistakes, progression: x.progression, regression: x.regression, safety: x.safety, coach_approved: x.status === 'coach_approved',
      evidence: ev.slice(0, 2).map((e) => ({ finding: e.finding, source: e.source, url: e.url })) };
  });
  return { drills, knowledge: kn ?? [] };
}
export const LIBRARY_RULES = `
DRILL LIBRARY RULES
- Prefer drills from the PROVEN drill library given below; use their names exactly and the dose for the athlete's stage.
- Sprinting fast (with full rest) is the main speed builder; sleds, hills, plyos and strength support it, they don't replace it.
- Use evidence honestly: meta-analyses and trials are strong; expert opinion, coaching practice and social media are ideas, say so.
- Cite a source (title) when a claim comes from the library evidence or the coach-approved knowledge.
- Draft (not coach-approved) drills: fine to explain, but say "your coach decides" before suggesting them.`;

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

