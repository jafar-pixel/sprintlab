// PROVEN Video Analysis — the AI analyzes ONE clip.
// It watches the actual video (Gemini, multimodal) AND reads the pose numbers measured
// from that same clip on the phone (steps, contact time, foot placement, knee drive, trunk,
// left/right). Findings come with timestamps so the coach can jump to the frame.
// No assessment or athlete profile needed: if the clip belongs to an athlete, their
// limiters and age are used too. Works with the caller's own permissions (RLS).
// Secret: GEMINI_API_KEY. Optional GEMINI_MODEL.
import { createClient } from 'jsr:@supabase/supabase-js@2';
import { FAULTS, LIBRARY_RULES, MUSCLES, library, stageOf } from './shared.ts';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
type Row = Record<string, unknown>;
const MAX_INLINE = 18 * 1024 * 1024; // Gemini inline video limit is ~20 MB per request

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

const FAULT_KEYS = [...Object.keys(FAULTS), 'other'];
const MUSCLE_KEYS = Object.keys(MUSCLES);
const REPORT_SCHEMA = {
  type: 'object',
  properties: {
    summary: { type: 'string', description: '2-3 sentences: what this clip shows and the single most important thing to fix.' },
    movement: { type: 'string', description: 'What movement/drill this is (e.g. "max-velocity fly", "block start", "A-skip").' },
    phase: { type: 'string', enum: ['start', 'acceleration', 'transition', 'max_velocity', 'deceleration', 'drill', 'jump', 'other'] },
    film_quality: { type: 'string', description: 'Camera angle / framing problems that limit the analysis, or "good".' },
    strengths: { type: 'array', items: { type: 'object', properties: { title: { type: 'string' }, time_s: { type: 'number' }, evidence: { type: 'string' } }, required: ['title', 'evidence'] } },
    findings: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          fault_key: { type: 'string', enum: FAULT_KEYS },
          title: { type: 'string' },
          severity: { type: 'string', enum: ['watch', 'fix', 'priority'] },
          times_s: { type: 'array', items: { type: 'number' }, description: 'Exact seconds in the clip where it is visible.' },
          seen: { type: 'string', description: 'What you SEE in the video at those times (body positions), specific.' },
          numbers: { type: 'string', description: 'The measured pose numbers that support it, quoted exactly. Empty if none.' },
          cause: { type: 'string', description: 'Most likely root cause (strength, mobility, coordination, intent).' },
          cues: { type: 'array', items: { type: 'string' }, description: '2-3 short coaching cues (2-5 words).' },
          drills: { type: 'array', items: { type: 'string' }, description: '1-3 exact drill names from the PROVEN library.' },
        },
        required: ['fault_key', 'title', 'severity', 'times_s', 'seen', 'cues'],
      },
    },
    cards: {
      type: 'array',
      description: 'One training card per finding (most important first), for the athlete.',
      items: {
        type: 'object',
        properties: {
          ref: { type: 'string' }, title: { type: 'string' }, subtitle: { type: 'string' },
          fault_key: { type: 'string', enum: FAULT_KEYS },
          why: { type: 'string', description: 'WHY: tie to what was seen in THIS clip and its numbers.' },
          what: { type: 'string', description: 'WHAT: muscles involved and what they do in the sprint.' },
          how: { type: 'array', items: { type: 'string' } },
          cues: { type: 'array', items: { type: 'string' } },
          drills: { type: 'array', items: { type: 'string' } },
          map_key: { type: 'string', enum: Object.keys(PROVEN_MAPS), description: 'Which PROVEN muscle map this drill belongs to.' },
          map_phase: { type: 'string', description: 'The exact phase name from that map that this drill trains most.' },
          target_muscles: { type: 'array', items: { type: 'string', enum: MUSCLE_KEYS } },
          support_muscles: { type: 'array', items: { type: 'string', enum: MUSCLE_KEYS } },
          sources: { type: 'array', items: { type: 'object', properties: { title: { type: 'string' }, url: { type: 'string' } }, required: ['title'] } },
        },
        required: ['ref', 'title', 'subtitle', 'fault_key', 'why', 'what', 'how', 'cues', 'target_muscles', 'support_muscles', 'map_key', 'map_phase'],
      },
    },
    next_film: { type: 'string', description: 'What to film next to confirm or measure better.' },
  },
  required: ['summary', 'movement', 'phase', 'film_quality', 'strengths', 'findings', 'cards'],
};

const SYSTEM = `You are PROVEN's sports-analysis engine (JL Speed · The Benchmark Method, Coach Jafar Maurice).
You analyze ONE video clip of an athlete like an elite sprint coach and biomechanist — this is analysis, not a general review.
- Watch the video. Use exact timestamps (seconds) for everything you report.
- You also get pose numbers measured from this same clip (MediaPipe on the phone: per-step contact time, foot placement ahead of the hip as % of body height, knee angle at touchdown, hip flexion/knee drive, trunk lean and sway, left/right differences, step rhythm). Quote them exactly; never invent numbers. They are phone estimates (frame-rate limited) — say so when it matters.
- If what you see disagrees with a number, say which you trust and why (camera angle, occlusion, frame rate).
- Judge against the phase: acceleration (forward lean, pushing behind, shin angles), max velocity (tall, front-side mechanics, foot under hip, short stiff contacts), drills (form standards of that drill).
- Findings: most important first, at most 5. Only what you can actually see or measure. Severity: priority = limits speed most.
- Cards: one per finding, WHY/WHAT/HOW in plain language a teenager follows at the field; pick muscles from the allowed list.
- Prefer exact drill names from the PROVEN library given. No medical advice; pain means stop and tell the coach.
- If the clip is not a sprint/drill or the athlete is hard to see, say so in film_quality and keep findings honest.
${LIBRARY_RULES}
${MAP_RULE}
Fault reference: ${JSON.stringify(Object.fromEntries(Object.entries(FAULTS).map(([k, v]) => [k, { name: v.name, limiter: v.limiter, muscles: v.m.map(([m]) => MUSCLES[m] ?? m) }])))}`;

// ── Auto-calibrate: find something of known length in one still frame ──────
const CAL_SCHEMA = {
  type: 'object',
  properties: {
    candidates: {
      type: 'array',
      description: 'Every reference you can see whose real-world length is known, best first.',
      items: {
        type: 'object',
        properties: {
          kind: { type: 'string', enum: ['cones', 'poles', 'lane_lines', 'yard_lines', 'court_lines', 'hurdle', 'box', 'mat', 'other'] },
          label: { type: 'string', description: 'Plain words, e.g. "10 yd and 20 yd cones", "lane 3 width".' },
          ax: { type: 'number', description: 'Point A x, 0-1000 from the left edge of the image.' },
          ay: { type: 'number', description: 'Point A y, 0-1000 from the top edge.' },
          bx: { type: 'number' },
          by: { type: 'number' },
          meters: { type: 'number', description: 'Real distance between A and B in metres (10 yd = 9.144).' },
          confidence: { type: 'number', description: '0-1: how sure you are of BOTH the points and the real distance.' },
          at_athlete_depth: { type: 'boolean', description: 'True if A and B are about as far from the camera as the athlete is.' },
          reason: { type: 'string' },
        },
        required: ['kind', 'label', 'ax', 'ay', 'bx', 'by', 'meters', 'confidence', 'at_athlete_depth'],
      },
    },
    note: { type: 'string', description: 'If nothing usable is visible, say what the coach could add (e.g. two cones at the start and finish).' },
  },
  required: ['candidates'],
};
const CAL_SYSTEM = `You calibrate sports videos for the PROVEN coaching app. You get one still frame from a fixed camera.
Find references whose REAL length you know so the app can convert pixels to metres. Return the two end points of each one.
Known sizes: 10 yd = 9.144 m; track lane width 1.22 m; American football yard lines are 5 yd (4.572 m) apart, hash marks 1 yd;
basketball free-throw line 3.66 m (12 ft) wide lane 4.88 m (NBA) / 3.66 m (HS lane 12 ft), free-throw line 4.57 m from backboard plane;
volleyball court 9 m wide, attack line 3 m from the net; soccer goal 7.32 m wide, goal area 5.5 m deep; standard hurdle bars ~1.2 m wide;
cones/poles: use the distance the coach says the test uses.
Rules: put points exactly on the ground contact points (cone bases, line edges), not tops. Prefer references in line with the run and at the
athlete's depth. Never guess a size you don't know: skip it. Points use a 0-1000 grid over the full image (x from left, y from top).`;

function b64(buf: ArrayBuffer) {
  const bytes = new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);
  try {
    const key = Deno.env.get('GEMINI_API_KEY');
    if (!key) return json({ error: 'Video AI is not switched on yet (GEMINI_API_KEY secret missing).' }, 503);
    const auth = req.headers.get('Authorization') ?? '';
    const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: auth } } });
    const { data: u } = await db.auth.getUser(auth.replace(/^Bearer\s+/i, ''));
    if (!u?.user) return json({ error: 'Sign in first.' }, 401);
    const { data: me } = await db.from('profiles').select('id, role').eq('user_id', u.user.id).maybeSingle();
    if (!me) return json({ error: 'No PROVEN profile.' }, 403);

    const raw = await req.json() as Row;
    if (raw.action === 'calibrate') {
      const img = String(raw.image ?? '');
      if (!img) return json({ error: 'image missing' }, 400);
      const ctx = [
        raw.test ? `Test: ${raw.test}.` : '',
        raw.lines ? `The coach's cones/poles for this test are at ${raw.lines} (yards). Distance between them: ${raw.zoneMeters ?? '?'} m.` : 'No test cones were set up (use field/court/track markings if visible).',
        raw.heightM ? `Athlete height: ${raw.heightM} m (only as a sanity check; do not return the athlete as a reference).` : '',
        `Image is ${raw.w ?? '?'}x${raw.h ?? '?'} px.`,
      ].filter(Boolean).join('\n');
      const out = await gemini(key, [{ inline_data: { mime_type: 'image/jpeg', data: img } }, { text: ctx }], CAL_SYSTEM, CAL_SCHEMA, 0.1, true);
      if ('error' in out) return json({ error: out.error }, 502);
      return json({ ...out.report, model: out.model });
    }
    const body = raw as unknown as { videoId: string; measurements?: Row; findings?: Row[]; steps?: Row[]; notes?: string; focus?: string; save?: boolean };
    if (!body.videoId) return json({ error: 'videoId missing' }, 400);
    const { data: v } = await db.from('videos').select('id, storage_path, drill, title, camera_view, recorded_on, athlete_id, duration_seconds').eq('id', body.videoId).maybeSingle();
    if (!v) return json({ error: 'Video not found (or no access).' }, 404);

    // Who is it? (optional)
    let who = 'Athlete: not linked to a profile (analyze the clip on its own).';
    let stage = 'S2';
    let limiters: string[] = [];
    if (v.athlete_id) {
      const { data: a } = await db.from('athletes').select('first_name, sport, position, date_of_birth').eq('id', v.athlete_id).maybeSingle();
      const age = a?.date_of_birth ? Math.floor((Date.now() - new Date(a.date_of_birth).getTime()) / 3.156e10) : null;
      stage = stageOf(age);
      const { data: sess } = await db.from('proven_assessment_sessions').select('id').eq('athlete_id', v.athlete_id).eq('category', 'battery').order('created_at', { ascending: false }).limit(1);
      if (sess?.length) {
        const { data: f } = await db.from('proven_limiter_findings').select('fault_key, is_primary').eq('session_id', sess[0].id);
        limiters = (f ?? []).map((x: Row) => `${x.fault_key}${x.is_primary ? ' (primary)' : ''}`);
      }
      who = `Athlete: ${a?.first_name ?? 'athlete'}${age ? `, age ${age}` : ''}${a?.sport ? `, ${a.sport}` : ''}${a?.position ? ` (${a.position})` : ''}. Stage ${stage}. ` +
        (limiters.length ? `Assessment limiters: ${limiters.join(', ')}.` : 'No assessment yet — analyze from this clip alone.');
    }

    // The clip itself.
    const parts: Row[] = [];
    let watched = false;
    let filmNote = '';
    const path = String(v.storage_path ?? '');
    if (path && !/^https?:/i.test(path)) {
      const { data: file, error } = await db.storage.from('videos').download(path);
      if (file && !error) {
        if (file.size <= MAX_INLINE) {
          const mime = file.type && file.type.startsWith('video/') ? file.type : path.endsWith('.mov') ? 'video/quicktime' : path.endsWith('.webm') ? 'video/webm' : 'video/mp4';
          parts.push({ inline_data: { mime_type: mime, data: b64(await file.arrayBuffer()) } });
          watched = true;
        } else filmNote = `Clip is ${(file.size / 1048576).toFixed(0)} MB — too large to send; analyze from the pose numbers only and say so.`;
      } else filmNote = 'Could not open the video file; analyze from the pose numbers only and say so.';
    } else filmNote = 'Video is stored outside PROVEN; analyze from the pose numbers only and say so.';

    const measuredFaults = (body.findings ?? []).map((f) => String(f.key)).filter(Boolean);
    const lib = await library(db, [...new Set([...measuredFaults, ...limiters.map((l) => l.split(' ')[0])])], stage);
    const prompt = [
      who,
      `Clip: ${v.title ?? ''} drill=${v.drill ?? 'unknown'} camera=${v.camera_view ?? 'unknown'} recorded=${v.recorded_on ?? ''}.`,
      filmNote,
      `Pose numbers measured from this clip: ${JSON.stringify(body.measurements ?? {})}`,
      `Per-step events (t = seconds): ${JSON.stringify((body.steps ?? []).slice(0, 24))}`,
      `Phone rule checks (may be wrong — confirm or reject by watching): ${JSON.stringify(body.findings ?? [])}`,
      body.notes ? `Coach's notes: ${body.notes}` : '',
      body.focus ? `Coach wants you to focus on: ${body.focus}` : '',
      `PROVEN drill library (stage ${stage}): ${JSON.stringify(lib.drills)}`,
      lib.knowledge.length ? `Coach-approved knowledge: ${JSON.stringify(lib.knowledge)}` : '',
    ].filter(Boolean).join('\n');
    parts.push({ text: prompt });

    const out = await gemini(key, parts);
    if ('error' in out) return json({ error: out.error }, 502);
    const report = { ...out.report, watched_video: watched };
    let saved: Row | null = null;
    if (body.save !== false) {
      const ins = await db.from('proven_video_reports').insert({
        video_id: v.id, athlete_id: v.athlete_id, author_profile_id: me.id, report, measurements: body.measurements ?? null, model: out.model, watched_video: watched,
      }).select('id, created_at').maybeSingle();
      saved = ins.data ?? null;
    }
    return json({ report, model: out.model, watched_video: watched, saved });
  } catch (e) {
    return json({ error: (e as Error).message }, 500);
  }
});

async function gemini(key: string, parts: Row[], system = SYSTEM, schema: Row = REPORT_SCHEMA, temperature = 0.4, quick = false): Promise<{ report: Row; model: string } | { error: string }> {
  // quick (calibration): a fast model with thinking off, answers in a few seconds
  const models = (quick ? ['gemini-2.5-flash', 'gemini-flash-latest'] : [Deno.env.get('GEMINI_MODEL'), 'gemini-flash-latest', 'gemini-2.5-flash']).filter(Boolean) as string[];
  let last = 'model error';
  for (const model of models) {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: 'POST',
      headers: { 'x-goog-api-key': key, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: 'user', parts }],
        generationConfig: { temperature, maxOutputTokens: 12000, responseMimeType: 'application/json', responseSchema: schema, ...(quick && model.startsWith('gemini-2.5') ? { thinkingConfig: { thinkingBudget: 0 } } : {}) },
      }),
    });
    const j = await r.json();
    if (r.status === 404) { last = j?.error?.message ?? 'model not found'; continue; }
    if (!r.ok) return { error: j?.error?.message ?? `Gemini error ${r.status}` };
    const text = (j.candidates?.[0]?.content?.parts ?? []).map((p: { text?: string }) => p.text ?? '').join('');
    try { return { report: JSON.parse(text), model: j.modelVersion ?? model }; } catch { return { error: 'The AI returned an unreadable analysis. Try again.' }; }
  }
  return { error: last };
}
