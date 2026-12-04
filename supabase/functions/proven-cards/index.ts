// PROVEN Cards — the AI writes the athlete's cards:
//   • Workout cards: one per drill in today's session (WHY this drill for YOU, WHAT it
//     trains, HOW to do it), tied to their limiters and muscle map.
//   • Training guides: one per limiter (WHY it holds them back, WHAT muscles, HOW to fix it).
// Google Gemini (structured output). Reads the athlete's journey with THEIR permissions.
// Cards are saved per athlete so they open instantly next time.
// Secret: GEMINI_API_KEY (same as proven-coach). Optional GEMINI_MODEL.
import { createClient } from 'jsr:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
type Row = Record<string, unknown>;

// ── PROVEN drill library + coach-approved knowledge (shared by coach & cards) ──
function stageOf(age: number | null): 'S1' | 'S2' | 'S3' | 'S4' {
  if (!age) return 'S2';
  return age < 13 ? 'S1' : age < 16 ? 'S2' : 'S3'; // S4 (advanced) is set by the coach, not by age
}
async function library(db: ReturnType<typeof createClient>, faults: string[], stage: string) {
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
const LIBRARY_RULES = `
DRILL LIBRARY RULES
- Prefer drills from the PROVEN drill library given below; use their names exactly and the dose for the athlete's stage.
- Sprinting fast (with full rest) is the main speed builder; sleds, hills, plyos and strength support it, they don't replace it.
- Use evidence honestly: meta-analyses and trials are strong; expert opinion, coaching practice and social media are ideas, say so.
- Cite a source (title) when a claim comes from the library evidence or the coach-approved knowledge.
- Draft (not coach-approved) drills: fine to explain, but say "your coach decides" before suggesting them.`;

const MUSCLES: Record<string, string> = {
  sternocleidomastoid: 'Neck', deltoids: 'Shoulders', infraspinatus: 'Rotator cuff', trapezius_upper: 'Traps', trapezius_lower: 'Lower traps',
  teres_major: 'Upper back', latissimus_dorsi: 'Lats', pectoralis_major: 'Chest', biceps_brachii: 'Biceps', triceps_brachii: 'Triceps',
  brachioradialis: 'Forearm', flexor_carpi_radialis: 'Wrist flexors', flexor_carpi_ulnaris: 'Inner forearm', rectus_abdominis: 'Abs',
  external_obliques: 'Obliques', serratus_anterior: 'Side ribs', thoracolumbar_fascia: 'Lower back', gluteus_maximus: 'Glutes',
  gluteus_medius: 'Side glute', tensor_fasciae_latae: 'Hip / IT band', sartorius: 'Inner hip flexor', adductor_longus_pectineus: 'Groin',
  rectus_femoris: 'Quad / hip flexor', vastus_lateralis: 'Outer quad', vastus_medialis: 'Inner quad', biceps_femoris: 'Outer hamstring',
  semitendinosus: 'Inner hamstring', gastrocnemius: 'Calf', soleus: 'Lower calf', extensor_digitorum_longus: 'Shin',
};
const FAULTS: Record<string, { name: string; limiter: string; m: [string, number][] }> = {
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

const PROVEN_MAPS: Record<string, string[]> = {
  'sprint-40yd': ['Setup (start stance)', 'Acceleration (0–10 yd)', 'Transition (10–20 yd)', 'Max velocity (20–30 yd)', 'Speed maintenance (30–40 yd)'],
  'sprint-accel-decel': ['Start', 'Acceleration', 'Max velocity', 'Braking', 'Deceleration'],
  'drop-jump': ['Setup', 'Drop (descent)', 'Landing (eccentric)', 'Transition (amortization)', 'Takeoff (concentric)'],
  'countermovement-jump': ['Setup', 'Countermovement (eccentric)', 'Transition (amortization)', 'Takeoff (concentric)', 'Peak (vertical height)', 'Landing (deceleration)'],
  'broad-jump': ['Setup', 'Takeoff', 'Flight', 'Landing', 'Recovery'],
};
const MAP_RULE = `
PROVEN MUSCLE MAPS (Coach Jafar's artwork) — for every card pick the one map and the one phase the drill trains most:
${Object.entries(PROVEN_MAPS).map(([k, v]) => `- ${k}: ${v.join(' | ')}`).join('\n')}
Examples: wall drill / sled / block starts → sprint-40yd "Acceleration (0–10 yd)"; wickets / flys / A-skips → sprint-40yd "Max velocity (20–30 yd)";
pogos / drop jumps / hurdle hops → drop-jump "Transition (amortization)"; squats / CMJ / trap-bar jumps → countermovement-jump "Takeoff (concentric)";
broad jumps / bounds → broad-jump "Takeoff"; decel / cutting / 5-10-5 → sprint-accel-decel "Braking". Use the phase text exactly.`;

const CARD_SCHEMA = {
  type: 'object',
  properties: {
    cards: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          ref: { type: 'string', description: 'For workout cards: the drill index given. For guides: the fault key.' },
          title: { type: 'string' },
          subtitle: { type: 'string', description: 'One short line: the point of it for this athlete.' },
          fault_key: { type: 'string', enum: [...Object.keys(FAULTS), 'none'] },
          why: { type: 'string', description: 'WHY: 2-3 sentences tied to this athlete\'s own numbers and limiter.' },
          what: { type: 'string', description: 'WHAT: what it trains, which muscles and what they do in the sprint, 2-3 sentences.' },
          how: { type: 'array', items: { type: 'string' }, description: 'HOW: 3-6 short numbered steps.' },
          cues: { type: 'array', items: { type: 'string' }, description: '2-3 short coaching cues to think about.' },
          mistakes: { type: 'array', items: { type: 'string' }, description: '1-3 common mistakes.' },
          feel: { type: 'string', description: 'What it should feel like when done right.' },
          progression: { type: 'string', description: 'How it gets harder as they improve.' },
          check: { type: 'string', description: 'One quick question to check they understood.' },
          drills: { type: 'array', items: { type: 'string' }, description: 'Training guides: 2-4 exact drill names from the PROVEN library.' },
          sources: { type: 'array', items: { type: 'object', properties: { title: { type: 'string' }, url: { type: 'string' } }, required: ['title'] } },
          map_key: { type: 'string', enum: Object.keys(PROVEN_MAPS), description: 'Which PROVEN muscle map this drill belongs to.' },
          map_phase: { type: 'string', description: 'The exact phase name from that map that this drill trains most.' },
          target_muscles: { type: 'array', items: { type: 'string', enum: Object.keys(MUSCLES) } },
          support_muscles: { type: 'array', items: { type: 'string', enum: Object.keys(MUSCLES) } },
        },
        required: ['ref', 'title', 'subtitle', 'fault_key', 'why', 'what', 'how', 'cues', 'target_muscles', 'support_muscles', 'map_key', 'map_phase'],
      },
    },
  },
  required: ['cards'],
};

const SYSTEM = () => `You are PROVEN Coach writing training cards for one athlete (JL Speed · The Benchmark Method, Coach Jafar Maurice).
Every card explains WHY, WHAT and HOW, tied to THIS athlete's data: their assessment numbers, limiters, phone pose numbers and program.
- WHY: connect the drill/guide to their limiter and quote their real numbers. Never invent numbers; if not measured, say what will be measured.
- WHAT: name the muscles (use everyday names) and what those muscles do in the sprint. Pick target_muscles (worked most) and support_muscles from the allowed list only.
- HOW: short clear steps a teenager can follow on a phone at the field. Cues are 2-5 words.
- Plain language, encouraging, honest. No medical advice; pain means stop and tell the coach. No supplements or diets.
- Do not change the dose or the program: describe the drill as the coach prescribed it.
- For training guides, put 2-4 library drills that attack the limiter in "drills" (exact library names), easiest first.
- Put the sources you used (library evidence or approved knowledge) in "sources".
${LIBRARY_RULES}
${MAP_RULE}
Fault → muscles reference (from PROVEN): ${JSON.stringify(Object.fromEntries(Object.entries(FAULTS).map(([k, v]) => [k, { name: v.name, limiter: v.limiter, muscles: v.m.map(([m, r]) => `${MUSCLES[m] ?? m}(${m}) role ${r}`) }])))}`;

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);
  try {
    const key = Deno.env.get('GEMINI_API_KEY');
    if (!key) return json({ error: 'AI cards are not switched on yet (GEMINI_API_KEY secret missing).' }, 503);
    const auth = req.headers.get('Authorization') ?? '';
    const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: auth } } });
    const { data: u } = await db.auth.getUser(auth.replace(/^Bearer\s+/i, ''));
    if (!u?.user) return json({ error: 'Sign in first.' }, 401);
    const body = await req.json() as { kind: 'workout' | 'guides'; athleteId?: string; week?: number; sessionKey?: string; session?: { title: string; blocks: { name: string; dose?: string; note?: string }[] }; refresh?: boolean };

    const { data: me } = await db.from('profiles').select('id, role').eq('user_id', u.user.id).maybeSingle();
    if (!me) return json({ error: 'No PROVEN profile for this account.' }, 403);
    let athleteId = body.athleteId ?? null;
    if (!athleteId && me.role === 'athlete') {
      const { data: a } = await db.from('athletes').select('id').eq('profile_id', me.id).limit(1).maybeSingle();
      athleteId = a?.id ?? null;
    }
    if (!athleteId) return json({ error: 'No athlete selected.' }, 400);
    const { data: ath } = await db.from('athletes').select('id, first_name, sport, position, date_of_birth').eq('id', athleteId).maybeSingle();
    if (!ath) return json({ error: 'You cannot see this athlete.' }, 403);

    const ctx = await journey(db, athleteId);
    const limiterKeys = [...new Set(ctx.assessments.flatMap((a: { limiters: string[] }) => a.limiters.map((l) => l.split(' ')[0])))].filter((k) => FAULTS[k]);
    const prefix = body.kind === 'workout' ? `w${body.week}:${body.sessionKey}:` : 'guide:';

    // Cached cards first (unless asked to rewrite them).
    if (!body.refresh) {
      const { data: saved } = await db.from('proven_cards').select('key, card').eq('athlete_id', athleteId).like('key', `${prefix}%`);
      const want = body.kind === 'workout' ? (body.session?.blocks.length ?? 0) : limiterKeys.length;
      // Cards made before the PROVEN muscle maps get rewritten once so they carry a map + phase.
      const current = (saved ?? []).every((s: Row) => (s.card as Row)?.map_key);
      if (saved && saved.length && saved.length >= want && current) return json({ cards: saved.map((s: Row) => ({ key: s.key, ...(s.card as Row) })), cached: true });
    }

    let task: string;
    if (body.kind === 'workout') {
      if (!body.session?.blocks?.length) return json({ error: 'No session given.' }, 400);
      task = `Write one WORKOUT card per drill of today's session "${body.session.title}". Use ref = the drill index shown. Drills:\n` +
        body.session.blocks.map((b, i) => `${i}. ${b.name}${b.dose ? ` — ${b.dose}` : ''}${b.note ? ` (coach note: ${b.note})` : ''}`).join('\n') +
        `\nFor a warm-up, keep it short and say what it prepares.`;
    } else {
      if (!limiterKeys.length) return json({ cards: [], note: 'No limiters found yet. Cards appear after an assessment.' });
      task = `Write one TRAINING GUIDE card per limiter found in their assessments: ${limiterKeys.join(', ')}. ref = the fault key. Title it in plain words (e.g. "Getting off the ground faster"). Pick the drills from the PROVEN library; they are options their coach may use.`;
    }
    const age = ath.date_of_birth ? Math.floor((Date.now() - new Date(ath.date_of_birth as string).getTime()) / 3.156e10) : null;
    const who = `Athlete: ${ath.first_name}${age ? `, age ${age}` : ''}${ath.sport ? `, ${ath.sport}` : ''}${ath.position ? ` (${ath.position})` : ''}.`;
    const lib = await library(db, limiterKeys as string[], stageOf(age));
    const out = await gemini(key, SYSTEM(), `${who} Training stage: ${stageOf(age)}.\n\nTHEIR PROVEN DATA:\n${JSON.stringify(ctx)}\n\nPROVEN DRILL LIBRARY:\n${JSON.stringify(lib.drills)}\n\nCOACH-APPROVED KNOWLEDGE:\n${JSON.stringify(lib.knowledge)}\n\nTASK: ${task}`);
    if ('error' in out) return json({ error: out.error }, 502);

    const cards = (out.cards as Row[]).map((c) => {
      const clean = (xs: unknown) => (Array.isArray(xs) ? xs.filter((m) => typeof m === 'string' && MUSCLES[m as string]) : []);
      const k = `${prefix}${c.ref}`;
      return { key: k, ...c, kind: body.kind === 'workout' ? 'workout' : 'guide', fault_key: c.fault_key === 'none' ? null : c.fault_key, target_muscles: clean(c.target_muscles), support_muscles: clean(c.support_muscles), model: out.model };
    });
    await db.from('proven_cards').upsert(
      cards.map(({ key: k, ...card }) => ({ athlete_id: athleteId, key: k, kind: card.kind, card, author_profile_id: me.id, updated_at: new Date().toISOString() })),
      { onConflict: 'athlete_id,key' },
    );
    return json({ cards, cached: false });
  } catch (e) {
    return json({ error: String(e) }, 500);
  }
});

async function journey(db: ReturnType<typeof createClient>, athleteId: string) {
  const [sess, muscles, prog, logs, vids] = await Promise.all([
    db.from('proven_assessment_sessions').select('id, session_date').eq('athlete_id', athleteId).eq('category', 'battery').order('created_at', { ascending: false }).limit(3),
    db.from('athlete_muscle_states').select('muscle_group, state').eq('athlete_id', athleteId),
    db.from('proven_programs').select('id, start_date, weeks, focus, plan').eq('athlete_id', athleteId).eq('status', 'active').order('created_at', { ascending: false }).limit(1).maybeSingle(),
    db.from('proven_workout_logs').select('week, session_key, rpe, notes, completed_at').eq('athlete_id', athleteId).order('completed_at', { ascending: false }).limit(10),
    db.from('videos').select('id, drill, recorded_on').eq('athlete_id', athleteId).order('created_at', { ascending: false }).limit(10),
  ]);
  const ids = (sess.data ?? []).map((s: Row) => s.id as string);
  const [meas, finds] = ids.length ? await Promise.all([
    db.from('proven_measurements').select('session_id, exercise_key, metric, value, unit').in('session_id', ids),
    db.from('proven_limiter_findings').select('session_id, fault_key, limiter, is_primary, coach_confirmed').in('session_id', ids),
  ]) : [{ data: [] }, { data: [] }];
  const vidIds = (vids.data ?? []).map((v: Row) => v.id as string);
  const an = vidIds.length ? await db.from('proven_video_analyses').select('video_id, source, measurements, created_at').in('video_id', vidIds).neq('status', 'failed') : { data: [] };
  const p = prog.data as Row | null;
  const wk = p ? Math.min(Math.max(1, Math.floor((Date.now() - new Date(p.start_date as string).getTime()) / 6.048e8) + 1), (p.weeks as number) || 1) : null;
  const plan = p?.plan as { weeks?: { week: number; theme?: string; sessions: { day: string; title: string; blocks: { name: string; dose?: string }[] }[] }[] } | undefined;
  return {
    assessments: (sess.data ?? []).map((s: Row) => ({
      date: s.session_date,
      results: (meas.data ?? []).filter((m: Row) => m.session_id === s.id).map((m: Row) => `${m.exercise_key}.${m.metric}=${m.value}${m.unit ? ` ${m.unit}` : ''}`),
      limiters: (finds.data ?? []).filter((f: Row) => f.session_id === s.id).map((f: Row) => `${f.fault_key}${f.is_primary ? ' (primary)' : ''}${f.coach_confirmed ? ' [coach confirmed]' : ''}`),
    })),
    muscles: { limiters: (muscles.data ?? []).filter((m: Row) => m.state === 'weak').map((m: Row) => m.muscle_group), strengths: (muscles.data ?? []).filter((m: Row) => m.state !== 'weak').map((m: Row) => m.muscle_group) },
    program: p ? { focus: p.focus, week: wk, of: p.weeks, this_week: plan?.weeks?.find((w) => w.week === wk) } : null,
    recent_workouts: logs.data,
    recent_clips: (vids.data ?? []).map((v: Row) => ({ drill: v.drill, date: v.recorded_on, numbers: (an.data ?? []).filter((a: Row) => a.video_id === v.id).map((a: Row) => ({ by: a.source ?? 'aiq', ...(a.measurements as Row) })) })),
  };
}


async function gemini(key: string, system: string, prompt: string) {
  const models = [Deno.env.get('GEMINI_MODEL'), 'gemini-flash-latest', 'gemini-2.5-flash'].filter(Boolean) as string[];
  let last = 'model error';
  for (const model of models) {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: 'POST',
      headers: { 'x-goog-api-key': key, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0.7, maxOutputTokens: 8192, responseMimeType: 'application/json', responseSchema: CARD_SCHEMA },
      }),
    });
    const j = await r.json();
    if (r.status === 404) { last = j?.error?.message ?? 'model not found'; continue; }
    if (!r.ok) return { error: j?.error?.message ?? `Gemini error ${r.status}` };
    const text = (j.candidates?.[0]?.content?.parts ?? []).map((p: { text?: string }) => p.text ?? '').join('');
    try { return { cards: JSON.parse(text).cards ?? [], model: j.modelVersion ?? model }; } catch { return { error: 'The AI returned an unreadable card set. Try again.' }; }
  }
  return { error: last };
}
