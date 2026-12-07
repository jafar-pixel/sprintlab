// PROVEN Video Analysis — the AI analyzes ONE clip.
// It watches the video (Gemini, multimodal) and reads the pose numbers measured from the same clip.
// FIRST it says which PROVEN test the clip is (or none). Findings are observations for the coach.
// Training cards are made ONLY through the gate: athlete linked, findings confirmed by the coach,
// drills from the coach's library for that athlete, map from the fault, artwork from the athlete's sex.
// The athlete comes only from proven_athlete_context. Works with the caller's permissions (RLS).
// Secret: GEMINI_API_KEY. Optional GEMINI_MODEL.
import { createClient } from 'jsr:@supabase/supabase-js@2';
import { FAULTS, LIBRARY_RULES, MUSCLES, TESTS } from './shared.ts';
import { checkCards, confirmedFindings, getContext, may, whoLine } from './gate.ts';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
type Row = Record<string, unknown>;
const MAX_INLINE = 18 * 1024 * 1024;

const FAULT_KEYS = [...Object.keys(FAULTS), 'other'];
const MUSCLE_KEYS = Object.keys(MUSCLES);
const schema = (withCards: boolean) => ({
  type: 'object',
  properties: {
    matched_test: { type: 'string', enum: [...Object.keys(TESTS), 'none'], description: 'Which PROVEN test or screen this clip is. "none" if it is none of them.' },
    movement: { type: 'string', description: 'What the clip actually shows, in plain words (e.g. "standing shoulder abduction screen").' },
    summary: { type: 'string', description: '2-3 sentences: what this clip shows and the single most important observation.' },
    phase: { type: 'string', enum: ['start', 'acceleration', 'transition', 'max_velocity', 'deceleration', 'drill', 'jump', 'screen', 'other'] },
    film_quality: { type: 'string', description: 'Camera angle / framing problems that limit the analysis, or "good".' },
    strengths: { type: 'array', items: { type: 'object', properties: { title: { type: 'string' }, time_s: { type: 'number' }, evidence: { type: 'string' } }, required: ['title', 'evidence'] } },
    findings: {
      type: 'array',
      description: 'Observations for the coach to confirm or reject. Empty when the clip is not a PROVEN test.',
      items: {
        type: 'object',
        properties: {
          fault_key: { type: 'string', enum: FAULT_KEYS },
          title: { type: 'string' },
          severity: { type: 'string', enum: ['watch', 'fix', 'priority'] },
          times_s: { type: 'array', items: { type: 'number' } },
          seen: { type: 'string' },
          numbers: { type: 'string' },
          cause: { type: 'string' },
          cues: { type: 'array', items: { type: 'string' } },
        },
        required: ['fault_key', 'title', 'severity', 'times_s', 'seen', 'cues'],
      },
    },
    ...(withCards ? {
      cards: {
        type: 'array',
        description: 'One training card per CONFIRMED fault given, only for those faults.',
        items: {
          type: 'object',
          properties: {
            ref: { type: 'string' }, title: { type: 'string' }, subtitle: { type: 'string' },
            fault_key: { type: 'string', enum: Object.keys(FAULTS) },
            why: { type: 'string', description: 'WHY: tie to the confirmed finding, this clip and the athlete.' },
            what: { type: 'string', description: 'WHAT: the muscles of this fault and what they do.' },
            how: { type: 'array', items: { type: 'string' } },
            cues: { type: 'array', items: { type: 'string' } },
            drills: { type: 'array', items: { type: 'string' }, description: '1-3 exact names from the coach drill list.' },
            target_muscles: { type: 'array', items: { type: 'string', enum: MUSCLE_KEYS } },
            support_muscles: { type: 'array', items: { type: 'string', enum: MUSCLE_KEYS } },
          },
          required: ['ref', 'title', 'subtitle', 'fault_key', 'why', 'what', 'how', 'cues', 'drills', 'target_muscles', 'support_muscles'],
        },
      },
    } : {}),
    next_film: { type: 'string' },
  },
  required: ['matched_test', 'movement', 'summary', 'phase', 'film_quality', 'strengths', 'findings', ...(withCards ? ['cards'] : [])],
});

const SYSTEM = `You are PROVEN's sports-analysis engine (JL Speed · The Benchmark Method, Coach Jafar Maurice).
You analyze ONE video clip like an elite sprint coach and biomechanist.
- FIRST decide which PROVEN test or screen the clip is (matched_test). If it is none of them, say "none", describe what it is, and keep findings empty.
- Watch the video. Use exact timestamps (seconds). Quote the pose numbers exactly; never invent numbers. They are phone estimates.
- Findings are observations for the coach to confirm; at most 5, most important first, only what you can see or measure.
- Training cards: write them ONLY for the confirmed faults listed, and ONLY with drills from the coach drill list. If none are listed, there are no cards.
- Use the athlete's details as given. If the profile is missing something (sex, date of birth), do not assume it.
${LIBRARY_RULES}
PROVEN tests: ${JSON.stringify(TESTS)}
Fault reference: ${JSON.stringify(Object.fromEntries(Object.entries(FAULTS).map(([k, v]) => [k, { name: v.name, limiter: v.limiter, muscles: v.m.map(([m]) => `${MUSCLES[m] ?? m}(${m})`) }])))}`;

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
      const ctxText = [
        raw.test ? `Test: ${raw.test}.` : '',
        raw.lines ? `The coach's cones/poles for this test are at ${raw.lines} (yards). Distance between them: ${raw.zoneMeters ?? '?'} m.` : 'No test cones were set up (use field/court/track markings if visible).',
        raw.heightM ? `Athlete height: ${raw.heightM} m (only as a sanity check; do not return the athlete as a reference).` : '',
        `Image is ${raw.w ?? '?'}x${raw.h ?? '?'} px.`,
      ].filter(Boolean).join('\n');
      const out = await gemini(key, [{ inline_data: { mime_type: 'image/jpeg', data: img } }, { text: ctxText }], CAL_SYSTEM, CAL_SCHEMA, 0.1, true);
      if ('error' in out) return json({ error: out.error }, 502);
      return json({ ...out.report, model: out.model });
    }

    const body = raw as unknown as { videoId: string; measurements?: Row; findings?: Row[]; steps?: Row[]; notes?: string; focus?: string; save?: boolean };
    if (!body.videoId) return json({ error: 'videoId missing' }, 400);
    const { data: v } = await db.from('videos').select('id, storage_path, drill, title, camera_view, recorded_on, athlete_id, duration_seconds').eq('id', body.videoId).maybeSingle();
    if (!v) return json({ error: 'Video not found (or no access).' }, 404);

    // The athlete: only from the context. The gate decides whether cards may exist at all.
    const ctx = await getContext(db, v.athlete_id as string | null);
    const gate = may(ctx, 'training_guide');
    const confirmed = confirmedFindings(ctx);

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

    const prompt = [
      whoLine(ctx),
      `Clip: ${v.title ?? ''} drill=${v.drill ?? 'unknown'} camera=${v.camera_view ?? 'unknown'} recorded=${v.recorded_on ?? ''}.`,
      filmNote,
      `Pose numbers measured from this clip: ${JSON.stringify(body.measurements ?? {})}`,
      `Per-step events (t = seconds): ${JSON.stringify((body.steps ?? []).slice(0, 24))}`,
      `Phone rule checks (may be wrong; confirm or reject by watching): ${JSON.stringify(body.findings ?? [])}`,
      body.notes ? `Coach's notes: ${body.notes}` : '',
      body.focus ? `Coach wants you to focus on: ${body.focus}` : '',
      gate.ok
        ? `Faults the coach CONFIRMED for this athlete: ${JSON.stringify(confirmed.map((f) => ({ fault: f.fault_key, limiter: f.limiter, label: f.label, cause: f.cause })))}\nCoach drill list (stage ${ctx?.athlete?.stage}): ${JSON.stringify(ctx?.drills ?? [])}`
        : `No training cards for this clip (${gate.why}).`,
    ].filter(Boolean).join('\n');
    parts.push({ text: prompt });

    const out = await gemini(key, parts, SYSTEM, schema(gate.ok));
    if ('error' in out) return json({ error: out.error }, 502);
    const rep = out.report as Row;

    // Nothing reaches the athlete unchecked.
    let cards: Row[] = [];
    let cardsWhy = gate.why;
    let dropped: { title: string; why: string }[] = [];
    if (rep.matched_test === 'none') {
      cardsWhy = `This clip does not match a PROVEN test (${rep.movement ?? 'other movement'}). File it; no card.`;
    } else if (gate.ok) {
      const r = checkCards((rep.cards as Row[]) ?? [], ctx, 'training_guide', FAULTS, new Set(MUSCLE_KEYS));
      cards = r.kept; dropped = r.dropped;
      cardsWhy = cards.length ? '' : 'No card passed the checks.';
    }
    const report = {
      ...rep, cards, watched_video: watched,
      gate: { cards_allowed: gate.ok && rep.matched_test !== 'none', why: cardsWhy, dropped, flow: ctx?.flow ?? null, art: ctx?.art ?? null, profile_gaps: ctx?.profile_gaps ?? [] },
    };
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

async function gemini(key: string, parts: Row[], system: string, schema: Row, temperature = 0.4, quick = false): Promise<{ report: Row; model: string } | { error: string }> {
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
