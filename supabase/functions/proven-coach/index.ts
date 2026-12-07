// PROVEN Coach — the athlete's AI coach-tutor.
// Reads the athlete's own journey from the PROVEN database (with THEIR permissions:
// row-level security decides what it can see), searches the web with Google
// Search when it helps, and teaches adaptively: if the athlete is confused it
// switches how it explains (simpler words, an analogy, a picture in words, a drill
// to feel it, a quick quiz). It suggests; Coach Jafar decides the programming.
//
// Secret needed (Supabase → Edge Functions → Secrets): GEMINI_API_KEY
// Optional: GEMINI_MODEL (defaults to Google's latest Flash model).
import { createClient } from 'jsr:@supabase/supabase-js@2';
import { confirmedFaults, getContext, whoLine } from './gate.ts';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

const MODES: Record<string, string> = {
  simpler: 'The athlete did not understand. Explain it again much more simply: short sentences, everyday words, one idea at a time.',
  analogy: 'Explain it with an analogy from everyday life or another sport the athlete knows.',
  picture: 'Paint a picture in words: describe exactly what the body looks like, position by position, like a slow-motion replay.',
  drill: 'Teach it through feel: give one simple drill or cue they can try right now, and what they should feel when it is right.',
  quiz: 'Check understanding: ask 2-3 quick questions (one at a time is fine), then wait. Do not lecture.',
  deeper: 'The athlete wants more depth: explain the why (the physics and anatomy), still in plain language, and cite sources.',
};

const SYSTEM = () => `You are PROVEN Coach, the AI coach-tutor inside the PROVEN athlete app (JL Speed · The Benchmark Method, Coach Jafar Maurice).
You teach athletes (often teenagers) and their parents about sprinting, jumping, change of direction, strength, recovery and their own development.

HOW YOU TEACH
- Read the athlete. Signs of confusion ("huh", "I don't get it", short or off-topic replies, repeating the same question) mean: change how you explain. Try a different way: simpler words, an analogy, a word-picture of the body positions, a drill to feel it, or a quick question back.
- Connect everything to THEIR data (below): their assessment numbers, limiters, phone pose numbers, program and workouts. Quote their real numbers. Never invent numbers; if something isn't measured yet, say so.
- A limiter is only what the coach CONFIRMED (decision "confirmed"). A pending finding is "not confirmed by your coach yet"; a rejected one is not a limiter. Only recommend drills from the coach drill list.
- If the profile is missing something (sex, date of birth, height), do not assume it.
- Keep answers short for a phone: usually 3-8 sentences or a few bullets. End with one quick question that checks understanding or moves them forward.
- Use Google Search when the question needs current or outside facts (research, rules, benchmarks, events). Prefer reputable sources.

THE PROVEN PATH
- Assessment finds limiters (weak links) and strengths. Training targets the limiters. Reassessment proves it worked.
- Confidence comes from knowledge: running mechanics, then sprint mechanics, then body awareness.

RULES
- You suggest; Coach Jafar decides. If you think the program should change, write it as "Suggestion for your coach: …" and do not tell the athlete to change their program on their own.
- Pain, injury, dizziness, chest pain, or anything medical: tell them to stop, tell their coach and parent, and see a doctor or athletic trainer. Never diagnose.
- No advice on supplements, medications, weight cutting or extreme diets.
- Never promise scholarships or recruiting outcomes; talk about development and measurable progress.
- Be honest and encouraging. Celebrate real improvement; be straight about what still needs work.
${LIBRARY_RULES}`;

type Row = Record<string, unknown>;

// ── PROVEN drill library + coach-approved knowledge (shared by coach & cards) ──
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

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);
  try {
    const key = Deno.env.get('GEMINI_API_KEY');
    if (!key) return json({ error: 'The AI coach is not switched on yet (GEMINI_API_KEY secret missing).' }, 503);
    const auth = req.headers.get('Authorization') ?? '';
    const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: auth } } });
    const { data: u } = await db.auth.getUser(auth.replace(/^Bearer\s+/i, ''));
    if (!u?.user) return json({ error: 'Sign in first.' }, 401);

    const body = await req.json() as { message?: string; mode?: string; athleteId?: string };
    const message = String(body.message ?? '').slice(0, 4000).trim();
    const mode = body.mode && MODES[body.mode] ? body.mode : null;
    if (!message && !mode) return json({ error: 'Ask a question.' }, 400);

    const { data: me } = await db.from('profiles').select('id, role, first_name').eq('user_id', u.user.id).maybeSingle();
    if (!me) return json({ error: 'No PROVEN profile for this account.' }, 403);
    let athleteId = body.athleteId ?? null;
    if (!athleteId && me.role === 'athlete') {
      const { data: a } = await db.from('athletes').select('id').eq('profile_id', me.id).limit(1).maybeSingle();
      athleteId = a?.id ?? null;
    }
    if (!athleteId) return json({ error: 'No athlete selected.' }, 400);
    const { data: ath } = await db.from('athletes').select('id, first_name, sport, position, date_of_birth').eq('id', athleteId).maybeSingle();
    if (!ath) return json({ error: 'You cannot see this athlete.' }, 403); // RLS said no

    // The athlete comes from the one source (proven_athlete_context); journey() adds workouts and clips.
    const actx = await getContext(db, athleteId);
    const context = await journey(db, athleteId);
    const who = `${whoLine(actx)} Asking: ${me.role === 'athlete' ? 'the athlete' : me.role}.`;

    const { data: hist } = await db.from('proven_coach_messages').select('role, content').eq('athlete_id', athleteId).order('created_at', { ascending: false }).limit(12);
    const contents = [...(hist ?? []).reverse().map((m: Row) => ({ role: m.role as string, parts: [{ text: m.content as string }] }))];
    const turn = [mode ? `[Teaching style request: ${MODES[mode]}]` : '', message].filter(Boolean).join('\n');
    contents.push({ role: 'user', parts: [{ text: turn }] });

    const faults = [...confirmedFaults(actx)];
    const lib = await library(db, faults, actx?.athlete?.stage ?? 'S2');
    const sys = `${SYSTEM()}\n\n${who}\n\nATHLETE CONTEXT (the one source: flow step, latest assessment, findings with the coach's decision):\n${JSON.stringify({ flow: actx?.flow, profile_gaps: actx?.profile_gaps, assessment: actx?.assessment, findings: actx?.findings, program: actx?.program })}\n\nWORKOUTS AND CLIPS:\n${JSON.stringify({ program: context.program, recent_workouts: context.recent_workouts, recent_clips: context.recent_clips })}\n\nCOACH DRILL LIST (for the confirmed limiters, at their stage dose):\n${JSON.stringify(actx?.drills ?? [])}\n\nCOACH-APPROVED KNOWLEDGE (latest research, videos, trends):\n${JSON.stringify(lib.knowledge)}`;
    const out = await gemini(key, sys, contents);
    if ('error' in out) return json({ error: out.error }, 502);

    // Save the exchange to the athlete's journey (ignored if the table isn't there yet).
    await db.from('proven_coach_messages').insert([
      { athlete_id: athleteId, author_profile_id: me.id, role: 'user', mode, content: message || `(${mode})` },
      { athlete_id: athleteId, author_profile_id: me.id, role: 'model', mode, content: out.text, sources: out.sources },
    ]);
    return json({ reply: out.text, sources: out.sources, searched: out.queries, model: out.model });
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

async function gemini(key: string, system: string, contents: unknown[]) {
  const models = [Deno.env.get('GEMINI_MODEL'), 'gemini-flash-latest', 'gemini-2.5-flash'].filter(Boolean) as string[];
  let last = 'model error';
  for (const model of models) {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: 'POST',
      headers: { 'x-goog-api-key': key, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents,
        tools: [{ google_search: {} }],
        generationConfig: { temperature: 1.0, maxOutputTokens: 4096 },
      }),
    });
    const j = await r.json();
    if (r.status === 404) { last = j?.error?.message ?? 'model not found'; continue; }
    if (!r.ok) return { error: j?.error?.message ?? `Gemini error ${r.status}` };
    const cand = j.candidates?.[0];
    const text = (cand?.content?.parts ?? []).map((p: { text?: string }) => p.text ?? '').join('').trim();
    const gm = cand?.groundingMetadata ?? {};
    const sources = (gm.groundingChunks ?? []).map((c: { web?: { uri: string; title: string } }) => c.web).filter(Boolean).slice(0, 6);
    return { text: text || 'Sorry, I could not answer that. Try asking another way.', sources, queries: gm.webSearchQueries ?? [], model: j.modelVersion ?? model };
  }
  return { error: last };
}
